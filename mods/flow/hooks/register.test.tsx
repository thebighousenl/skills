import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

const SEP = ' \\e[2m│\\e[22m '

const STATUS = {
  plugin: 'flow',
  component: 'StatusLine',
  surface: 'terminal',
  props: { isManaged: false, isWorking: false, maxRows: 5, columns: 120 },
} as const

// The files the plugin can read; any other read fails as a missing file does.
function files(on: On, contents: Record<string, string>) {
  on('fs.read', (_, e) => {
    const text = contents[e.path]
    return text === undefined ? { deny: `ENOENT: ${e.path}` } : { value: text }
  })
}

// Stands for the engine: starts the session and draws the status line text it is handed.
function engine(on: On) {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    // A Text may not hold escapes, so ESC is drawn as `\e`.
    return <Text>{String((e.props as { text: string | null }).text).replaceAll('\x1b', '\\e')}</Text>
  })
}

async function statusLine($: Engine, text: string | null) {
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...STATUS, props: { ...STATUS.props, text } })
  const drawn = (await ui.find({ type: 'Text' }))?.text
  await ui.unmount()
  return drawn
}

test('the user status line is kept and the modes are added after it', async ($, on) => {
  mock.env(on, { HOME: '/home/u' })
  files(on, { '/home/u/.claude/concise-mode': 'on\n', '/home/u/.claude/.ponytail-active': 'lite\n' })
  engine(on)
  expect(await statusLine($, 'my line')).toBe('my line' + SEP + 'concise · ponytail lite')
})

test('ponytail at full shows no level, and concise off is left out', async ($, on) => {
  mock.env(on, { HOME: '/home/u' })
  files(on, { '/home/u/.claude/concise-mode': 'off\n', '/home/u/.claude/.ponytail-active': 'full' })
  engine(on)
  expect(await statusLine($, 'my line')).toBe('my line' + SEP + 'ponytail')
})

test('with no modes on, the user status line is untouched', async ($, on) => {
  mock.env(on, { HOME: '/home/u' })
  files(on, {})
  engine(on)
  expect(await statusLine($, 'my line')).toBe('my line')
})

test('with no user status line, only the modes show', async ($, on) => {
  mock.env(on, { HOME: '/home/u' })
  files(on, { '/home/u/.claude/concise-mode': 'on' })
  engine(on)
  expect(await statusLine($, null)).toBe('concise')
})

// Ponytail's hooks write the flag to ${CLAUDE_CONFIG_DIR:-~/.claude}/.ponytail-active
// (hooks/ponytail-statusline.sh in ponytail 5.3.3). The flag exists while its hook is active.
test('ponytail is shown while its hook is active, reading the flag where ponytail writes it', async ($, on) => {
  mock.env(on, { HOME: '/home/u', CLAUDE_CONFIG_DIR: '/cfg' })
  files(on, { '/cfg/.ponytail-active': 'ultra\n' })
  engine(on)
  expect(await statusLine($, 'x')).toBe('x' + SEP + 'ponytail ultra')
})

test('a /ponytail prompt reads the flag again', async ($, on) => {
  mock.env(on, { HOME: '/home/u' })
  const contents: Record<string, string> = {}
  files(on, contents)
  engine(on)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  expect(await statusLine($, 'x')).toBe('x')
  contents['/home/u/.claude/.ponytail-active'] = 'lite'
  await $.prompt.submit({ text: '/ponytail lite', wait: true, origin: { kind: 'composer' } })
  const ui = await $.ui.mount({ ...STATUS, props: { ...STATUS.props, text: 'x' } })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('x' + SEP + 'ponytail lite')
  await ui.unmount()
})

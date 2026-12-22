import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

const PANE_PROPS = {
  title: 'Preview',
  isFocused: false,
  bodyColumns: 60,
  placement: 'dock',
  scroll: { offset: 0, bodyRows: 20 },
  view: {},
} as const

// Stands for the files and the panes beneath the plugin. Returns the titles opened.
function engine(on: On, files: Record<string, string>, isNarrow = false) {
  const opened: string[] = []
  on('fs.read', (_, e) => (e.path in files ? { value: files[e.path]! } : { deny: `ENOENT: ${e.path}` }))
  on('ui.open', (_, e) => {
    opened.push(e.title ?? '')
    return { value: isNarrow ? { isPlaced: false, reason: 'too narrow' } : { isPlaced: true } }
  })
  return opened
}

const show = ($: Engine, path?: string) =>
  $.tool.run({ tool: 'mcp__preview__show', tool_use_id: 't1', path } as unknown as Parameters<Engine['tool']['run']>[0])

async function pane($: Engine) {
  const ui = await $.ui.mount({ plugin: 'preview', component: 'Pane', requestId: 'preview', surface: 'terminal', props: PANE_PROPS })
  const texts = (await ui.findAll({ type: 'Markdown' })).map(m => m.props.text)
  await ui.unmount()
  return texts
}

test('registers the show tool at session start', async ($, on) => {
  const names: string[] = []
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.register', (_, e) => {
    names.push(e.name)
    return { value: { tool: `mcp__preview__${e.name}` } }
  })
  await $.session.start({ cwd: '/r' } as Parameters<Engine['session']['start']>[0])
  expect(names).toEqual(['show'])
})

test('shows a file, and a second call replaces it', async ($, on) => {
  const opened = engine(on, { '/d/a.md': '# A\r\n\r\nOne\u0007', '/d/b.md': '# B' })
  expect((await show($, '/d/a.md')).result).toBe('The pane shows /d/a.md.')
  expect(await pane($)).toEqual(['# A\n\nOne'])
  await show($, '/d/b.md')
  expect(await pane($)).toEqual(['# B'])
  expect(opened).toEqual(['a.md', 'b.md'])
})

test('takes control characters out of the pane title', async ($, on) => {
  const opened = engine(on, { '/d/a\nb\u0007.md': '# A' })
  await show($, '/d/a\nb\u0007.md')
  expect(opened).toEqual(['a b.md'])
})

test('a bad file gives an error and leaves the pane as it was', async ($, on) => {
  const opened = engine(on, { '/d/a.md': '# A', '/d/long.md': 'x'.repeat(90_001) })
  await show($, '/d/a.md')
  expect((await show($, '/d/none.md')).deny).toContain('cannot read /d/none.md')
  expect((await show($, '/d/long.md')).deny).toContain('too long')
  expect((await show($, 'a.md')).deny).toContain('absolute path')
  expect((await show($)).deny).toContain('absolute path')
  expect(await pane($)).toEqual(['# A'])
  expect(opened).toEqual(['a.md'])
})

test('says when the pane is not visible, and names the path', async ($, on) => {
  engine(on, { '/d/a.md': '# A' }, true)
  const { result } = await show($, '/d/a.md')
  expect(result).toContain('not visible (too narrow)')
  expect(result).toContain('/d/a.md')
})

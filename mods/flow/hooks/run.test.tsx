import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import type { RunFile, RunTicket } from '../types'

const TOP = '/r'
const RUN = `${TOP}/.git/implement-all/shop.json`
const STARTED = Date.parse('2026-12-21T10:00:00Z')
const PANE = {
  plugin: 'flow',
  component: 'Pane',
  requestId: 'implement-all',
  props: { title: '/implement-all', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const
const STATUS = {
  plugin: 'flow',
  component: 'StatusLine',
  surface: 'terminal',
  props: { isManaged: false, isWorking: false, maxRows: 5, columns: 120, text: 'mine' },
} as const
const SEP = ' \\e[2m│\\e[22m '

type World = { run?: string; mtime: number; opened: string[]; files?: Record<string, string> }

// Stands for git, the files, the store, the clock and the panes beneath the plugin.
function engine(on: On, world: World, store: Record<string, unknown> = {}) {
  mock.env(on, { HOME: '/home/u' })
  mock.store(on, store)
  const clock = mock.clock(on, { now: STARTED + 5 * 60_000 })
  const files: Record<string, string> = { [`${TOP}/CLAUDE.local.md`]: 'Specs: docs/specs\n', ...world.files }
  on('fs.read', (_, e) => {
    const text = e.path === RUN ? world.run : files[e.path]
    return text === undefined ? { deny: `ENOENT: ${e.path}` } : { value: text }
  })
  on('fs.stat', (_, e) =>
    e.path === RUN && world.run !== undefined
      ? { value: { kind: 'file' as const, size: 1, mtimeMs: world.mtime, isLink: false } }
      : { deny: `ENOENT: ${e.path}` },
  )
  on('fs.list', () => ({ value: [{ name: 'shop', kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false }] }))
  on('process.run', (_, e) => {
    const args = e.argv.slice(1).join(' ')
    const stdout = args.startsWith('rev-parse') ? `${TOP}\n${TOP}/.git\n` : args === 'branch --show-current' ? 'feature/shop\n' : ''
    return { value: { exitCode: e.argv[0] === 'git' ? 0 : 1, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'flow' } }))
  on('command.run', () => ({ text: 'engine' }))
  on('skill.prompt', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('agent.spawn', (_, e) => ({ model: 'm', agentId: e.prompt.includes('#2') ? 'a2' : 'a9' }))
  on('ui.open', (_, e) => {
    world.opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.close', () => ({ value: undefined }))
  on('session.end', () => ({ sessionId: 's1' }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{String((e.props as { text: string | null }).text).replaceAll('\x1b', '\\e')}</Text>
  })
  return clock
}

const ticket = (key: string, title: string, blockedBy: string[], more: Partial<RunTicket> = {}): RunTicket => ({
  key, title, blockedBy, state: 'waiting', pr: null, ci: null, findings: [], worst: null, changed: null, open: null, question: null, ...more,
})

const file = (tickets: RunTicket[], more: Partial<RunFile> = {}): RunFile => ({
  version: 1, slug: 'shop', branch: 'feature/shop', started: '2026-12-21T10:00:00Z', finished: null, state: 'running',
  tickets, review: { state: 'waiting', findings: null }, finalPr: null, ...more,
})

const MERGED_1 = ticket('#1', 'Cart', [], {
  state: 'merged', pr: 51, ci: 'pass',
  findings: [
    { axis: 'correctness', text: 'Empty cart returns 500' },
    { axis: 'standards', text: 'Script missing from CI' },
  ],
  worst: 'Empty cart returns 500', changed: 'Cart model and store', open: 'Empty cart: fixed in #2',
})
const MERGED_2 = ticket('#2', 'Checkout', ['#1'], { state: 'merged', pr: 52, ci: 'pass', changed: 'Checkout API' })
const MERGED_3 = ticket('#3', 'Receipt', ['#2'], { state: 'merged', pr: 53, ci: 'pass' })

// A run from its plan to its final PR: each run file, the pane's texts, and the status line's run segment.
const SEQUENCE: [string, RunFile, string[], string][] = [
  ['plan', file([ticket('#1', 'Cart', []), ticket('#2', 'Checkout', ['#1']), ticket('#3', 'Receipt', [])]),
    ['waiting', 'waits on the tickets before it', 'waiting', 'waits on #1', 'waiting', 'waits on the tickets before it',
      'feature/shop', '5m', 'comprehensive-review waiting'], 'implement-all 0/3'],
  ['first ticket building', file([ticket('#1', 'Cart', [], { state: 'building' }), ticket('#2', 'Checkout', ['#1']), ticket('#3', 'Receipt', [])]),
    ['building', 'waiting', 'waits on #1', 'waiting', 'waits on the tickets before it', 'feature/shop', '5m', 'comprehensive-review waiting'], 'implement-all 0/3'],
  ['first ticket in CI', file([ticket('#1', 'Cart', [], { ...MERGED_1, state: 'ci', ci: null }), ticket('#2', 'Checkout', ['#1']), ticket('#3', 'Receipt', [])]),
    ['CI', 'PR #51', '2 findings', 'waiting', 'waits on #1', 'waiting', 'waits on the tickets before it', 'feature/shop', '5m', 'comprehensive-review waiting'], 'implement-all 0/3'],
  ['second ticket asks a question', file([MERGED_1, ticket('#2', 'Checkout', ['#1'], { state: 'question', question: '204 or 404?' }), ticket('#3', 'Receipt', ['#2'])]),
    ['merged', 'PR #51', 'CI pass', '2 findings', 'question', 'waiting', 'waits on #2', 'feature/shop', '5m', 'comprehensive-review waiting'], 'implement-all 1/3 ?'],
  ['CI failed twice: paused', file([MERGED_1, ticket('#2', 'Checkout', ['#1'], { state: 'paused', pr: 52, ci: 'fail' }), ticket('#3', 'Receipt', ['#2'])], { state: 'paused' }),
    ['merged', 'PR #51', 'CI pass', '2 findings', 'paused', 'PR #52', 'CI fail', '0 findings', 'waiting', 'waits on #2', 'feature/shop', 'paused, 5m', 'comprehensive-review waiting'], 'implement-all 1/3'],
  ['review running', file([MERGED_1, MERGED_2, MERGED_3], { review: { state: 'running', findings: null } }),
    ['merged', 'PR #51', 'CI pass', '2 findings', 'merged', 'PR #52', 'CI pass', '0 findings', 'merged', 'PR #53', 'CI pass', '0 findings',
      'feature/shop', '5m', 'comprehensive-review running'], 'implement-all 3/3'],
  ['final PR', file([MERGED_1, MERGED_2, MERGED_3], { state: 'done', finished: '2026-12-21T12:05:00Z', review: { state: 'done', findings: 4 }, finalPr: 60 }),
    ['merged', 'PR #51', 'CI pass', '2 findings', 'merged', 'PR #52', 'CI pass', '0 findings', 'merged', 'PR #53', 'CI pass', '0 findings',
      'feature/shop', 'done, 2h 05m', 'comprehensive-review done, 4 findings', 'final PR #60'], ''],
]

async function paneTexts($: Engine, surface: 'terminal' | 'desktop') {
  const ui = await $.ui.mount({ ...PANE, surface })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  await ui.unmount()
  return texts
}

async function statusLine($: Engine) {
  const ui = await $.ui.mount(STATUS)
  const text = (await ui.find({ type: 'Text' }))?.text
  await ui.unmount()
  return text
}

// The main loop writes the run file with Bash, as /implement-all does.
async function write($: Engine, world: World, text: string) {
  world.run = text
  world.mtime++
  await $.tool.call({ tool: 'Bash', command: 'mv shop.json.tmp shop.json' })
}

for (const surface of ['terminal', 'desktop'] as const) {
  test(`${surface}: a run from plan to final PR, in the pane and on the status line`, async ($, on) => {
    const world: World = { mtime: 0, opened: [] }
    engine(on, world)
    await $.session.start({ cwd: TOP, surface, isInteractive: true })
    await $.skill.prompt({ skill: 'implement-all', text: '# Implement all\n\nARGUMENTS: shop' })
    expect(world.opened).toEqual(['implement-all'])
    expect(await paneTexts($, surface)).toEqual(['No run file for shop yet.'])
    for (const [, run, texts, segment] of SEQUENCE) {
      await write($, world, JSON.stringify(run))
      expect(await paneTexts($, surface)).toEqual(texts)
      expect(await statusLine($)).toBe(['mine', 'shop', segment].filter(Boolean).join(SEP))
    }
  })

  test(`${surface}: a row expands to what changed, what is open and the findings by axis`, async ($, on) => {
    const world: World = { mtime: 1, opened: [], run: JSON.stringify(file([MERGED_1, ticket('#2', 'Checkout', ['#1'])])) }
    engine(on, world, { [`run:${TOP}/.git`]: 'shop' })
    await $.session.start({ cwd: TOP, surface, isInteractive: true })
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: '#1' })
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    expect(texts.slice(0, 11)).toEqual([
      'merged', 'PR #51', 'CI pass', '2 findings',
      'changed: Cart model and store', 'open: Empty cart: fixed in #2',
      'Standards', '- Script missing from CI', 'Correctness', '- Empty cart returns 500', 'waiting',
    ])
    await ui.press({ key: '#2' })
    expect((await ui.findAll({ type: 'Text' })).map(t => t.text)).toContain('Nothing yet.')
    await ui.press({ key: '#1' })
    expect((await ui.findAll({ type: 'Text' })).map(t => t.text)).not.toContain('Standards')
    await ui.unmount()
  })

  test(`${surface}: a resumed run shows its merged tickets at once`, async ($, on) => {
    const world: World = { mtime: 1, opened: [], run: JSON.stringify(file([MERGED_1, ticket('#2', 'Checkout', ['#1'])], { state: 'paused' })) }
    engine(on, world)
    await $.session.start({ cwd: TOP, surface, isInteractive: true })
    await $.skill.prompt({ skill: 'implement-all', text: 'ARGUMENTS: shop' })
    expect((await paneTexts($, surface)).slice(0, 4)).toEqual(['merged', 'PR #51', 'CI pass', '2 findings'])
  })

  test(`${surface}: an invalid file and an unknown version show "run file unreadable"`, async ($, on) => {
    const world: World = { mtime: 1, opened: [], run: '{"version": 1, "tick' }
    engine(on, world)
    await $.session.start({ cwd: TOP, surface, isInteractive: true })
    await $.skill.prompt({ skill: 'implement-all', text: 'ARGUMENTS: shop' })
    expect(await paneTexts($, surface)).toEqual(['run file unreadable'])
    expect(await statusLine($)).toBe(`mine${SEP}shop`)
    await write($, world, JSON.stringify({ ...file([MERGED_1]), version: 2 }))
    expect(await paneTexts($, surface)).toEqual(['run file unreadable'])
    await write($, world, JSON.stringify({ ...file([MERGED_1]), review: null }))
    expect(await paneTexts($, surface)).toEqual(['run file unreadable'])
    await write($, world, JSON.stringify(file([{ ...MERGED_1, findings: 2 } as never])))
    expect(await paneTexts($, surface)).toEqual(['run file unreadable'])
    await write($, world, JSON.stringify(file([MERGED_1])))
    expect((await paneTexts($, surface))[0]).toBe('merged')
  })
}

test('the building row shows its sub-agent\'s latest tool call, redrawn at most once per second', async ($, on) => {
  const world: World = { mtime: 1, opened: [], run: JSON.stringify(file([MERGED_1, ticket('#2', 'Checkout', ['#1'], { state: 'building' })])) }
  const clock = engine(on, world)
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  await $.skill.prompt({ skill: 'implement-all', text: 'ARGUMENTS: shop' })
  const spawn = { tool_use_id: 't1', description: 'ticket', subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'm' }
  await $.agent.spawn({ ...spawn, prompt: 'Implement ticket `#2` of the spec at docs/specs/shop/spec.md.' } as never)
  await $.agent.spawn({ ...spawn, prompt: 'Research something else' } as never)
  await $.tool.call({ tool: 'Read', file_path: '/r/src/cart.ts', agentId: 'a2' } as never)
  expect(await paneTexts($, 'terminal')).toContain('Read cart.ts')
  await $.tool.call({ tool: 'Bash', command: 'npm test\nmore', agentId: 'a2' } as never)
  await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'a9' } as never)
  expect(await paneTexts($, 'terminal')).toContain('Read cart.ts')
  await clock.advance(1000)
  const texts = await paneTexts($, 'terminal')
  expect(texts).toContain('Bash npm test')
  expect(texts).not.toContain('Bash ls')
})

test('/flow panel opens the pane, and a restart or /clear during a run brings it back', async ($, on) => {
  const world: World = { mtime: 1, opened: [], run: JSON.stringify(file([ticket('#1', 'Cart', [], { state: 'building' })])) }
  const store: Record<string, unknown> = { [`run:${TOP}/.git`]: 'shop' }
  engine(on, world, store)
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  expect(world.opened).toEqual([])
  expect((await $.command.run({ command: 'flow', args: 'panel', origin: { kind: 'composer' } } as never)).text).toBe('Run pane opened.')
  expect(world.opened).toEqual(['implement-all'])
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  expect(world.opened).toEqual(['implement-all', 'implement-all'])
  await $.session.end({ reason: 'clear' } as never)
  expect(world.opened).toEqual(['implement-all', 'implement-all', 'implement-all'])
})

test('a pane closed by the person stays closed after a restart', async ($, on) => {
  const world: World = { mtime: 1, opened: [], run: JSON.stringify(file([ticket('#1', 'Cart', [], { state: 'building' })])) }
  engine(on, world, { [`run:${TOP}/.git`]: 'shop', [`runPane:${TOP}/.git`]: false })
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  expect(world.opened).toEqual([])
})

test('a finished run stays closed after a restart', async ($, on) => {
  const world: World = { mtime: 1, opened: [], run: JSON.stringify(file([MERGED_1], { state: 'done' })) }
  engine(on, world, { [`run:${TOP}/.git`]: 'shop', [`runPane:${TOP}/.git`]: true })
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  expect(world.opened).toEqual([])
})

test('the segments in order: user text, work, run, modes', async ($, on) => {
  const world: World = { mtime: 1, opened: [], run: JSON.stringify(file([MERGED_1, ticket('#2', 'Checkout', ['#1'])])), files: { '/home/u/.claude/concise-mode': 'on' } }
  engine(on, world, { [`run:${TOP}/.git`]: 'shop' })
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  expect(await statusLine($)).toBe(`mine${SEP}shop${SEP}implement-all 1/2${SEP}concise`)
})

// Records the toasts the plugin shows, marked as it marks them, and the sounds it plays.
function toasts(on: On) {
  const shown: string[] = []
  const sounds: string[] = []
  on('ui.toast', (_, e) => {
    shown.push(`${e.text}${e.timeoutMs ? ' (stays)' : ''}`)
    return { value: undefined }
  })
  on('audio.play', (_, e) => {
    if (e.clip.asset) sounds.push(e.clip.asset)
    return { value: undefined }
  })
  return { shown, sounds }
}

const RAISED: string[][] = [
  [], [], [],
  ['✓ #1 Cart merged into feature/shop (1/3)', '? /implement-all shop #2 asks: 204 or 404? (stays)'],
  ['✗ /implement-all shop paused at #2: CI failed twice (stays)'],
  ['✓ #2 Checkout merged into feature/shop (2/3)', '✓ #3 Receipt merged into feature/shop (3/3)'],
  ['✓ /implement-all shop done, final PR #60'],
]

test('a run from plan to final PR raises its toasts as its state changes', async ($, on) => {
  const world: World = { mtime: 0, opened: [] }
  engine(on, world)
  const { shown, sounds } = toasts(on)
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  await $.skill.prompt({ skill: 'implement-all', text: 'ARGUMENTS: shop' })
  for (const [i, [name, run]] of SEQUENCE.entries()) {
    shown.length = 0
    await write($, world, JSON.stringify(run))
    expect([name, ...shown]).toEqual([name, ...RAISED[i]!])
  }
  expect(sounds).toEqual(['sounds/needs-you.wav', 'sounds/needs-you.wav'])
})

const QUESTION = file([MERGED_1, ticket('#2', 'Checkout', ['#1'], { state: 'question', question: '204 or 404?' })])
const BUILDING = file([MERGED_1, ticket('#2', 'Checkout', ['#1'], { state: 'building' })])

test('toast keys: the same question twice shows one toast', async ($, on) => {
  const world: World = { mtime: 1, opened: [], run: JSON.stringify(BUILDING) }
  engine(on, world, { [`run:${TOP}/.git`]: 'shop' })
  const { shown } = toasts(on)
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  await write($, world, JSON.stringify(QUESTION))
  await write($, world, JSON.stringify(BUILDING))
  await write($, world, JSON.stringify(QUESTION))
  expect(shown).toEqual(['? /implement-all shop #2 asks: 204 or 404? (stays)'])
})

test('toast keys: a key shown in an earlier session or before a reload is not shown again', async ($, on) => {
  const world: World = { mtime: 1, opened: [], run: JSON.stringify(BUILDING) }
  const key = `toast:run:shop:2026-12-21T10:00:00Z:#2:question:${[...'204 or 404?'].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)}`
  engine(on, world, { [`run:${TOP}/.git`]: 'shop', [key]: true })
  const { shown } = toasts(on)
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  await write($, world, JSON.stringify(QUESTION))
  expect(shown).toEqual([])
})

test('a resumed run raises nothing for what it found; an unreadable file raises nothing, and what changed across it still raises', async ($, on) => {
  const world: World = { mtime: 1, opened: [], run: JSON.stringify(file([MERGED_1, ticket('#2', 'Checkout', ['#1'], { state: 'question', question: 'x?' })], { state: 'paused' })) }
  engine(on, world)
  const { shown } = toasts(on)
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  await $.skill.prompt({ skill: 'implement-all', text: 'ARGUMENTS: shop' })
  expect(shown).toEqual([])
  await write($, world, '{"version": 1, "tick')
  expect(shown).toEqual([])
  await write($, world, JSON.stringify(file([MERGED_1, MERGED_2], { state: 'done', finalPr: 60 })))
  expect(shown).toEqual(['✓ #2 Checkout merged into feature/shop (2/2)', '✓ /implement-all shop done, final PR #60'])
})

test('after a reload with an unchanged run file, the elapsed time still ticks', async ($, on) => {
  const going = file([ticket('#1', 'Cart', [], { state: 'building' })])
  const world: World = { mtime: 1, opened: [], run: JSON.stringify(going) }
  const clock = engine(on, world, { [`run:${TOP}/.git`]: 'shop' })
  // What the module stored before the reload: the run, read at this mtime. `tick` itself is gone.
  on('state.get', (_, e) =>
    (e as { key: string }).key === 'run'
      ? { value: { value: { slug: 'shop', path: RUN, stamp: '1', file: going }, version: 1 } }
      : { value: { value: undefined, version: 0 } },
  )
  const minutes: unknown[] = []
  on('state.set', (_, e) => {
    if ((e as { key: string }).key === 'minute') minutes.push((e as { value: unknown }).value)
    return { value: { isSet: true, version: 2 } }
  })
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  await clock.advance(60_000)
  expect(minutes.length).toBeGreaterThan(0)
})

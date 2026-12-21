import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import { matchAvoid, matchTerms, parseGlossary } from './register'

const TOP = '/r'
const FILE = `${TOP}/GLOSSARY.md`
const GLOSSARY = `# Glossary

**Order**: A customer's request to buy one or more products,
from checkout until delivery or cancellation.
_Avoid_: purchase, cart

**Shipment**: One parcel that leaves the warehouse.

**Flow band**: The row above the prompt.
`
const PANE_PROPS = {
  title: 'Glossary',
  isFocused: false,
  bodyColumns: 60,
  placement: 'dock',
  scroll: { offset: 0, bodyRows: 20 },
  view: {},
} as const

type World = {
  isGit?: boolean
  file?: { text: string; mtimeMs: number }
  // Paths git reports as changed, to their path from the top.
  changed?: Record<string, string>
  isNarrow?: boolean
  isToolError?: boolean
}

// Stands for git, the file, the commands and the panes beneath the plugin. Returns the opens and the toasts.
function engine(on: On, world: World) {
  const panes: { id: string; isPlaced: boolean }[] = []
  const opened: string[] = []
  const toasts: string[] = []
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'glossary' } }))
  on('command.run', () => ({ text: 'engine' }))
  on('skill.prompt', (_, e) => ({ text: e.text }))
  on('tool.call', () => (world.isToolError ? { result: {}, isError: true } : { result: {} }) as never)
  on('process.run', (_, e) => {
    const path = e.argv.at(-1)!
    const rel = world.changed?.[path]
    const stdout = e.argv[1] === 'status' ? (rel ? ` M ${rel}\0` : '') : `${TOP}\n`
    return {
      value: world.isGit === false || (e.argv[1] === 'status' && !path.startsWith(`${TOP}/`))
        ? { exitCode: 128, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
        : { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
    }
  })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('fs.stat', (_, e) =>
    e.path === FILE && world.file
      ? { value: { kind: 'file' as const, size: 1, mtimeMs: world.file.mtimeMs, isLink: false } }
      : { deny: `ENOENT: ${e.path}` },
  )
  on('fs.read', (_, e) => (e.path === FILE && world.file ? { value: world.file.text } : { deny: `ENOENT: ${e.path}` }))
  on('ui.panes', () => ({ value: panes.map(p => ({ ...p, title: 'Glossary', isShown: true, isFocused: false })) }))
  on('ui.open', (_, e) => {
    opened.push(e.id)
    const isPlaced = !world.isNarrow
    if (!panes.some(p => p.id === e.id)) panes.push({ id: e.id, isPlaced })
    return { value: isPlaced ? { isPlaced: true } : { isPlaced: false, reason: 'too narrow' } }
  })
  on('ui.close', (_, e) => {
    panes.splice(panes.findIndex(p => p.id === e.id), 1)
    return { value: undefined }
  })
  return { opened, toasts }
}

let row = 0
const say = ($: Engine, text: string, as: 'user' | 'assistant' | 'tool' | 'agent' = 'user') =>
  $.session.append({
    uuid: `u${row++}`,
    door: as === 'user' ? 'prompt' : as === 'tool' ? 'tool-result' : 'response',
    origin: as === 'user' ? { kind: 'composer' } : { kind: 'model', model: 'm' },
    ...(as === 'agent' ? { agentId: 'a1' } : {}),
    message: as === 'user' || as === 'tool'
      ? { type: 'user', role: 'user', content: [{ type: 'text', text }] }
      : { type: 'assistant', role: 'assistant', content: [{ type: 'text', text }] },
  } as Parameters<Engine['session']['append']>[0])

async function pane($: Engine, surface: 'terminal' | 'desktop') {
  const ui = await $.ui.mount({ plugin: 'glossary', component: 'Pane', requestId: 'glossary', surface, props: PANE_PROPS })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  const lit = (await ui.findAll({ type: 'Text' })).filter(t => t.props.color === 'success').map(t => t.text)
  await ui.unmount()
  return { texts, lit }
}

test('parses terms, wrapped definitions and avoid words', () => {
  expect(parseGlossary(GLOSSARY)).toEqual([
    {
      term: 'Order',
      definition: "A customer's request to buy one or more products, from checkout until delivery or cancellation.",
      avoid: ['purchase', 'cart'],
    },
    { term: 'Shipment', definition: 'One parcel that leaves the warehouse.', avoid: [] },
    { term: 'Flow band', definition: 'The row above the prompt.', avoid: [] },
  ])
})

test('matches whole words, any case, with a simple plural, the last used first', () => {
  const terms = ['Order', 'Shipment', 'Flow band', 'Box']
  expect(matchTerms('two ORDERS and a shipment', terms)).toEqual(['Shipment', 'Order'])
  expect(matchTerms('the boxes, the flow\nbands', terms)).toEqual(['Flow band', 'Box'])
  expect(matchTerms('reorder, ordered, orderly, shipments_x, flowband', terms)).toEqual([])
  expect(matchTerms('(order).', terms)).toEqual(['Order'])
})

test('matches avoid words with their counts, never inside another word', () => {
  const list = parseGlossary(GLOSSARY)
  expect(matchAvoid('A Cart, two carts and a purchase.', list)).toEqual([
    { word: 'purchase', term: 'Order', count: 1 },
    { word: 'cart', term: 'Order', count: 2 },
  ])
  expect(matchAvoid('cartography, upcart, purchased, carted', list)).toEqual([])
})

const notes = (session: ReturnType<typeof mock.session>) =>
  session.appended().filter(row => row.door === 'note').map(row => row.message.content.map(b => ('text' in b ? b.text : '')).join(''))

for (const surface of ['terminal', 'desktop'] as const) {
  test(`an avoid word warns at the top of the pane, and the first warning opens it, on ${surface}`, async ($, on) => {
    const { opened, toasts } = engine(on, { file: { text: GLOSSARY, mtimeMs: 1 } })
    await $.session.start({ cwd: TOP, surface, isInteractive: true })
    await say($, 'the cart and a shipment')
    expect(opened).toEqual(['glossary'])
    await say($, 'two carts, one purchase', 'assistant')
    await say($, 'a cart', 'tool')
    expect(opened).toEqual(['glossary'])
    expect((await pane($, surface)).texts.slice(0, 3)).toEqual([
      '"purchase" used 1× · means Order',
      '"cart" used 2× · means Order',
      'Shipment',
    ])
    expect(toasts).toEqual([])
  })

  test(`Claude is told once per word per session, only for its own words, on ${surface}`, async ($, on) => {
    engine(on, { file: { text: GLOSSARY, mtimeMs: 1 } })
    const session = mock.session(on)
    await $.session.start({ cwd: TOP, surface, isInteractive: true })
    await say($, 'my purchase')
    expect(notes(session)).toEqual([])
    await say($, 'the cart', 'assistant')
    await say($, 'carts again', 'assistant')
    await say($, 'a purchase', 'assistant')
    await say($, 'a cart', 'agent')
    expect(notes(session)).toEqual([
      'Glossary: "cart" is an avoid word in GLOSSARY.md: say "Order" instead.',
      'Glossary: "purchase" is an avoid word in GLOSSARY.md: say "Order" instead.',
    ])
  })

  test(`the file toast is only for changed repo files, after the write succeeds, on ${surface}`, async ($, on) => {
    const SPEC = `${TOP}/docs/specs/x/spec.md`
    const world: World = { file: { text: GLOSSARY, mtimeMs: 1 }, changed: { [SPEC]: 'docs/specs/x/spec.md' } }
    const { toasts } = engine(on, world)
    await $.session.start({ cwd: TOP, surface, isInteractive: true })
    await $.tool.call({ tool: 'Write', file_path: SPEC, content: 'Add to cart.' } as never)
    await $.tool.call({ tool: 'Write', file_path: '/tmp/scratch.md', content: 'Add to cart.' } as never)
    await $.tool.call({ tool: 'Write', file_path: `${TOP}/ignored.md`, content: 'Add to cart.' } as never)
    await $.tool.call({ tool: 'Write', file_path: SPEC, content: 'a purchase', agentId: 'a1' } as never)
    await $.tool.call({ tool: 'Edit', file_path: SPEC, old_string: 'cart', new_string: 'order' } as never)
    world.isToolError = true
    await $.tool.call({ tool: 'Edit', file_path: SPEC, old_string: 'x', new_string: 'a purchase' } as never)
    world.isToolError = false
    world.changed![FILE] = 'GLOSSARY.md'
    await $.tool.call({ tool: 'Edit', file_path: FILE, old_string: 'x', new_string: '_Avoid_: cart' } as never)
    expect(toasts).toEqual(['"cart" in docs/specs/x/spec.md · means Order', '"purchase" in docs/specs/x/spec.md · means Order'])
  })

  test(`while the pane cannot be placed, warnings come as toasts, on ${surface}`, async ($, on) => {
    const { opened, toasts } = engine(on, { file: { text: GLOSSARY, mtimeMs: 1 }, isNarrow: true })
    await $.session.start({ cwd: TOP, surface, isInteractive: true })
    await say($, 'the cart')
    await say($, 'a cart', 'assistant')
    expect(opened).toEqual(['glossary'])
    expect(toasts).toEqual(['"cart" used 1× · means Order', '"cart" used 2× · means Order'])
  })

  test(`a pane the user closed stays closed and warnings only collect, on ${surface}`, async ($, on) => {
    const { opened, toasts } = engine(on, { file: { text: GLOSSARY, mtimeMs: 1 } })
    await $.session.start({ cwd: TOP, surface, isInteractive: true })
    await $.command.run({ command: 'glossary', args: '' } as never)
    await $.command.run({ command: 'glossary', args: '' } as never)
    await say($, 'the cart')
    expect(opened).toEqual(['glossary'])
    expect(toasts).toEqual([])
    expect((await pane($, surface)).texts[0]).toBe('"cart" used 1× · means Order')
  })

  test(`the pane shows the main conversation's terms, most recent first, on ${surface}`, async ($, on) => {
    engine(on, { file: { text: GLOSSARY, mtimeMs: 1 } })
    await $.session.start({ cwd: TOP, surface, isInteractive: true })
    await say($, 'an order')
    await say($, 'one shipment', 'assistant')
    await say($, 'flow band', 'tool')
    await say($, 'flow band', 'agent')
    const { texts, lit } = await pane($, surface)
    expect(texts).toEqual(['Shipment', 'One parcel that leaves the warehouse.', 'Order', expect.stringMatching(/^A customer's/)])
    expect(lit).toEqual([])
  })

  test(`a new or changed entry lights up until the next prompt, on ${surface}`, async ($, on) => {
    const world: World = { file: { text: GLOSSARY, mtimeMs: 1 } }
    engine(on, world)
    await $.session.start({ cwd: TOP, surface, isInteractive: true })
    await say($, 'an order and a shipment')
    world.file = {
      text: GLOSSARY.replace('One parcel', 'One box').replace('# Glossary', '# Glossary\n\n**Cart**: A list.'),
      mtimeMs: 2,
    }
    await $.tool.call({ tool: 'Write', file_path: FILE, content: '' })
    expect((await pane($, surface)).lit).toEqual(['Cart', 'Shipment'])
    expect((await pane($, surface)).texts[0]).toBe('Cart')
    await say($, 'next')
    expect((await pane($, surface)).lit).toEqual([])
  })
}

test('a glossary changed outside a write is reread at the end of the turn', async ($, on) => {
  const world: World = { file: { text: GLOSSARY, mtimeMs: 1 } }
  engine(on, world)
  on('turn.complete', () => ({ text: '' }))
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  world.file = { text: GLOSSARY.replace('One parcel', 'One box'), mtimeMs: 2 }
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer' } as never)
  expect((await pane($, 'terminal')).texts).toEqual(['Shipment', 'One box that leaves the warehouse.'])
})

test('/glossary opens and closes the pane, and once closed only /glossary brings it back', async ($, on) => {
  const { opened } = engine(on, { file: { text: GLOSSARY, mtimeMs: 1 } })
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  expect(opened).toEqual([])
  expect((await $.command.run({ command: 'glossary', args: '' } as never)).text).toBe('Glossary pane opened.')
  expect((await $.command.run({ command: 'glossary', args: '' } as never)).text).toBe('Glossary pane closed.')
  await $.skill.prompt({ skill: 'domain-modeling', text: '' } as never)
  expect(opened).toEqual(['glossary'])
  expect((await $.command.run({ command: 'glossary', args: '' } as never)).text).toBe('Glossary pane opened.')
  expect(opened).toEqual(['glossary', 'glossary'])
})

test('domain-modeling opens the pane when the repo has a glossary', async ($, on) => {
  const { opened } = engine(on, { file: { text: GLOSSARY, mtimeMs: 1 } })
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  await $.skill.prompt({ skill: 'grilling', text: '' } as never)
  expect(opened).toEqual([])
  await $.skill.prompt({ skill: 'domain-modeling', text: '' } as never)
  expect(opened).toEqual(['glossary'])
})

test('without a glossary or outside git, /glossary says why and nothing opens', async ($, on) => {
  const world: World = {}
  const { opened } = engine(on, world)
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  await $.skill.prompt({ skill: 'domain-modeling', text: '' } as never)
  expect((await $.command.run({ command: 'glossary', args: '' } as never)).text).toBe(`No glossary: ${FILE} does not exist.`)
  world.isGit = false
  expect((await $.command.run({ command: 'glossary', args: '' } as never)).text).toBe('Not in a git repo, so there is no glossary to show.')
  expect(opened).toEqual([])
})

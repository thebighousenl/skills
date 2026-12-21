import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import { matchTerms, parseGlossary } from './register'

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

type World = { isGit?: boolean; file?: { text: string; mtimeMs: number } }

// Stands for git, the file, the commands and the panes beneath the plugin. Returns the open and close calls.
function engine(on: On, world: World) {
  const panes: { id: string; isPlaced: boolean }[] = []
  const opened: string[] = []
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'glossary' } }))
  on('command.run', () => ({ text: 'engine' }))
  on('skill.prompt', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: {} }))
  on('process.run', () => ({
    value: world.isGit === false
      ? { exitCode: 128, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
      : { exitCode: 0, stdout: `${TOP}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))
  on('fs.stat', (_, e) =>
    e.path === FILE && world.file
      ? { value: { kind: 'file' as const, size: 1, mtimeMs: world.file.mtimeMs, isLink: false } }
      : { deny: `ENOENT: ${e.path}` },
  )
  on('fs.read', (_, e) => (e.path === FILE && world.file ? { value: world.file.text } : { deny: `ENOENT: ${e.path}` }))
  on('ui.panes', () => ({ value: panes.map(p => ({ ...p, title: 'Glossary', isShown: true, isFocused: false })) }))
  on('ui.open', (_, e) => {
    opened.push(e.id)
    if (!panes.some(p => p.id === e.id)) panes.push({ id: e.id, isPlaced: true })
    return { value: { isPlaced: true } }
  })
  on('ui.close', (_, e) => {
    panes.splice(panes.findIndex(p => p.id === e.id), 1)
    return { value: undefined }
  })
  return { opened }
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

for (const surface of ['terminal', 'desktop'] as const) {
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

import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

const TOP = '/r'
const SPEC = `${TOP}/docs/specs/shop/spec.md`
const BAND_PROPS = {
  hasSurvey: false,
  isCollapsed: false,
  isWorking: false,
  maxRows: 10,
  bodyColumns: 120,
  scroll: { offset: 0, bodyRows: 10 },
  view: {},
}
const LOCAL = 'Tracker: github\nSpecs: docs/specs\n'
const REVIEWED = '# Shop\n\nReviewed: 2026-12-20\n\n## Problem\n'

type Repo = {
  isGit?: boolean
  branch?: string
  files?: Record<string, string>
  committedOn?: string // the day of the spec's last commit; unset when it has none
  isReviewCommit?: boolean // the spec's last commit is the one that added its Reviewed: line
  specDirs?: string[]
  gh?: false // gh missing, logged out or offline
  issues?: Record<number, { state: 'OPEN' | 'CLOSED'; body?: string; title?: string }>
  pr?: { number: number; state: 'OPEN' | 'CLOSED' | 'MERGED' }
  ghCalls?: string[] // every gh call, filled in by the mock
}

// Stands for git, the files and the store beneath the plugin.
function repo(on: On, r: Repo, store: Record<string, unknown> = {}) {
  mock.env(on, { HOME: '/home/u' })
  mock.store(on, store)
  const files = r.files ?? {}
  on('fs.read', (_, e) => {
    const text = files[e.path]
    return text === undefined ? { deny: `ENOENT: ${e.path}` } : { value: text }
  })
  on('fs.list', () => ({
    value: (r.specDirs ?? []).map(name => ({ name, kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false })),
  }))
  on('process.run', (_, e) => {
    const ran = (stdout: string, exitCode = 0, stderr = '') => ({
      value: { exitCode, stdout, stderr, isStdoutTruncated: false, isStderrTruncated: false },
    })
    const args = e.argv.slice(1).join(' ')
    if (e.argv[0] === 'gh') {
      r.ghCalls?.push(args)
      if (r.gh === false) return ran('', 1, 'error connecting to api.github.com')
      if (args.startsWith('issue view 404 ')) return ran('', 1, 'GraphQL: Could not resolve to an issue or pull request with the number of 404.')
      const issue = r.issues?.[Number(args.match(/^issue view (\d+) /)?.[1])]
      if (issue && args.endsWith('--json state --jq .state')) return ran(`${issue.state}\n`)
      if (issue && args.endsWith('--json body,title')) return ran(JSON.stringify({ body: issue.body ?? '', title: issue.title ?? '' }))
      if (args === `pr view ${r.branch ?? 'main'} --json number,state,url`) {
        return r.pr
          ? ran(JSON.stringify({ ...r.pr, url: `https://example.test/pull/${r.pr.number}` }))
          : ran('', 1, `no pull requests found for branch "${r.branch ?? 'main'}"`)
      }
      return ran('', 1, 'unknown')
    }
    if (r.isGit === false) return ran('', 128)
    if (args.startsWith('rev-parse')) return ran(`${TOP}\n${TOP}/.git\n`)
    if (args === 'branch --show-current') return ran(`${r.branch ?? 'main'}\n`)
    if (args === `log -1 --format=%H %as -- ${SPEC}`) return ran(r.committedOn ? `last ${r.committedOn}\n` : '')
    if (args === `log -1 --format=%H -SReviewed: 2026-12-20 -- ${SPEC}`) return ran(r.isReviewCommit ? 'last\n' : 'older\n')
    return ran('', 1)
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
}

async function band($: Engine, surface: 'terminal' | 'desktop') {
  await $.session.start({ cwd: TOP, surface, isInteractive: true })
  const ui = await $.ui.mount({
    plugin: 'flow',
    component: 'AbovePrompt',
    surface,
    props: BAND_PROPS,
  })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  return { ui, texts }
}

const TICKETS = `${TOP}/docs/specs/shop/tickets.md`
const TICKETS_MD = '# Tickets: shop\n\n- #1: Cart\n- #2: Checkout (blocked by #1)\n- #3: Receipt\n'
// A reviewed and committed spec with three tickets.
const SPLIT = { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: REVIEWED, [TICKETS]: TICKETS_MD }
const DONE_TO_TICKETS = ['✓ spec', '✓ reviewed', '✓ committed']
const issues = (...states: ('OPEN' | 'CLOSED')[]) =>
  Object.fromEntries(states.map((state, i) => [i + 1, { state, title: ['Cart', 'Checkout', 'Receipt'][i], body: 'Spec: docs/specs/shop/spec.md\nhttps://example.test/spec.md\n' }]))

const ALL_TODO = ['○ reviewed', '○ committed', '○ tickets', '○ implement', '○ review', '○ PR']

// Repo state, then the band's texts: the slug, each step, and the next command. [] is no band.
const TABLE: [string, Repo, Record<string, unknown>, string[]][] = [
  ['not a git repo', { isGit: false, branch: 'feature/shop' }, {}, []],
  ['no Specs: line', { branch: 'feature/shop', files: { [`${TOP}/CLAUDE.local.md`]: 'Tracker: github\n' } }, {}, []],
  ['no current spec', { files: { [`${TOP}/CLAUDE.local.md`]: LOCAL } }, {}, []],
  ['spec branch, no spec yet', { branch: 'feature/shop', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL } }, {},
    ['shop', '▸ spec', ...ALL_TODO, 'next: /to-spec']],
  ['spec', { branch: 'feature/shop', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: '# Shop' } }, {},
    ['shop', '✓ spec', '▸ reviewed', '○ committed', '○ tickets', '○ implement', '○ review', '○ PR', 'next: review-spec']],
  ['committed', { branch: 'feature/shop', committedOn: '2026-12-20', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: '# Shop' } }, {},
    ['shop', '✓ spec', '▸ reviewed', '✓ committed', '○ tickets', '○ implement', '○ review', '○ PR', 'next: review-spec']],
  ['reviewed, not committed yet', { branch: 'feature/shop', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: REVIEWED } }, {},
    ['shop', '✓ spec', '✓ reviewed', '▸ committed', '○ tickets', '○ implement', '○ review', '○ PR', 'next: commit the spec']],
  ['reviewed, committed the same day', { branch: 'feature/shop', committedOn: '2026-12-20', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: REVIEWED } }, {},
    ['shop', '✓ spec', '✓ reviewed', '✓ committed', '▸ tickets', '○ implement', '○ review', '○ PR', 'next: /to-tickets shop']],
  ['reviewed, the review committed a day later', { branch: 'feature/shop', committedOn: '2026-12-21', isReviewCommit: true, files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: REVIEWED } }, {},
    ['shop', '✓ spec', '✓ reviewed', '✓ committed', '▸ tickets', '○ implement', '○ review', '○ PR', 'next: /to-tickets shop']],
  ['a Reviewed: line below the title section does not count', { branch: 'feature/shop', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: '# Shop\n\n## Problem\n\nReviewed: 2026-12-20\n' } }, {},
    ['shop', '✓ spec', '▸ reviewed', '○ committed', '○ tickets', '○ implement', '○ review', '○ PR', 'next: review-spec']],
  ['reviewed then changed', { branch: 'feature/shop', committedOn: '2026-12-21', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: REVIEWED } }, {},
    ['shop', '✓ spec', '▸ reviewed', '✓ committed', '○ tickets', '○ implement', '○ review', '○ PR', 'next: review-spec']],
  ['other branch, last slug kept', { branch: 'main', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: '# Shop' } },
    { [`slug:${TOP}/.git`]: 'shop' },
    ['shop', '✓ spec', '▸ reviewed', '○ committed', '○ tickets', '○ implement', '○ review', '○ PR', 'next: review-spec']],
  ['tickets with some done', { branch: 'feature/shop', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'OPEN', 'OPEN') }, {},
    ['shop', ...DONE_TO_TICKETS, '✓ tickets 1/3', '▸ implement', '○ review', '○ PR', 'next: /implement-all shop']],
  ['all tickets done', { branch: 'feature/shop', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'CLOSED', 'CLOSED') }, {},
    ['shop', ...DONE_TO_TICKETS, '✓ tickets 3/3', '✓ implement', '▸ review', '○ PR', 'next: comprehensive-review']],
  ['ticket branch, its spec from the ticket\'s spec line', { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'OPEN', 'OPEN') },
    { [`slug:${TOP}/.git`]: 'other' },
    ['shop', '#2', ...DONE_TO_TICKETS, '✓ tickets 1/3', '▸ implement', '○ review', '○ PR', 'next: /implement-all shop']],
  ['ticket branch, reviewed, open PR', { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'OPEN', 'OPEN'), pr: { number: 9, state: 'OPEN' } },
    { [`reviewed:${TOP}/.git`]: ['2-checkout'] },
    ['shop', '#2', ...DONE_TO_TICKETS, '✓ tickets 1/3', '▸ implement', '✓ review', '✓ PR #9 open', 'next: /implement-all shop']],
  ['spec branch, reviewed, open PR', { branch: 'feature/shop', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'CLOSED', 'CLOSED'), pr: { number: 12, state: 'OPEN' } },
    { [`reviewed:${TOP}/.git`]: ['feature/shop'] },
    ['shop', ...DONE_TO_TICKETS, '✓ tickets 3/3', '✓ implement', '✓ review', '✓ PR #12 open']],
  ['spec branch, PR closed unmerged', { branch: 'feature/shop', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'CLOSED', 'CLOSED'), pr: { number: 12, state: 'CLOSED' } },
    { [`reviewed:${TOP}/.git`]: ['feature/shop'] },
    ['shop', ...DONE_TO_TICKETS, '✓ tickets 3/3', '✓ implement', '✓ review', '▸ PR #12 closed', 'next: open the PR']],
  ['no gh: the steps from files and git still show', { branch: 'feature/shop', committedOn: '2026-12-20', files: SPLIT, gh: false }, {},
    ['shop', ...DONE_TO_TICKETS, '? tickets', '? implement', '○ review', '? PR', 'gh unavailable', 'next: /implement-all shop']],
  ['no gh, spec not split yet: the tracker steps unknown', { branch: 'feature/shop', committedOn: '2026-12-20', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: REVIEWED }, gh: false }, {},
    ['shop', ...DONE_TO_TICKETS, '? tickets', '? implement', '○ review', '? PR', 'gh unavailable', 'next: /to-tickets shop']],
  ['a ticket gh cannot find counts as open, not as gh unavailable', { branch: 'feature/shop', committedOn: '2026-12-20', files: { ...SPLIT, [TICKETS]: '- #1: Cart\n- #404: Gone\n' }, issues: issues('CLOSED') }, {},
    ['shop', ...DONE_TO_TICKETS, '✓ tickets 1/2', '▸ implement', '○ review', '○ PR', 'next: /implement-all shop']],
  ['no gh on a ticket branch: the last slug', { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, gh: false },
    { [`slug:${TOP}/.git`]: 'shop' },
    ['shop', '#2', ...DONE_TO_TICKETS, '? tickets', '? implement', '○ review', '? PR', 'gh unavailable', 'next: /implement-all shop']],
]

for (const surface of ['terminal', 'desktop'] as const) {
  for (const [name, state, store, expected] of TABLE) {
    test(`${surface}: ${name}`, async ($, on) => {
      repo(on, state, store)
      const { ui, texts } = await band($, surface)
      expect(texts).toEqual(expected)
      await ui.unmount()
    })
  }

  test(`${surface}: Hide hides the band for the session`, async ($, on) => {
    repo(on, { branch: 'feature/shop', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL } })
    const { ui } = await band($, surface)
    await ui.press({ key: 'hide' })
    expect(await ui.findAll({ type: 'Text' })).toEqual([])
    await ui.unmount()
  })
}

test('a flow skill called with a slug makes it the current spec, kept in the store', async ($, on) => {
  const store: Record<string, unknown> = {}
  repo(on, { files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: '# Shop' }, specDirs: ['shop', 'other'] }, store)
  on('skill.prompt', (_, e) => ({ text: e.text }))
  const before = await band($, 'terminal')
  expect(before.texts).toEqual([])
  await before.ui.unmount()

  await $.skill.prompt({ skill: 'man', text: 'ARGUMENTS: other' })
  await $.skill.prompt({ skill: 'implement-all', text: 'Read docs/specs/other/spec.md' })
  await $.skill.prompt({ skill: 'to-tickets', text: '# To tickets\n\nARGUMENTS: shop' })
  const ui = await $.ui.mount({
    plugin: 'flow',
    component: 'AbovePrompt',
    surface: 'terminal',
    props: BAND_PROPS,
  })
  expect((await ui.find({ type: 'Text', text: /^next:/ }))?.text).toBe('next: review-spec')
  expect((await ui.findAll({ type: 'Text' }))[0]?.text).toBe('shop')
  await ui.unmount()
})

test('a commit shows on the band after the turn, not while drawing', async ($, on) => {
  const r: Repo = { branch: 'feature/shop', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: '# Shop' } }
  repo(on, r)
  on('turn.complete', (_, e) => ({ text: e.answer }))
  const { ui } = await band($, 'terminal')
  r.committedOn = '2026-12-20'
  expect((await ui.find({ type: 'Text', text: /committed/ }))?.text).toBe('○ committed')
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  expect((await ui.find({ type: 'Text', text: /committed/ }))?.text).toBe('✓ committed')
  await ui.unmount()
})

const turn = { answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as const

async function bandTexts($: Engine) {
  const ui = await $.ui.mount({ plugin: 'flow', component: 'AbovePrompt', surface: 'terminal', props: BAND_PROPS })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  await ui.unmount()
  return texts
}

test('gh runs on a cache miss and after a flow skill, not on every turn or while drawing', async ($, on) => {
  const r: Repo = { branch: 'feature/shop', committedOn: '2026-12-20', files: SPLIT, issues: issues('OPEN', 'OPEN', 'OPEN'), ghCalls: [] }
  repo(on, r)
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('skill.prompt', (_, e) => ({ text: e.text }))
  const { ui } = await band($, 'terminal')
  const calls = r.ghCalls!.length
  expect(calls).toBe(4) // three tickets and the PR
  r.issues = issues('CLOSED', 'OPEN', 'OPEN')
  await $.turn.complete(turn)
  await ui.findAll({ type: 'Text' })
  expect(r.ghCalls!.length).toBe(calls)
  expect((await ui.find({ type: 'Text', text: /tickets/ }))?.text).toBe('✓ tickets 0/3')
  await $.skill.prompt({ skill: 'implement', text: 'ARGUMENTS: #1' })
  await $.turn.complete(turn)
  expect((await ui.find({ type: 'Text', text: /tickets/ }))?.text).toBe('✓ tickets 1/3')
  await $.turn.complete(turn)
  expect(r.ghCalls!.length).toBe(calls * 2)
  await ui.unmount()
})

test('the PR poll runs every 5 minutes while the PR is open, and stops after it merged', async ($, on) => {
  const clock = mock.clock(on)
  const r: Repo = { branch: 'feature/shop', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'CLOSED', 'CLOSED'), pr: { number: 12, state: 'OPEN' }, ghCalls: [] }
  repo(on, r)
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  const calls = r.ghCalls!.length
  r.pr = { number: 12, state: 'MERGED' }
  await clock.advance(4 * 60_000)
  expect(r.ghCalls!.length).toBe(calls)
  expect(await bandTexts($)).toContain('✓ PR #12 open')
  await clock.advance(60_000)
  expect(r.ghCalls!.length).toBe(calls * 2)
  expect(await bandTexts($)).toContain('✓ PR #12 merged')
  await clock.advance(15 * 60_000)
  expect(r.ghCalls!.length).toBe(calls * 2)
})

test('the PR poll stops when gh fails, and a ticket branch asks for its spec line once', async ($, on) => {
  const clock = mock.clock(on)
  const r: Repo = { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'OPEN', 'OPEN'), pr: { number: 9, state: 'OPEN' }, ghCalls: [] }
  repo(on, r, { [`slug:${TOP}/.git`]: 'shop' })
  on('turn.complete', (_, e) => ({ text: e.answer }))
  r.issues![2]!.body = 'no spec line'
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  r.gh = false
  await clock.advance(5 * 60_000)
  expect(await bandTexts($)).toContain('gh unavailable')
  const calls = r.ghCalls!.length
  await $.turn.complete(turn)
  await clock.advance(20 * 60_000)
  expect(r.ghCalls!.length).toBe(calls)
})

test('no poll without gh, until a flow skill runs', async ($, on) => {
  const clock = mock.clock(on)
  const r: Repo = { branch: 'feature/shop', committedOn: '2026-12-20', files: SPLIT, gh: false, ghCalls: [] }
  repo(on, r)
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('skill.prompt', (_, e) => ({ text: e.text }))
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  const calls = r.ghCalls!.length
  await clock.advance(20 * 60_000)
  await $.turn.complete(turn)
  expect(r.ghCalls!.length).toBe(calls)
  delete r.gh
  r.issues = issues('CLOSED', 'OPEN', 'OPEN')
  r.pr = { number: 12, state: 'OPEN' }
  await $.skill.prompt({ skill: 'implement-all', text: 'ARGUMENTS: shop' })
  await $.turn.complete(turn)
  expect(await bandTexts($)).toEqual(['shop', ...DONE_TO_TICKETS, '✓ tickets 1/3', '▸ implement', '○ review', '✓ PR #12 open', 'next: /implement-all shop'])
  const after = r.ghCalls!.length
  await clock.advance(5 * 60_000)
  expect(r.ghCalls!.length).toBeGreaterThan(after)
})

test('a review skill marks its branch reviewed once its sub-agent reports, and not after a failed one', async ($, on) => {
  repo(on, { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'OPEN', 'OPEN') })
  on('skill.prompt', (_, e) => ({ text: e.text }))
  on('agent.report', (_, e) => ({ text: e.text }))
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  const report = { agentId: 'a1', subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' }, status: 'completed', text: '## Standards\nnone' } as const
  await $.agent.report(report as never)
  expect(await bandTexts($)).toContain('○ review')
  await $.skill.prompt({ skill: 'simple-review', text: '# Simple review' })
  await $.agent.report({ ...report, status: 'failed' } as never)
  await $.agent.report(report as never)
  expect(await bandTexts($)).toContain('○ review')
  await $.skill.prompt({ skill: 'simple-review', text: '# Simple review' })
  expect(await bandTexts($)).toContain('○ review')
  await $.agent.report(report as never)
  expect(await bandTexts($)).toContain('✓ review')
})

const SEP = ' \\e[2m│\\e[22m '

async function statusLine($: Engine) {
  const ui = await $.ui.mount({
    plugin: 'flow',
    component: 'StatusLine',
    surface: 'terminal',
    props: { isManaged: false, isWorking: false, maxRows: 5, columns: 120, text: 'mine' },
  })
  const text = (await ui.find({ type: 'Text' }))?.text
  await ui.unmount()
  return text
}

// Draws the status line text it is handed, with ESC as `\e`.
function drawText(on: On) {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{String((e.props as { text: string | null }).text).replaceAll('\x1b', '\\e')}</Text>
  })
}

// Repo state, then the status line: the user's text and the work segment, the step only while the band is hidden.
const LINES: [string, Repo, Record<string, unknown>, string, string][] = [
  ['spec branch', { branch: 'feature/shop', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'OPEN', 'OPEN') }, {},
    'shop', 'shop · ▸ implement'],
  ['ticket branch, with its title', { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'OPEN', 'OPEN') }, {},
    'shop · #2 Checkout', 'shop · #2 Checkout · ▸ implement'],
  ['no gh on a ticket branch: no title, the step unknown', { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, gh: false },
    { [`slug:${TOP}/.git`]: 'shop' }, 'shop · #2', 'shop · #2 · ? implement'],
  ['no gh, the title kept from an earlier fetch', { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, gh: false },
    { [`slug:${TOP}/.git#2`]: 'shop', [`title:${TOP}/.git#2`]: 'Checkout' }, 'shop · #2 Checkout', 'shop · #2 Checkout · ? implement'],
  ['a title with control characters is cleaned', { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, issues: { ...issues('CLOSED', 'OPEN', 'OPEN'), 2: { state: 'OPEN', title: 'Check\x1b[2Jout', body: 'Spec: docs/specs/shop/spec.md' } } }, {},
    'shop · #2 Check[2Jout', 'shop · #2 Check[2Jout · ▸ implement'],
  ['every step done: no step', { branch: 'feature/shop', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'CLOSED', 'CLOSED'), pr: { number: 12, state: 'OPEN' } },
    { [`reviewed:${TOP}/.git`]: ['feature/shop'] }, 'shop', 'shop'],
  ['no current spec: nothing added', { files: { [`${TOP}/CLAUDE.local.md`]: LOCAL } }, {}, 'mine', 'mine'],
]

for (const [name, state, store, shown, hidden] of LINES) {
  test(`status line: ${name}`, async ($, on) => {
    repo(on, state, store)
    drawText(on)
    const { ui } = await band($, 'terminal')
    const line = (work: string) => (work === 'mine' ? 'mine' : `mine${SEP}${work}`)
    expect(await statusLine($)).toBe(line(shown))
    if ((await ui.findAll({ type: 'Button' })).length > 0) await ui.press({ key: 'hide' })
    expect(await statusLine($)).toBe(line(hidden))
    await ui.unmount()
  })
}

test('a ticket\'s title is asked of gh once and kept; a slug kept without a title asks once more', async ($, on) => {
  const r: Repo = { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'OPEN', 'OPEN'), ghCalls: [] }
  repo(on, r, { [`slug:${TOP}/.git#2`]: 'shop' })
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('skill.prompt', (_, e) => ({ text: e.text }))
  drawText(on)
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  expect(await statusLine($)).toBe(`mine${SEP}shop · #2 Checkout`)
  await $.skill.prompt({ skill: 'implement', text: 'ARGUMENTS: #2' })
  await $.turn.complete(turn)
  expect(r.ghCalls!.filter(c => c === 'issue view 2 --json body,title')).toHaveLength(1)
})

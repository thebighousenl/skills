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
  worktree?: string // the worktree's top, when the session runs in one; the main checkout stays at TOP
  branch?: string
  files?: Record<string, string>
  committedOn?: string // the day of the spec's last commit; unset when it has none
  isOnDefault?: boolean // the spec is committed on the default branch
  isReviewCommit?: boolean // the spec's last commit is the one that added its Reviewed: line
  specDirs?: string[] // the folders under the specs folder; shop when unset
  otherBranchTickets?: number[] // tickets a tickets.md lists only in another branch's history
  gh?: false // gh missing, logged out or offline
  issues?: Record<number, { state: 'OPEN' | 'CLOSED'; body?: string; title?: string }>
  pr?: { number: number; state: 'OPEN' | 'CLOSED' | 'MERGED'; author?: object; headRefOid?: string; statusCheckRollup?: object[]; reviews?: object[]; comments?: object[] }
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
    value: (r.specDirs ?? ['shop']).map(name => ({ name, kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false })),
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
      if (args === `pr view ${r.branch ?? 'main'} --json number,state,url,author,headRefOid,statusCheckRollup,reviews,comments`) {
        return r.pr
          ? ran(JSON.stringify({ ...r.pr, url: `https://example.test/pull/${r.pr.number}` }))
          : ran('', 1, `no pull requests found for branch "${r.branch ?? 'main'}"`)
      }
      return ran('', 1, 'unknown')
    }
    if (r.isGit === false) return ran('', 128)
    if (args.startsWith('rev-parse')) return ran(`${r.worktree ?? TOP}\n${TOP}/.git\n`)
    if (args === 'branch --show-current') return ran(`${r.branch ?? 'main'}\n`)
    const listed = args.match(/^log --all -1 --format=%H -E -G\^\[-\*\]\[\[:space:\]\]\+#(\d+)\(\[\^0-9\]\|\$\) -- \/r\/docs\/specs\/\*\/tickets\.md$/)
    if (listed) return ran(r.otherBranchTickets?.includes(Number(listed[1])) ? 'abc\n' : '')
    if (args === `log -1 --format=%H %as -- ${SPEC}`) return ran(r.committedOn ? `last ${r.committedOn}\n` : '')
    if (args === `log -1 --format=%H origin/HEAD -- ${SPEC}`) return ran(r.isOnDefault ? 'last\n' : '')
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

const RUN_FILE = `${TOP}/.git/implement-all/shop.json`
// A run file whose tickets #1, #2, #3 are in these states; the band reads only version, key and state.
const run = (...states: string[]) => JSON.stringify({ version: 1, tickets: states.map((state, i) => ({ key: `#${i + 1}`, state })) })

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
    ['shop', '✓ spec', '✓ reviewed', '✓ committed', '▸ tickets', '○ implement', '○ review', '○ PR', 'next: /to-tickets shop or /implement shop']],
  ['reviewed, the review committed a day later', { branch: 'feature/shop', committedOn: '2026-12-21', isReviewCommit: true, files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: REVIEWED } }, {},
    ['shop', '✓ spec', '✓ reviewed', '✓ committed', '▸ tickets', '○ implement', '○ review', '○ PR', 'next: /to-tickets shop or /implement shop']],
  ['a Reviewed: line below the title section does not count', { branch: 'feature/shop', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: '# Shop\n\n## Problem\n\nReviewed: 2026-12-20\n' } }, {},
    ['shop', '✓ spec', '▸ reviewed', '○ committed', '○ tickets', '○ implement', '○ review', '○ PR', 'next: review-spec']],
  ['reviewed then changed', { branch: 'feature/shop', committedOn: '2026-12-21', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: REVIEWED } }, {},
    ['shop', '✓ spec', '▸ reviewed', '✓ committed', '○ tickets', '○ implement', '○ review', '○ PR', 'next: review-spec']],
  ['the slug kept for this branch', { branch: 'main', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: '# Shop' } },
    { [`slug:${TOP}/.git@main`]: 'shop' },
    ['shop', '✓ spec', '▸ reviewed', '○ committed', '○ tickets', '○ implement', '○ review', '○ PR', 'next: review-spec']],
  ['a branch with no slug kept for it shows no other branch\'s spec', { branch: 'task/typo', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: '# Shop' } },
    { [`slug:${TOP}/.git@main`]: 'shop' }, []],
  ['small spec built without tickets: reviewed, open PR', { branch: 'feature/shop', committedOn: '2026-12-20', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: REVIEWED }, pr: { number: 7, state: 'OPEN' } },
    { [`reviewed:${TOP}/.git`]: ['feature/shop'] },
    ['shop', ...DONE_TO_TICKETS, '✓ tickets', '✓ implement', '✓ review', '✓ PR #7 open']],
  ['small spec being built without tickets: implement is current', { branch: 'feature/shop', committedOn: '2026-12-20', isOnDefault: true, files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: REVIEWED } }, {},
    ['shop', ...DONE_TO_TICKETS, '✓ tickets', '▸ implement', '○ review', '○ PR', 'next: /implement shop']],
  ['small spec on the default branch, not started: tickets is current', { branch: 'main', committedOn: '2026-12-20', isOnDefault: true, files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: REVIEWED } },
    { [`slug:${TOP}/.git@main`]: 'shop' },
    ['shop', ...DONE_TO_TICKETS, '▸ tickets', '○ implement', '○ review', '○ PR', 'next: /to-tickets shop or /implement shop']],
  ['small spec with an open PR, not reviewed', { branch: 'feature/shop', committedOn: '2026-12-20', isOnDefault: true, files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: REVIEWED }, pr: { number: 7, state: 'OPEN' } }, {},
    ['shop', ...DONE_TO_TICKETS, '✓ tickets', '✓ implement', '▸ review', '✓ PR #7 open', 'next: simple-review']],
  ['tickets merged into the spec branch by /implement-all count as done', { branch: 'feature/shop', committedOn: '2026-12-20',
    files: { ...SPLIT, [RUN_FILE]: run('merged', 'merged', 'building') }, issues: issues('OPEN', 'OPEN', 'OPEN') }, {},
    ['shop', ...DONE_TO_TICKETS, '✓ tickets 2/3', '▸ implement', '○ review', '○ PR', 'next: /implement-all shop']],
  ['every ticket merged into the spec branch: implement done', { branch: 'feature/shop', committedOn: '2026-12-20',
    files: { ...SPLIT, [RUN_FILE]: run('merged', 'merged', 'merged') }, issues: issues('OPEN', 'OPEN', 'OPEN') }, {},
    ['shop', ...DONE_TO_TICKETS, '✓ tickets 3/3', '✓ implement', '▸ review', '○ PR', 'next: comprehensive-review']],
  ['tickets with some done', { branch: 'feature/shop', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'OPEN', 'OPEN') }, {},
    ['shop', ...DONE_TO_TICKETS, '✓ tickets 1/3', '▸ implement', '○ review', '○ PR', 'next: /implement-all shop']],
  ['all tickets done', { branch: 'feature/shop', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'CLOSED', 'CLOSED') }, {},
    ['shop', ...DONE_TO_TICKETS, '✓ tickets 3/3', '✓ implement', '▸ review', '○ PR', 'next: comprehensive-review']],
  ['ticket branch, its spec from the ticket\'s spec line', { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'OPEN', 'OPEN') },
    { [`slug:${TOP}/.git@2-checkout`]: 'other' },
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
    ['shop', ...DONE_TO_TICKETS, '? tickets', '? implement', '○ review', '? PR', 'gh unavailable', 'next: /to-tickets shop or /implement shop']],
  ['a ticket gh cannot find counts as open, not as gh unavailable', { branch: 'feature/shop', committedOn: '2026-12-20', files: { ...SPLIT, [TICKETS]: '- #1: Cart\n- #404: Gone\n' }, issues: issues('CLOSED') }, {},
    ['shop', ...DONE_TO_TICKETS, '✓ tickets 1/2', '▸ implement', '○ review', '○ PR', 'next: /implement-all shop']],
  ['a branch starting with digits no spec lists is no ticket branch: the last slug', { branch: '2024-cleanup', committedOn: '2026-12-20', files: SPLIT,
    issues: { ...issues('CLOSED', 'OPEN', 'OPEN'), 2024: { state: 'OPEN', title: 'Unrelated', body: 'Spec: docs/specs/other/spec.md' } } },
    { [`slug:${TOP}/.git@2024-cleanup`]: 'shop' },
    ['shop', ...DONE_TO_TICKETS, '✓ tickets 1/3', '▸ implement', '○ review', '○ PR', 'next: /implement-all shop']],
  ['a branch starting with digits a spec lists is a ticket branch', { branch: '2024-cleanup', committedOn: '2026-12-20', files: { ...SPLIT, [TICKETS]: '- #2024: Cleanup\n' },
    issues: { 2024: { state: 'OPEN', title: 'Cleanup', body: 'Spec: docs/specs/shop/spec.md' } } },
    { [`slug:${TOP}/.git@2024-cleanup`]: 'other' },
    ['shop', '#2024', ...DONE_TO_TICKETS, '✓ tickets 0/1', '▸ implement', '○ review', '○ PR', 'next: /implement-all shop']],
  ['a ticket branch made from main, its tickets.md only on another branch', { branch: '3-receipt', committedOn: '2026-12-20', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: REVIEWED },
    otherBranchTickets: [3], issues: { 3: { state: 'OPEN', title: 'Receipt', body: 'Spec: docs/specs/shop/spec.md' } } },
    { [`slug:${TOP}/.git@3-receipt`]: 'other' },
    ['shop', '#3', ...DONE_TO_TICKETS, '▸ tickets', '○ implement', '○ review', '○ PR', 'next: /to-tickets shop or /implement shop']],
  ['no gh on a ticket branch: the last slug', { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, gh: false },
    { [`slug:${TOP}/.git@2-checkout`]: 'shop' },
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

test('a branch starting with digits no spec lists asks gh nothing about that number', async ($, on) => {
  const r: Repo = { branch: '2024-cleanup', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'OPEN', 'OPEN'), ghCalls: [] }
  repo(on, r, { [`slug:${TOP}/.git@2024-cleanup`]: 'shop' })
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  expect(r.ghCalls!.length).toBeGreaterThan(0)
  expect(r.ghCalls!.filter(c => c.startsWith('issue view 2024 '))).toEqual([])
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
  repo(on, r, { [`slug:${TOP}/.git@2-checkout`]: 'shop' })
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

test('/implement without tickets moves the band within one turn, with skill.prompt withheld from mods', async ($, on) => {
  const state: Repo = { branch: 'main', committedOn: '2026-12-20', isOnDefault: true, files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, [SPEC]: REVIEWED }, ghCalls: [] }
  repo(on, state)
  on('tool.call', () => ({ result: {} }) as never)
  on('agent.report', (_, e) => ({ text: e.text }))
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  expect(await bandTexts($)).toEqual([])
  const bash = (command: string) => $.tool.call({ tool: 'Bash', command } as never)

  state.branch = 'feature/shop'
  await bash('git fetch -q && git switch -c feature/shop')
  expect(await bandTexts($)).toContain('▸ implement')
  const asked = state.ghCalls!.length
  await bash('git status -s')
  await bash('git add -A && git commit -qm "Add shop"')
  expect(state.ghCalls!.length).toBe(asked)

  const report = { agentId: 'a1', subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' }, status: 'completed' } as const
  await $.agent.report({ ...report, text: 'Which files changed: 2' } as never)
  expect(await bandTexts($)).toContain('▸ implement')
  await $.agent.report({ ...report, status: 'failed', text: '0 findings' } as never)
  expect(await bandTexts($)).toContain('▸ implement')
  await $.agent.report({ ...report, text: '## Spec\n1. Gap\n\n1 findings, worst: a gap' } as never)
  const reviewed = await bandTexts($)
  expect(reviewed).toContain('✓ implement')
  expect(reviewed).toContain('✓ review')
  expect(reviewed).toContain('▸ PR')

  state.pr = { number: 7, state: 'OPEN' }
  await bash('git push -q && gh pr create --title Shop --body x')
  expect(await bandTexts($)).toContain('✓ PR #7 open')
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
    { [`slug:${TOP}/.git@2-checkout`]: 'shop' }, 'shop · #2', 'shop · #2 · ? implement'],
  ['no gh, the title kept from an earlier fetch', { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, gh: false },
    { [`slug:${TOP}/.git#2`]: 'shop', [`title:${TOP}/.git#2`]: 'Checkout' }, 'shop · #2 Checkout', 'shop · #2 Checkout · ? implement'],
  ['a title with control characters is cleaned', { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, issues: { ...issues('CLOSED', 'OPEN', 'OPEN'), 2: { state: 'OPEN', title: 'Check\x1b[2Jout', body: 'Spec: docs/specs/shop/spec.md' } } }, {},
    'shop · #2 Check[2Jout', 'shop · #2 Check[2Jout · ▸ implement'],
  ['every step done: no step', { branch: 'feature/shop', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'CLOSED', 'CLOSED'), pr: { number: 12, state: 'OPEN' } },
    { [`reviewed:${TOP}/.git`]: ['feature/shop'] }, 'shop', 'shop'],
  ['no current spec: nothing added', { files: { [`${TOP}/CLAUDE.local.md`]: LOCAL } }, {}, 'mine', 'mine'],
  ['in a worktree, CLAUDE.local.md is read from the main checkout', { worktree: '/w', branch: 'feature/shop', files: { [`${TOP}/CLAUDE.local.md`]: LOCAL, '/w/docs/specs/shop/spec.md': '# Shop\n' }, gh: false }, {},
    'shop', 'shop · ▸ reviewed'],
  ['a spec line naming .. is no slug: the spec comes from tickets.md', { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, issues: { 2: { state: 'OPEN', title: 'Checkout', body: 'Spec: docs/specs/../spec.md' } } }, {},
    'shop · #2 Checkout', 'shop · #2 Checkout · ? implement'],
  ['a spec line with an escape is no slug: the spec comes from tickets.md', { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, issues: { 2: { state: 'OPEN', title: 'Checkout', body: 'Spec: docs/specs/sh\x1b[8mop/spec.md' } } }, {},
    'shop · #2 Checkout', 'shop · #2 Checkout · ? implement'],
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

// Records the toasts the plugin shows; `(stays)` marks the needs-you kind.
function toasts(on: On) {
  const shown: string[] = []
  on('ui.toast', (_, e) => {
    shown.push(`${e.text}${e.timeoutMs ? ' (stays)' : ''}`)
    return { value: undefined }
  })
  on('audio.play', () => ({ value: undefined }))
  return shown
}

// The session is busy (a turn runs) or idle, as $.session.info() answers.
function session(on: On, status: () => 'busy' | 'idle') {
  on('session.info', () => ({ value: { state: { status: status() } } as never }))
}

// simple-review's SKILL.md, word for word; scripts/check-skills.sh fails when the skill no longer holds this line.
const CLOSING_RULE = 'End with one line: `<N> findings, worst: <the worst one>`, or `0 findings`.'
const [MANY, NONE] = [...CLOSING_RULE.matchAll(/`([^`]+)`/g)].map(m => m[1]!)
const REPORT = { agentId: 'a1', subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' }, status: 'completed' } as const

test('simple-review\'s closing line, as the skill writes it, raises a done toast', async ($, on) => {
  repo(on, { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'OPEN', 'OPEN') })
  on('skill.prompt', (_, e) => ({ text: e.text }))
  on('agent.report', (_, e) => ({ text: e.text }))
  const shown = toasts(on)
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  const line = MANY!.replace('<N>', '2').replace('<the worst one>', 'Empty cart returns 500')
  for (const [id, last] of [['a1', line], ['a2', NONE!], ['a3', 'All good.']] as const) {
    await $.skill.prompt({ skill: 'simple-review', text: '# Simple review' })
    await $.agent.report({ ...REPORT, agentId: id, text: `## Standards\nnone\n\n${last}\n` } as never)
  }
  expect(shown).toEqual([
    '✓ simple-review of 2-checkout: 2 findings, worst: Empty cart returns 500',
    '✓ simple-review of 2-checkout: 0 findings',
  ])
})

test('no done toast while busy for a report in front of the user; one for a sub-agent\'s own review', async ($, on) => {
  let status: 'busy' | 'idle' = 'busy'
  repo(on, { branch: '2-checkout', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'OPEN', 'OPEN') })
  on('skill.prompt', (_, e) => ({ text: e.text }))
  on('agent.report', (_, e) => ({ text: e.text }))
  session(on, () => status)
  const shown = toasts(on)
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  const report = (agentId: string, parentAgentId?: string) => ({ ...REPORT, agentId, parentAgentId, text: '0 findings' }) as never
  await $.skill.prompt({ skill: 'simple-review', text: '# Simple review' })
  await $.agent.report(report('a1'))
  expect(shown).toEqual([])
  await $.skill.prompt({ skill: 'simple-review', text: '# Simple review' })
  await $.agent.report(report('a2', 'ticket-agent'))
  status = 'idle'
  await $.skill.prompt({ skill: 'simple-review', text: '# Simple review' })
  await $.agent.report(report('a3'))
  expect(shown).toEqual(['✓ simple-review of 2-checkout: 0 findings', '✓ simple-review of 2-checkout: 0 findings'])
})

test('the PR poll raises a failing check once per commit, a new review comment by another, and the merge', async ($, on) => {
  const clock = mock.clock(on)
  const r: Repo = { branch: 'feature/shop', committedOn: '2026-12-20', files: SPLIT, issues: issues('CLOSED', 'CLOSED', 'CLOSED'),
    pr: { number: 12, state: 'OPEN', author: { login: 'me' }, headRefOid: 'h1', statusCheckRollup: [{ name: 'test', conclusion: 'SUCCESS' }], comments: [{ id: 'c0', author: { login: 'bob' } }] } }
  repo(on, r)
  session(on, () => 'busy')
  const shown = toasts(on)
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  expect(shown).toEqual([])
  r.pr = { ...r.pr!, statusCheckRollup: [{ name: 'test', conclusion: 'FAILURE' }, { context: 'lint', state: 'ERROR' }, { name: 'build', conclusion: '' }] }
  await clock.advance(5 * 60_000)
  await clock.advance(5 * 60_000)
  expect(shown).toEqual(['✗ PR #12: test, lint failed (stays)'])
  r.pr = { ...r.pr!, headRefOid: 'h2', reviews: [{ id: 'r1', state: 'APPROVED', author: { login: 'carol' } }, { id: 'r2', state: 'CHANGES_REQUESTED', author: { login: 'alice' } }, { id: 'r3', state: 'COMMENTED', author: { login: 'me' } }] }
  await clock.advance(5 * 60_000)
  expect(shown.slice(1)).toEqual(['✗ PR #12: test, lint failed (stays)', '? PR #12: new review comment by alice (stays)'])
  r.pr = { ...r.pr!, state: 'MERGED', statusCheckRollup: [] }
  await clock.advance(5 * 60_000)
  expect(shown.slice(3)).toEqual(['✓ PR #12 merged'])
})

test('a sub-agent saving a research file raises a done toast; other files and the main loop do not', async ($, on) => {
  repo(on, { branch: 'feature/shop', files: SPLIT })
  on('tool.call', () => ({ result: {} }))
  const shown = toasts(on)
  await $.session.start({ cwd: TOP, surface: 'terminal', isInteractive: true })
  const write = (file_path: string, agentId?: string) => $.tool.call({ tool: 'Write', file_path, content: 'x', agentId } as never)
  await write(`${TOP}/docs/specs/shop/research.md`, 'r1')
  await write(`${TOP}/docs/specs/shop/research.md`, 'r1')
  await write(`${TOP}/docs/research/gh-checks.md`, 'r2')
  await write(`${TOP}/docs/research/main.md`)
  await write(`${TOP}/docs/specs/shop/spec.md`, 'r3')
  expect(shown).toEqual(['✓ research saved specs/shop/research.md', '✓ research saved docs/research/gh-checks.md'])
})

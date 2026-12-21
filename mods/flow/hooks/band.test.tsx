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
    const ran = (stdout: string, exitCode = 0) => ({
      value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
    })
    if (r.isGit === false) return ran('', 128)
    const args = e.argv.slice(1).join(' ')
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

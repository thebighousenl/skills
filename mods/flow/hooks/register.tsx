import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Band, Modes, Pr, Step, Tracker } from '../types'

const modes = atom({ plugin: 'flow', key: 'modes' } as const, { concise: false, ponytail: null } as Modes)
const band = atom({ plugin: 'flow', key: 'band' } as const, null as Band)
const isBandHidden = atom({ plugin: 'flow', key: 'isBandHidden' } as const, false)
// The PR poll's latest result is `tracker.pr`; the toasts (#38) and status line (#35) read it here.
const tracker = atom({ plugin: 'flow', key: 'tracker' } as const, null as Tracker)
// Set by a flow skill, so the next turn's end asks gh again.
const isTrackerStale = atom({ plugin: 'flow', key: 'isTrackerStale' } as const, false)
// The branch a review skill started on, recorded once its sub-agent reports.
const reviewing = atom({ plugin: 'flow', key: 'reviewing' } as const, null as string | null)

const POLL_MS = 5 * 60_000
let poll: Timer | null = null
// Tickets whose spec line gh was asked for without an answer; asked again only after a flow skill.
const askedTickets = new Set<number>()

const MODE_PROMPT = /^\s*(\/concise|\/ponytail|stop ponytail)\b/i

const STEPS: Step[] = ['spec', 'reviewed', 'committed', 'tickets', 'implement', 'review', 'PR']

// The command for the first step not done.
const NEXT: Record<Step, (b: NonNullable<Band>) => string> = {
  spec: () => '/to-spec',
  reviewed: () => 'review-spec',
  committed: () => 'commit the spec',
  tickets: b => `/to-tickets ${b.slug}`,
  implement: b => `/implement-all ${b.slug}`,
  review: b => (b.ticket ? 'simple-review' : 'comprehensive-review'),
  PR: () => 'open the PR',
}

const REVIEW_SKILLS = new Set(['simple-review', 'comprehensive-review'])

// The skills of docs/flows.md that take a spec slug or work on one.
const FLOW_SKILLS = new Set([
  'to-spec', 'review-spec', 'to-tickets', 'ticket-to-spec', 'implement', 'implement-all',
  'simple-review', 'comprehensive-review',
])

async function readFile($: EngineInterface, path: string): Promise<string | null> {
  try {
    return await $.fs.read(path)
  } catch {
    return null
  }
}

async function git($: EngineInterface, args: string[]): Promise<string | null> {
  try {
    const ran = await $.process.run(['git', ...args])
    return ran.exitCode === 0 ? ran.stdout.trim() : null
  } catch {
    return null
  }
}

// Same paths as the concise skill's hook and ponytail's statusline script.
async function readModes($: EngineInterface): Promise<Modes> {
  const home = await $.env.get('HOME')
  const concisePath = (await $.env.get('CONCISE_STATE')) || `${home}/.claude/concise-mode`
  const ponytailPath = `${(await $.env.get('CLAUDE_CONFIG_DIR')) || `${home}/.claude`}/.ponytail-active`
  const concise = (await readFile($, concisePath))?.trim() === 'on'
  const flag = await readFile($, ponytailPath)
  const ponytail = flag === null ? null : (flag.split('\n')[0] ?? '').trim() || 'full'
  return { concise, ponytail }
}

// The repo, when it is one whose CLAUDE.local.md has a `Specs:` line. The common dir is shared by worktrees.
async function readRepo($: EngineInterface) {
  const dirs = await git($, ['rev-parse', '--show-toplevel', '--path-format=absolute', '--git-common-dir'])
  if (dirs === null) return null
  const [top = '', common = top] = dirs.split('\n')
  const specs = (await readFile($, `${top}/CLAUDE.local.md`))?.match(/^Specs:[ \t]*(\S+)/m)?.[1]
  return specs ? { common, specs: `${top}/${specs.replace(/\/+$/, '')}` } : null
}

type Repo = NonNullable<Awaited<ReturnType<typeof readRepo>>>

const slugKey = (common: string) => `slug:${common}`
const ticketSlugKey = (common: string, ticket: number) => `slug:${common}#${ticket}`
const reviewedKey = (common: string) => `reviewed:${common}`

// gh's answer, or null when gh is missing, logged out or offline.
async function gh($: EngineInterface, args: string[]) {
  try {
    return await $.process.run(['gh', ...args])
  } catch {
    return null
  }
}

// The slug a ticket's spec line names (`Spec: docs/specs/<slug>/spec.md`), asked of gh once per ticket and kept.
async function ticketSlug($: EngineInterface, repo: Repo, ticket: number, isDue: boolean) {
  const kept = (await $.store.get(ticketSlugKey(repo.common, ticket))) as string | undefined
  if (kept || (askedTickets.has(ticket) && !isDue)) return kept
  askedTickets.add(ticket)
  const ran = await gh($, ['issue', 'view', String(ticket), '--json', 'body', '--jq', '.body'])
  const slug = ran?.exitCode === 0 ? ran.stdout.match(/^Spec:[ \t]*\S*?([^/\s]+)\/spec\.md[ \t]*$/m)?.[1] : undefined
  if (slug) await $.store.set(ticketSlugKey(repo.common, ticket), slug)
  return slug
}

// The ticket numbers `tickets.md` lists, as `- #<n>: <title>`.
const listTickets = (text: string | null) => [...(text ?? '').matchAll(/^[-*][ \t]+#(\d+)\b/gm)].map(m => Number(m[1]))

// Ticket states and the branch's PR from gh. Only on a cache miss, after a flow skill, or by the PR poll.
async function readTracker($: EngineInterface, key: string, tickets: number[], branch: string, isDue: boolean): Promise<Tracker> {
  const old = await read($, tracker)
  if (!isDue && old?.key === key) return old
  const unavailable = { key, isGhUnavailable: true, closed: [], pr: null }
  const states = await Promise.all(tickets.map(n => gh($, ['issue', 'view', String(n), '--json', 'state', '--jq', '.state'])))
  // A ticket gh cannot find (deleted, mistyped) counts as open; any other failure means gh is unavailable.
  if (states.some(ran => ran?.exitCode !== 0 && !/could not resolve/i.test(ran?.stderr ?? ''))) return unavailable
  let pr: Pr | null = null
  if (branch) {
    const ran = await gh($, ['pr', 'view', branch, '--json', 'number,state,url'])
    if (ran?.exitCode === 0) {
      try {
        pr = JSON.parse(ran.stdout) as Pr
      } catch {
        return unavailable
      }
    } else if (!/no pull requests? found/i.test(ran?.stderr ?? '')) return unavailable
  }
  const closed = tickets.filter((_, i) => states[i]!.exitCode === 0 && states[i]!.stdout.trim() === 'CLOSED')
  return { key, isGhUnavailable: false, closed, pr }
}

async function readBand($: EngineInterface, isTrackerDue: boolean): Promise<Band> {
  const repo = await readRepo($)
  if (repo === null) return null
  const branch = (await git($, ['branch', '--show-current'])) ?? ''
  const ticket = Number(branch.match(/^(\d+)-/)?.[1]) || undefined
  const slug =
    branch.match(/^feature\/(.+)$/)?.[1] ??
    (ticket && (await ticketSlug($, repo, ticket, isTrackerDue))) ??
    ((await $.store.get(slugKey(repo.common))) as string | undefined)
  if (!slug) return null
  const specFile = `${repo.specs}/${slug}/spec.md`
  const done: Step[] = []
  const spec = await readFile($, specFile)
  if (spec !== null) {
    done.push('spec')
    // Only above the first section, so a quoted `Reviewed:` line in the body does not count.
    const reviewed = spec.split(/^## /m)[0]?.match(/^Reviewed:[ \t]*(\d{4}-\d{2}-\d{2})[ \t]*$/m)
    // Author dates survive a rebase. The commit that adds the line, and any commit on the review's day, are the review's own.
    const [last, committedOn] = (await git($, ['log', '-1', '--format=%H %as', '--', specFile]))?.split(' ') ?? []
    const isReviewed = reviewed && (!last || committedOn! <= reviewed[1]! ||
      last === (await git($, ['log', '-1', '--format=%H', `-S${reviewed[0]}`, '--', specFile])))
    if (isReviewed) done.push('reviewed')
    if (last) done.push('committed')
  }
  const tickets = listTickets(await readFile($, `${repo.specs}/${slug}/tickets.md`))
  if (tickets.length > 0) done.push('tickets')
  const known = await readTracker($, `${repo.common} ${slug} ${branch}`, tickets, branch, isTrackerDue)
  await update($, tracker, old => (JSON.stringify(old) === JSON.stringify(known) ? old : known))
  // implement is done once every ticket is closed; until then it is current, as the first step not done.
  if (tickets.length > 0 && known?.closed.length === tickets.length) done.push('implement')
  if (((await $.store.get(reviewedKey(repo.common))) as string[] | undefined)?.includes(branch)) done.push('review')
  if (known?.pr?.state === 'OPEN' || known?.pr?.state === 'MERGED') done.push('PR')
  return {
    slug,
    done,
    ticket,
    ticketCount: tickets.length > 0 ? `${known?.closed.length ?? 0}/${tickets.length}` : undefined,
    pr: known?.pr ?? null,
    isGhUnavailable: known?.isGhUnavailable ?? false,
  }
}

// The engine appends a skill's arguments as `ARGUMENTS: …`; the last word there naming a spec folder is the slug.
async function rememberSlug($: EngineInterface, text: string) {
  const at = text.lastIndexOf('ARGUMENTS:')
  if (at === -1) return
  const repo = await readRepo($)
  if (repo === null) return
  let names: Set<string>
  try {
    names = new Set((await $.fs.list(repo.specs)).filter(f => f.kind === 'dir').map(f => f.name))
  } catch {
    return
  }
  const slug = text.slice(at).split(/[^\w.-]+/).reverse().find(word => names.has(word))
  if (slug) await $.store.set(slugKey(repo.common), slug)
}

async function refresh($: EngineInterface, isTrackerDue = false) {
  const next = await readModes($)
  await update($, modes, old =>
    old.concise === next.concise && old.ponytail === next.ponytail ? old : next,
  )
  const nextBand = await readBand($, isTrackerDue)
  await update($, band, old => (JSON.stringify(old) === JSON.stringify(nextBand) ? old : nextBand))
  // Polls only while the branch has an open PR and gh answers; a flow skill starts it again.
  const isPolling = nextBand?.pr?.state === 'OPEN' && !nextBand.isGhUnavailable
  if (isPolling && poll === null) poll = $.clock.every(POLL_MS, () => void refresh($, true))
  if (!isPolling && poll !== null) {
    poll.cancel()
    poll = null
  }
}

// A review skill's sub-agent reported: its branch counts as reviewed, kept across sessions.
async function recordReview($: EngineInterface, branch: string) {
  const repo = await readRepo($)
  if (repo === null) return
  const key = reviewedKey(repo.common)
  const reviewed = ((await $.store.get(key)) as string[] | undefined) ?? []
  if (!reviewed.includes(branch)) await $.store.set(key, [...reviewed, branch])
}

function modesText(m: Modes): string {
  const parts: string[] = []
  if (m.concise) parts.push('concise')
  if (m.ponytail !== null) parts.push(m.ponytail === 'full' ? 'ponytail' : `ponytail ${m.ponytail}`)
  return parts.join(' · ')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await refresh($)
    return result
  })

  on('prompt.submit', async ($, e, next) => {
    const result = await next(e)
    if (MODE_PROMPT.test(e.text)) await refresh($)
    return result
  })

  on('skill.prompt', async ($, e, next) => {
    const result = await next(e)
    if (FLOW_SKILLS.has(e.skill)) {
      await rememberSlug($, e.text)
      if (REVIEW_SKILLS.has(e.skill)) {
        const branch = await git($, ['branch', '--show-current'])
        await update($, reviewing, () => branch || null)
      }
      await update($, isTrackerStale, () => true)
      await refresh($)
    }
    return result
  })

  on('agent.report', async ($, e, next) => {
    const result = await next(e)
    // The first report after a review skill started is its sub-agent's; a failed or stopped one records nothing.
    const branch = await read($, reviewing)
    if (branch !== null) {
      await update($, reviewing, () => null)
      if (e.status === 'completed') {
        await recordReview($, branch)
        await refresh($)
      }
    }
    return result
  })

  // Catches what changed outside a typed prompt: a mode set by a skill, a commit. gh only after a flow skill.
  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    const isTrackerDue = await read($, isTrackerStale)
    if (isTrackerDue) await update($, isTrackerStale, () => false)
    await refresh($, isTrackerDue)
    return result
  })

  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const added = modesText(await read($, modes))
    if (added === '') return next(e)
    const own = e.props.text
    const text = own ? `${own} \x1b[2m│\x1b[22m ${added}` : added
    return next({ ...e, props: { ...e.props, text } })
  })

  // Drawing reads only the cached band: it never runs git.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const shown = await read($, band)
    if (e.props.hasSurvey || shown === null || (await read($, isBandHidden))) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const current = STEPS.find(step => !shown.done.includes(step))
    const command = current && NEXT[current](shown)
    const label = (step: Step) =>
      step === 'tickets' && shown.ticketCount ? `tickets ${shown.ticketCount}`
      : step === 'PR' && shown.pr ? `PR #${shown.pr.number} ${shown.pr.state.toLowerCase()}`
      : step
    return (
      <Box gap="sm">
        <Text weight="bold">{shown.slug}</Text>
        {shown.ticket ? <Text>#{shown.ticket}</Text> : null}
        {STEPS.map(step =>
          shown.isGhUnavailable && (step === 'tickets' || step === 'PR') ? (
            <Text dimColor>? {step}</Text>
          ) : shown.done.includes(step) ? (
            <Text color="success">✓ {label(step)}</Text>
          ) : step === current ? (
            <Text weight="bold">▸ {label(step)}</Text>
          ) : (
            <Text dimColor>○ {label(step)}</Text>
          ),
        )}
        {shown.isGhUnavailable ? <Text dimColor>gh unavailable</Text> : null}
        {command ? <Text dimColor>next: {command}</Text> : null}
        <Button key="hide" label="Hide" onPress={() => update($, isBandHidden, () => true)} />
      </Box>
    )
  })
}

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Band, Modes, Pr, Run, Step, Tracker } from '../types'
import { asSlug, findSlug, git, printable, readFile, readRepo, slugKey } from './repo'
import type { Repo } from './repo'
import { registerRun, reloadRun, runSegment, startRun } from './run'
import { isReviewReport, prToasts, raise, registerToasts, reviewToasts, toPr } from './toasts'

const modes = atom({ plugin: 'flow', key: 'modes' } as const, { concise: false, ponytail: null } as Modes)
const band = atom({ plugin: 'flow', key: 'band' } as const, null as Band)
const isBandHidden = atom({ plugin: 'flow', key: 'isBandHidden' } as const, false)
// The PR poll's latest result is `tracker.pr`; the toasts and the status line read it here.
const tracker = atom({ plugin: 'flow', key: 'tracker' } as const, null as Tracker)
// Set by a flow skill, so the next turn's end asks gh again.
const isTrackerStale = atom({ plugin: 'flow', key: 'isTrackerStale' } as const, false)
// run.tsx keeps it; read here for the status line.
const run = atom({ plugin: 'flow', key: 'run' } as const, null as Run)
// The branch a review skill started on, recorded once its sub-agent reports.
const reviewing = atom({ plugin: 'flow', key: 'reviewing' } as const, null as string | null)

const POLL_MS = 5 * 60_000
let poll: Timer | null = null
// Tickets whose spec line gh was asked for without an answer; asked again only after a flow skill.
const askedTickets = new Set<number>()

const MODE_PROMPT = /^\s*(\/concise|\/ponytail|stop ponytail)\b/i

const STEPS: Step[] = ['spec', 'reviewed', 'committed', 'tickets', 'implement', 'review', 'PR']
// The steps whose state comes from the tracker: unknown without gh.
const TRACKER_STEPS = new Set<Step>(['tickets', 'implement', 'PR'])

// The command for the first step not done.
const NEXT: Record<Step, (b: NonNullable<Band>) => string> = {
  spec: () => '/to-spec',
  reviewed: () => 'review-spec',
  committed: () => 'commit the spec',
  tickets: b => `/to-tickets ${b.slug} or /implement ${b.slug}`,
  implement: b => `/${b.ticketCount ? 'implement-all' : 'implement'} ${b.slug}`,
  review: b => (b.ticket || !b.ticketCount ? 'simple-review' : 'comprehensive-review'),
  PR: () => 'open the PR',
}

// Bash commands that can move a step, so the band follows a long turn like `/implement`'s. The second kind asks gh again.
const MOVES_GIT = /\bgit\b[^\n;|&]*\s(switch|checkout|commit|merge|pull|rebase)\b/
const MOVES_PR = /\bgh\s+pr\s+(create|merge|close|reopen)\b/

const REVIEW_SKILLS = new Set(['simple-review', 'comprehensive-review'])

// The skills of docs/flows.md that take a spec slug or work on one.
const FLOW_SKILLS = new Set([
  'to-spec', 'review-spec', 'to-tickets', 'ticket-to-spec', 'implement', 'implement-all',
  'simple-review', 'comprehensive-review',
])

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

const ticketSlugKey = (common: string, ticket: number) => `slug:${common}#${ticket}`
const ticketTitleKey = (common: string, ticket: number) => `title:${common}#${ticket}`
const reviewedKey = (common: string) => `reviewed:${common}`

// gh's answer, or null when gh is missing, logged out or offline.
async function gh($: EngineInterface, args: string[]) {
  try {
    return await $.process.run(['gh', ...args])
  } catch {
    return null
  }
}

// A ticket's title, and the slug its spec line names (`Spec: docs/specs/<slug>/spec.md`), asked of gh once per ticket and kept.
async function readTicket($: EngineInterface, repo: Repo, ticket: number, isDue: boolean) {
  const keys = { slug: ticketSlugKey(repo.common, ticket), title: ticketTitleKey(repo.common, ticket) }
  const kept = {
    slug: (await $.store.get(keys.slug)) as string | undefined,
    title: (await $.store.get(keys.title)) as string | undefined,
  }
  if ((kept.slug && kept.title) || (askedTickets.has(ticket) && !isDue)) return kept
  askedTickets.add(ticket)
  const ran = await gh($, ['issue', 'view', String(ticket), '--json', 'body,title'])
  let issue: { body?: string | null; title?: string } = {}
  try {
    if (ran?.exitCode === 0) issue = JSON.parse(ran.stdout)
  } catch {}
  const slug = asSlug(issue.body?.match(/^Spec:[ \t]*\S*?([^/\s]+)\/spec\.md[ \t]*$/m)?.[1])
  if (slug) await $.store.set(keys.slug, slug)
  const title = issue.title && printable(issue.title)
  if (title) await $.store.set(keys.title, title)
  return { slug: slug ?? kept.slug, title: title || kept.title }
}

// The ticket numbers `tickets.md` lists, as `- #<n>: <title>`.
const listTickets = (text: string | null) => [...(text ?? '').matchAll(/^[-*][ \t]+#(\d+)\b/gm)].map(m => Number(m[1]))

// The spec whose `tickets.md` lists the ticket; '' when only another branch's history lists it; undefined when none does,
// so a branch like `2024-cleanup` is no ticket branch.
async function listedIn($: EngineInterface, repo: Repo, ticket: number): Promise<string | undefined> {
  let dirs
  try {
    dirs = (await $.fs.list(repo.specs)).filter(f => f.kind === 'dir')
  } catch {
    return undefined
  }
  for (const dir of dirs) {
    if (listTickets(await readFile($, `${repo.specs}/${dir.name}/tickets.md`)).includes(ticket)) return dir.name
  }
  // `/implement` may commit `tickets.md` only on an earlier ticket's branch, so also ask any branch's history.
  const pattern = `^[-*][[:space:]]+#${ticket}([^0-9]|$)`
  return (await git($, ['log', '--all', '-1', '--format=%H', '-E', `-G${pattern}`, '--', `${repo.specs}/*/tickets.md`])) ? '' : undefined
}

// `/implement-all` merges ticket PRs into `feature/<slug>`, which closes no issue: its run file says which merged.
async function mergedInRun($: EngineInterface, repo: Repo, slug: string): Promise<number[]> {
  try {
    const file = JSON.parse((await readFile($, `${repo.common}/implement-all/${slug}.json`)) ?? 'null')
    if (file?.version !== 1 || !Array.isArray(file.tickets)) return []
    return file.tickets.filter((t: { state?: unknown }) => t?.state === 'merged').map((t: { key?: unknown }) => Number(String(t.key).replace(/^#/, '')))
  } catch {
    return []
  }
}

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
    const ran = await gh($, ['pr', 'view', branch, '--json', 'number,state,url,author,headRefOid,statusCheckRollup,reviews,comments'])
    if (ran?.exitCode === 0) {
      try {
        pr = toPr(JSON.parse(ran.stdout))
      } catch {
        return unavailable
      }
    } else if (!/no pull requests? found/i.test(ran?.stderr ?? '')) return unavailable
  }
  const closed = tickets.filter((_, i) => states[i]!.exitCode === 0 && states[i]!.stdout.trim() === 'CLOSED')
  return { key, isGhUnavailable: false, closed, pr }
}

// `isPoll`: the PR poll asked, so what it finds did not happen in the user's own turn.
async function readBand($: EngineInterface, isTrackerDue: boolean, isPoll: boolean): Promise<Band> {
  const repo = await readRepo($)
  if (repo === null) return null
  const branch = (await git($, ['branch', '--show-current'])) ?? ''
  const number = Number(branch.match(/^(\d+)-/)?.[1]) || undefined
  const listed = number ? await listedIn($, repo, number) : undefined
  const ticket = listed !== undefined ? number : undefined
  const issue = ticket ? await readTicket($, repo, ticket, isTrackerDue) : undefined
  const slug =
    asSlug(branch.match(/^feature\/(.+)$/)?.[1]) ??
    issue?.slug ??
    (listed || undefined) ??
    ((await $.store.get(slugKey(repo.common, branch))) as string | undefined)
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
  const before = await read($, tracker)
  await update($, tracker, old => (JSON.stringify(old) === JSON.stringify(known) ? old : known))
  await raise($, prToasts(before?.pr ?? null, known?.pr ?? null), !isPoll)
  const merged = await mergedInRun($, repo, slug)
  const closed = tickets.filter(n => known?.closed.includes(n) || merged.includes(n))
  // implement is done once every ticket is closed or merged; until then it is current, as the first step not done.
  if (tickets.length > 0 && closed.length === tickets.length) done.push('implement')
  const isReviewed = ((await $.store.get(reviewedKey(repo.common))) as string[] | undefined)?.includes(branch)
  if (isReviewed) done.push('review')
  const hasPr = known?.pr?.state === 'OPEN' || known?.pr?.state === 'MERGED'
  if (hasPr) done.push('PR')
  // A small spec, built whole by `/implement <slug>`, has no tickets: its review or PR shows it was built.
  // Before that, `feature/<slug>` with the spec already on the default branch shows the building started.
  if (tickets.length === 0 && spec !== null) {
    if (isReviewed || hasPr) done.push('tickets', 'implement')
    else if (branch === `feature/${slug}` && (await git($, ['log', '-1', '--format=%H', 'origin/HEAD', '--', specFile]))) done.push('tickets')
  }
  return {
    slug,
    done,
    ticket,
    title: issue?.title,
    ticketCount: tickets.length > 0 ? `${closed.length}/${tickets.length}` : undefined,
    pr: known?.pr ?? null,
    isGhUnavailable: known?.isGhUnavailable ?? false,
  }
}

async function rememberSlug($: EngineInterface, text: string) {
  const repo = await readRepo($)
  const slug = repo && (await findSlug($, repo, text))
  if (repo && slug) await $.store.set(slugKey(repo.common, (await git($, ['branch', '--show-current'])) ?? ''), slug)
}

async function refresh($: EngineInterface, isTrackerDue = false, isPoll = false) {
  const next = await readModes($)
  await update($, modes, old =>
    old.concise === next.concise && old.ponytail === next.ponytail ? old : next,
  )
  const nextBand = await readBand($, isTrackerDue, isPoll)
  await update($, band, old => (JSON.stringify(old) === JSON.stringify(nextBand) ? old : nextBand))
  // Polls only while the branch has an open PR and gh answers; a flow skill starts it again.
  const isPolling = nextBand?.pr?.state === 'OPEN' && !nextBand.isGhUnavailable
  if (isPolling && poll === null) poll = $.clock.every(POLL_MS, () => void refresh($, true, true))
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

const stepLabel = (b: NonNullable<Band>, step: Step) =>
  step === 'tickets' && b.ticketCount ? `tickets ${b.ticketCount}`
  : step === 'PR' && b.pr ? `PR #${b.pr.number} ${b.pr.state.toLowerCase()}`
  : step

// `slug · #n title`, and the current step while the band is hidden; empty without a band.
async function workText($: EngineInterface): Promise<string> {
  const shown = await read($, band)
  if (shown === null) return ''
  const parts = [shown.slug]
  if (shown.ticket) parts.push(shown.title ? `#${shown.ticket} ${shown.title}` : `#${shown.ticket}`)
  const current = STEPS.find(step => !shown.done.includes(step))
  if (current && (await read($, isBandHidden))) {
    parts.push(`${shown.isGhUnavailable && TRACKER_STEPS.has(current) ? '?' : '▸'} ${stepLabel(shown, current)}`)
  }
  return parts.join(' · ')
}

function modesText(m: Modes): string {
  const parts: string[] = []
  if (m.concise) parts.push('concise')
  if (m.ponytail !== null) parts.push(m.ponytail === 'full' ? 'ponytail' : `ponytail ${m.ponytail}`)
  return parts.join(' · ')
}

export const register: Register = on => {
  registerRun(on)
  registerToasts(on)

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await refresh($)
    await startRun($)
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
    // An organization's policy can withhold `skill.prompt` from mods: then simple-review's closing line tells.
    const branch = (await read($, reviewing)) ??
      (isReviewReport(e.text) ? await git($, ['branch', '--show-current']) : null)
    if (branch) {
      await update($, reviewing, () => null)
      if (e.status === 'completed') {
        await recordReview($, branch)
        // A report to the main conversation is in front of the user.
        await raise($, reviewToasts(e.text, branch, e.agentId), e.parentAgentId === undefined)
        await refresh($)
      }
    }
    return result
  })

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const result = await next(e)
    const isPrMove = MOVES_PR.test(e.command)
    if (isPrMove || MOVES_GIT.test(e.command)) await refresh($, isPrMove)
    return result
  })

  // Catches what changed outside a typed prompt: a mode set by a skill, a commit. gh only after a flow skill.
  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    const isTrackerDue = await read($, isTrackerStale)
    if (isTrackerDue) await update($, isTrackerStale, () => false)
    await refresh($, isTrackerDue)
    if (e.agentId === undefined) await reloadRun($)
    return result
  })

  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const segments = [await workText($), runSegment(await read($, run)), modesText(await read($, modes))].filter(Boolean)
    if (segments.length === 0) return next(e)
    const own = e.props.text
    const text = [own, ...segments].filter(Boolean).join(' \x1b[2m│\x1b[22m ')
    return next({ ...e, props: { ...e.props, text } })
  })

  // Drawing reads only the cached band: it never runs git.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const shown = await read($, band)
    if (e.props.hasSurvey || shown === null || (await read($, isBandHidden))) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const current = STEPS.find(step => !shown.done.includes(step))
    const command = current && NEXT[current](shown)
    const label = (step: Step) => stepLabel(shown, step)
    return (
      <Box gap="sm">
        <Text weight="bold">{shown.slug}</Text>
        {shown.ticket ? <Text>#{shown.ticket}</Text> : null}
        {STEPS.map(step =>
          shown.isGhUnavailable && TRACKER_STEPS.has(step) ? (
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

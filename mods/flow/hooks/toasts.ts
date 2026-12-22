import type { EngineInterface, On } from 'claude-code'

import type { Pr, RunFile } from '../types'
import { printable, readRepo } from './repo'

// needs: `?`, stays, with a sound. failed: `✗`, the same. done: `✓`, fades, silent.
export type Toast = { key: string; kind: 'needs' | 'failed' | 'done'; text: string }

const SOUND = 'sounds/needs-you.wav'
// The toast API has no sticky option and allows at most 60 s; the pointer over a toast holds it, a click takes it off.
const STAYS_MS = 60_000
const MARK = { needs: '?', failed: '✗', done: '✓' } as const

// simple-review's closing line, as its SKILL.md writes it: `<N> findings, worst: <the worst one>`, or `0 findings`.
const CLOSING = /^(\d+) findings?(, worst: .+)?$/

async function isBusy($: EngineInterface) {
  try {
    return (await $.session.info()).state?.status === 'busy'
  } catch {
    return false
  }
}

// Shows each toast whose key was never shown, in any session. A done toast of the user's own turn is skipped while busy.
// shortcut: shown keys are never pruned from the store; prune by age if it grows large.
export async function raise($: EngineInterface, toasts: Toast[], isOwnTurn = false) {
  for (const t of toasts) {
    const key = `toast:${t.key}`
    if (await $.store.get(key)) continue
    await $.store.set(key, true)
    if (t.kind === 'done') {
      if (!(isOwnTurn && (await isBusy($)))) $.ui.toast(`${MARK.done} ${t.text}`)
      continue
    }
    $.ui.toast(`${MARK[t.kind]} ${t.text}`, { timeoutMs: STAYS_MS })
    void $.audio.play({ asset: SOUND }).catch(() => {})
  }
}

const hash = (text: string) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)

// Every toast the run file's current state stands for.
function runEvents(f: RunFile): Toast[] {
  const at = `run:${f.slug}:${f.started}`
  const merged = f.tickets.filter(t => t.state === 'merged')
  const out: Toast[] = []
  for (const t of f.tickets) {
    if (t.state === 'question') {
      out.push({ key: `${at}:${t.key}:question:${hash(t.question ?? '')}`, kind: 'needs', text: `/implement-all ${f.slug} ${t.key} asks: ${t.question ?? 'a question'}` })
    }
    if (t.state === 'merged') {
      out.push({ key: `${at}:${t.key}:merged`, kind: 'done', text: `${t.key} ${t.title} merged into ${f.branch} (${merged.indexOf(t) + 1}/${f.tickets.length})` })
    }
  }
  const stuck = f.tickets.find(t => t.state === 'paused' || t.state === 'failed')
  if (f.state === 'paused' && stuck) {
    const why = stuck.state === 'failed' ? 'could not merge' : 'CI failed twice'
    out.push({ key: `${at}:paused:${stuck.key}`, kind: 'failed', text: `/implement-all ${f.slug} paused at ${stuck.key}: ${why}` })
  }
  if (f.state === 'done') {
    out.push({ key: `${at}:done`, kind: 'done', text: `/implement-all ${f.slug} done${f.finalPr !== null ? `, final PR #${f.finalPr}` : ''}` })
  }
  return out
}

// The toasts for what changed between two reads of the run file.
export function runToasts(old: RunFile, next: RunFile): Toast[] {
  const seen = new Set(runEvents(old).map(t => t.key))
  return runEvents(next).filter(t => !seen.has(t.key))
}

const lastLine = (report: string) => report.trim().split('\n').pop()?.trim() ?? ''

export const isReviewReport = (report: string) => CLOSING.test(lastLine(report))

// The done toast for a review sub-agent's report, when it ends with simple-review's closing line.
export function reviewToasts(report: string, branch: string, agentId: string): Toast[] {
  const line = lastLine(report)
  return isReviewReport(report) ? [{ key: `review:${branch}:${agentId}`, kind: 'done', text: `simple-review of ${branch}: ${line}` }] : []
}

const FAILED = new Set(['FAILURE', 'ERROR', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE'])
type GhPr = {
  number: number
  state: Pr['state']
  url: string
  author?: { login?: string }
  headRefOid?: string
  statusCheckRollup?: { name?: string; context?: string; conclusion?: string; state?: string }[]
  reviews?: { id: string; state?: string; author?: { login?: string } }[]
  comments?: { id: string; author?: { login?: string } }[]
}

// `gh pr view --json` as a Pr: the failing checks, and the review comments (an approval is none) of others than the PR's author.
export function toPr(json: GhPr): Pr {
  const notes = [...(json.reviews ?? []).filter(r => r.state !== 'APPROVED'), ...(json.comments ?? [])]
    .filter(n => !json.author?.login || n.author?.login !== json.author.login)
  return {
    number: json.number,
    state: json.state,
    url: json.url,
    head: json.headRefOid ?? '',
    failing: (json.statusCheckRollup ?? [])
      .filter(c => FAILED.has(c.conclusion ?? '') || FAILED.has(c.state ?? ''))
      .map(c => printable(c.name ?? c.context ?? 'a check')),
    comments: notes.map(n => ({ id: n.id, author: n.author?.login ?? 'someone' })),
  }
}

// A failing check from the PR's state; a new comment, a merge or a close only from a change since the last poll.
export function prToasts(old: Pr | null, next: Pr | null): Toast[] {
  if (!next) return []
  const pr = `PR #${next.number}`
  const out: Toast[] = next.failing.length > 0
    ? [{ key: `pr:${next.number}:ci-failed:${next.head}`, kind: 'failed', text: `${pr}: ${next.failing.join(', ')} failed` }]
    : []
  if (old?.number !== next.number) return out
  const known = new Set((old.comments ?? []).map(c => c.id))
  for (const c of next.comments) {
    if (!known.has(c.id)) out.push({ key: `pr:${next.number}:comment:${c.id}`, kind: 'needs', text: `${pr}: new review comment by ${c.author}` })
  }
  if (old.state === 'OPEN' && next.state !== 'OPEN') {
    out.push({ key: `pr:${next.number}:${next.state.toLowerCase()}`, kind: 'done', text: `${pr} ${next.state.toLowerCase()}` })
  }
  return out
}

// research's file: `<specs>/<slug>/research.md` or `docs/research/<topic>.md`.
const isResearchFile = (specs: string, path: string) =>
  (path.startsWith(`${specs}/`) && /^[^/]+\/research\.md$/.test(path.slice(specs.length + 1))) ||
  /\/docs\/research\/[^/]+\.md$/.test(path)

export function registerToasts(on: On) {
  // A sub-agent (research runs in one) saved its research file.
  on('tool.call', { tool: 'Write' }, async ($, e, next) => {
    const result = await next(e)
    if (e.agentId !== undefined && e.tool === 'Write') {
      const repo = await readRepo($)
      if (repo && isResearchFile(repo.specs, e.file_path)) {
        await raise($, [{ key: `research:${e.file_path}:${e.agentId}`, kind: 'done', text: `research saved ${e.file_path.split('/').slice(-3).join('/')}` }])
      }
    }
    return result
  })
}

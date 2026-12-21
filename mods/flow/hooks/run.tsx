import { atom, read, update } from 'claude-code'
import type { EngineInterface, On, Timer, ToolCallInput } from 'claude-code'

import type { Axis, Run, RunFile, RunTicket } from '../types'
import { findSlug, git, readRepo, slugKey } from './repo'
import { raise, runToasts } from './toasts'

const PANE = 'implement-all'
const TITLE = '/implement-all'

// The run file the pane follows, read only when it changed.
export const run = atom({ plugin: 'flow', key: 'run' } as const, null as Run)
// Ticket key -> the latest tool call of its sub-agent, flushed at most once per second.
const activity = atom({ plugin: 'flow', key: 'activity' } as const, {} as Record<string, string>)
// Sub-agent id -> the ticket key its brief named; kept in state so a reload keeps it.
const agents = atom({ plugin: 'flow', key: 'agents' } as const, {} as Record<string, string>)
const expanded = atom({ plugin: 'flow', key: 'expanded' } as const, [] as string[])
// Moves each minute while a run is going, so the elapsed time redraws.
const minute = atom({ plugin: 'flow', key: 'minute' } as const, 0)

const runKey = (common: string) => `run:${common}`
// Whether the run pane should be open, kept across sessions so a restart brings it back.
const paneKey = (common: string) => `runPane:${common}`

const AXES: [Axis, string][] = [['standards', 'Standards'], ['spec', 'Spec'], ['correctness', 'Correctness']]
const STATE_LABEL: Record<string, string> = { ci: 'CI', 'fixing-ci': 'fixing CI' }

let pending: Record<string, string> = {}
let lastFlush = -Infinity
let isFlushQueued = false
let tick: Timer | null = null

function parse(text: string): RunFile | 'unreadable' {
  try {
    const file = JSON.parse(text) as RunFile
    // Enough of the shape that drawing cannot throw; check-run-file.sh holds writers to the rest.
    const isTicket = (t: RunTicket) => Array.isArray(t?.findings) && Array.isArray(t.blockedBy)
    const isOk = file?.version === 1 && Array.isArray(file.tickets) && file.tickets.every(isTicket) &&
      typeof file.review === 'object' && file.review !== null && !Number.isNaN(Date.parse(file.started))
    return isOk ? file : 'unreadable'
  } catch {
    return 'unreadable'
  }
}

// Reads the run file when its mtime moved since the last read.
async function loadRun($: EngineInterface, slug: string, path: string) {
  let stamp = ''
  try {
    const stat = await $.fs.stat(path)
    if (stat.kind === 'file') stamp = String(stat.mtimeMs)
  } catch {}
  const old = await read($, run)
  // A reload keeps the atom but not `tick`, so an unchanged file still starts the clock.
  if (old?.path === path && old.stamp === stamp) return syncTick($, old.file)
  let file: NonNullable<Run>['file'] = 'missing'
  if (stamp) {
    try {
      file = parse(await $.fs.read(path))
    } catch {}
  }
  const good = old?.path === path ? (typeof old.file === 'object' ? old.file : old.good) : undefined
  await update($, run, () => ({ slug, path, stamp, file, good: typeof file === 'object' ? undefined : good }))
  // Toasts come from what changed since the last good read; an unreadable file raises none.
  if (good && typeof file === 'object') await raise($, runToasts(good, file))
  syncTick($, file)
}

// Ticks each minute while the run is going, so the elapsed time redraws.
function syncTick($: EngineInterface, file: NonNullable<Run>['file']) {
  const isGoing = typeof file === 'object' && file.state !== 'done'
  if (isGoing && tick === null) tick = $.clock.every(60_000, () => void update($, minute, m => m + 1))
  if (!isGoing && tick !== null) {
    tick.cancel()
    tick = null
  }
}

// The run of `slug`, or of the slug kept from the last /implement-all, or of the current spec.
async function openRun($: EngineInterface, slug?: string) {
  const repo = await readRepo($)
  if (repo === null) return null
  const chosen =
    slug ??
    ((await $.store.get(runKey(repo.common))) as string | undefined) ??
    ((await $.store.get(slugKey(repo.common, (await git($, ['branch', '--show-current'])) ?? ''))) as string | undefined)
  if (!chosen) return repo
  await loadRun($, chosen, `${repo.common}/implement-all/${chosen}.json`)
  return repo
}

export async function reloadRun($: EngineInterface) {
  const shown = await read($, run)
  if (shown) await loadRun($, shown.slug, shown.path)
}

async function flush($: EngineInterface) {
  isFlushQueued = false
  lastFlush = await $.clock.now()
  const next = pending
  pending = {}
  await update($, activity, old => ({ ...old, ...next }))
}

async function noteActivity($: EngineInterface, key: string, line: string) {
  pending[key] = line
  if (isFlushQueued) return
  const wait = lastFlush + 1000 - (await $.clock.now())
  if (wait <= 0) return flush($)
  isFlushQueued = true
  $.clock.after(wait, () => void flush($))
}

// One line for a tool call: the tool and its main argument.
export function describe(e: ToolCallInput): string {
  const args = e as unknown as Record<string, unknown>
  const key = ['command', 'file_path', 'pattern', 'skill', 'url', 'description'].find(k => typeof args[k] === 'string')
  let arg = key ? (args[key] as string).split('\n')[0]!.trim() : ''
  if (key === 'file_path') arg = arg.split('/').pop() ?? arg
  return `${e.tool} ${arg}`.trim().slice(0, 80)
}

// `implement-all n/m`, with `?` while a question waits; empty when no run is going.
export function runSegment(shown: Run): string {
  if (!shown || typeof shown.file !== 'object' || shown.file.state === 'done') return ''
  const { tickets } = shown.file
  const merged = tickets.filter(t => t.state === 'merged').length
  return `implement-all ${merged}/${tickets.length}${tickets.some(t => t.state === 'question') ? ' ?' : ''}`
}

function elapsed(ms: number) {
  const minutes = Math.max(0, Math.floor(ms / 60_000))
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
}

async function openPane($: EngineInterface) {
  await $.ui.open({ id: PANE, title: TITLE }).catch(() => {})
}

// At session start: read the run, and bring its pane back after a restart during a run.
export async function startRun($: EngineInterface) {
  await $.command.register({ name: 'flow', description: 'flow panel: open the /implement-all pane' })
  const repo = await openRun($)
  const shown = await read($, run)
  if (repo && (await $.store.get(paneKey(repo.common))) && typeof shown?.file === 'object' && shown.file.state !== 'done') {
    void openPane($)
  }
}

// Called by register's own session.start and turn.complete hooks, since an event takes one unmatched hook per module.
export function registerRun(on: On) {
  on('command.run', { command: 'flow' }, async ($, e) => {
    if (e.args.trim() !== 'panel') return { text: 'Usage: /flow panel' }
    const repo = await openRun($)
    if (repo === null) return { text: 'Not in a repo whose CLAUDE.local.md has a Specs: line.' }
    await $.store.set(paneKey(repo.common), true)
    await openPane($)
    return { text: 'Run pane opened.' }
  })

  on('ui.close', async ($, e, next) => {
    if (e.id === PANE && e.origin.kind === 'person') {
      const repo = await readRepo($)
      if (repo) await $.store.set(paneKey(repo.common), false)
    }
    return next(e)
  })

  on('skill.prompt', { skill: 'implement-all' }, async ($, e, next) => {
    const result = await next(e)
    const repo = await readRepo($)
    if (repo === null) return result
    const slug = await findSlug($, repo, e.text)
    if (slug) await $.store.set(runKey(repo.common), slug)
    await openRun($, slug)
    await $.store.set(paneKey(repo.common), true)
    void openPane($)
    return result
  })

  // A /clear fires no session.start: read the run again and keep the pane.
  on('session.end', async ($, e, next) => {
    const result = await next(e)
    if (e.reason === 'clear') {
      const repo = await openRun($)
      if (repo && (await $.store.get(paneKey(repo.common)))) void openPane($)
    }
    return result
  })

  // A ticket's sub-agent, and any agent it starts, belong to the ticket its brief names.
  on('agent.spawn', async ($, e, next) => {
    const result = await next(e)
    const known = await read($, agents)
    const key = e.prompt.match(/Implement ticket `([^`]+)`/)?.[1] ?? (e.parentAgentId && known[e.parentAgentId])
    if (key && result.agentId) await update($, agents, old => ({ ...old, [result.agentId!]: key }))
    return result
  })

  // A sub-agent's call is its ticket's activity; the main loop's may have written the run file.
  on('tool.call', async ($, e, next) => {
    if (e.agentId !== undefined) {
      const key = (await read($, agents))[e.agentId]
      if (key) await noteActivity($, key, describe(e))
    }
    const result = await next(e)
    if (e.agentId === undefined) await reloadRun($)
    return result
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const shown = await read($, run)
    if (!shown) return <Text dimColor>No /implement-all run in this repo yet.</Text>
    if (shown.file === 'missing') return <Text dimColor>No run file for {shown.slug} yet.</Text>
    if (shown.file === 'unreadable') return <Text color="error">run file unreadable</Text>
    const file = shown.file
    const doing = await read($, activity)
    const open = await read($, expanded)
    await read($, minute)
    // A file written before `finished` existed, or a bad time, shows no total.
    const took = Date.parse(file.finished ?? '') - Date.parse(file.started)
    const total = Number.isNaN(took) ? '' : elapsed(took)
    const now = await $.clock.now()
    const isMerged = (key: string) => file.tickets.some(t => t.key === key && t.state === 'merged')
    const toggle = (key: string) =>
      update($, expanded, list => (list.includes(key) ? list.filter(k => k !== key) : [...list, key]))

    const details = (t: RunTicket) => (
      <Box flexDirection="column">
        {t.changed && <Text>changed: {t.changed}</Text>}
        {t.open && <Text>open: {t.open}</Text>}
        {AXES.map(([axis, name]) => {
          const found = t.findings.filter(f => f.axis === axis)
          return found.length === 0 ? null : (
            <Box flexDirection="column">
              <Text weight="bold">{name}</Text>
              {found.map(f => <Text>- {f.text}</Text>)}
            </Box>
          )
        })}
        {!t.changed && !t.open && t.findings.length === 0 && <Text dimColor>Nothing yet.</Text>}
      </Box>
    )

    const row = (t: RunTicket) => {
      const waitsOn = t.blockedBy.filter(key => !isMerged(key))
      const isOpen = open.includes(t.key)
      return (
        <Box flexDirection="column">
          <Box gap="sm">
            <Button key={t.key} plain label={`${isOpen ? '▾' : '▸'} ${t.key} ${t.title}`} onPress={() => toggle(t.key)} />
            <Text color={t.state === 'failed' ? 'error' : t.state === 'merged' ? 'success' : undefined}>
              {STATE_LABEL[t.state] ?? t.state}
            </Text>
            {t.pr !== null && <Text>PR #{t.pr}</Text>}
            {t.ci !== null && <Text>CI {t.ci}</Text>}
            {t.pr !== null && <Text>{t.findings.length} findings</Text>}
          </Box>
          {t.state === 'waiting' && (
            <Text dimColor>waits on {waitsOn.length > 0 ? waitsOn.join(', ') : 'the tickets before it'}</Text>
          )}
          {(t.state === 'building' || t.state === 'fixing-ci') && doing[t.key] && <Text dimColor>{doing[t.key]}</Text>}
          {isOpen && details(t)}
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap="sm">
        <Box flexDirection="column">{file.tickets.map(row)}</Box>
        <Box gap="sm">
          <Text>{file.branch}</Text>
          {file.state === 'done' ? <Text color="success">done{total ? `, ${total}` : ''}</Text> : (
            <Text dimColor>{file.state === 'paused' ? 'paused, ' : ''}{elapsed(now - Date.parse(file.started))}</Text>
          )}
          <Text>
            comprehensive-review {file.review.state}{file.review.findings !== null ? `, ${file.review.findings} findings` : ''}
          </Text>
          {file.finalPr !== null && <Text>final PR #{file.finalPr}</Text>}
        </Box>
      </Box>
    )
  })
}

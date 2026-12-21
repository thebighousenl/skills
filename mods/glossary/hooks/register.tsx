import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Entry, Warning } from '../types'

const PANE = 'glossary'
const TITLE = 'Glossary'

const entries = atom({ plugin: 'glossary', key: 'entries' } as const, [] as Entry[])
const version = atom({ plugin: 'glossary', key: 'version' } as const, null as string | null)
const recent = atom({ plugin: 'glossary', key: 'recent' } as const, [] as string[])
const lit = atom({ plugin: 'glossary', key: 'lit' } as const, [] as string[])
const isClosed = atom({ plugin: 'glossary', key: 'isClosed' } as const, false)
const warnings = atom({ plugin: 'glossary', key: 'warnings' } as const, [] as Warning[])
const hasWarned = atom({ plugin: 'glossary', key: 'hasWarned' } as const, false)
const noted = atom({ plugin: 'glossary', key: 'noted' } as const, [] as string[])

// GLOSSARY-FORMAT.md: `**Term**: definition`, then an optional `_Avoid_: a, b` line.
export function parseGlossary(text: string): Entry[] {
  const list: Entry[] = []
  for (const line of text.split('\n').map(l => l.trim())) {
    const entry = line.match(/^\*\*(.+?)\*\*:\s*(.*)$/)
    const avoid = line.match(/^_Avoid_:\s*(.*)$/)
    const last = list[list.length - 1]
    if (entry) list.push({ term: entry[1]!.trim(), definition: entry[2]!.trim(), avoid: [] })
    else if (avoid && last) last.avoid = avoid[1]!.split(',').map(w => w.trim()).filter(Boolean)
    else if (line === '' || line.startsWith('#') || !last) continue
    else last.definition = `${last.definition} ${line}`.trim()
  }
  return list
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Whole words, any case, with a simple plural (-s, -es).
const wordRe = (term: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}_])${term.split(/\s+/).map(escape).join('\\s+')}(?:e?s)?(?![\\p{L}\\p{N}_])`, 'giu')

// Returns the terms found, the last used first.
export function matchTerms(text: string, terms: string[]): string[] {
  const found: [string, number][] = []
  for (const term of terms) {
    let at = -1
    for (const m of text.matchAll(wordRe(term))) at = m.index ?? at
    if (at !== -1) found.push([term, at])
  }
  return found.sort((a, b) => b[1] - a[1]).map(([term]) => term)
}

// Each avoid word used, how often, and the term it stands for.
export function matchAvoid(text: string, list: Entry[]): Warning[] {
  return list
    .flatMap(e => e.avoid.map(word => ({ word, term: e.term, count: [...text.matchAll(wordRe(word))].length })))
    .filter(w => w.count > 0)
}

const say = (w: Warning) => `"${w.word}" used ${w.count}× · means ${w.term}`

async function git($: EngineInterface, args: string[]): Promise<string | null> {
  try {
    const ran = await $.process.run(['git', ...args])
    return ran.exitCode === 0 ? ran.stdout.trim() : null
  } catch {
    return null
  }
}

type Where = { path: string } | { why: string }

async function locate($: EngineInterface): Promise<Where> {
  const top = await git($, ['rev-parse', '--show-toplevel'])
  return top === null ? { why: 'Not in a git repo, so there is no glossary to show.' } : { path: `${top}/GLOSSARY.md` }
}

// Rereads GLOSSARY.md when its path or mtime changed. New or changed entries light up, except on the first read.
async function refresh($: EngineInterface): Promise<Where> {
  const where = await locate($)
  let stamp = ''
  if ('path' in where) {
    try {
      const stat = await $.fs.stat(where.path)
      if (stat.kind === 'file') stamp = `${where.path}:${stat.mtimeMs}`
    } catch {}
  }
  const before = await read($, version)
  if (stamp === before) return stamp ? where : noGlossary(where)
  let next: Entry[] = []
  if (stamp && 'path' in where) {
    try {
      next = parseGlossary(await $.fs.read(where.path))
    } catch {}
  }
  const old = await read($, entries)
  const changed =
    before === null
      ? []
      : next.filter(e => JSON.stringify(e) !== JSON.stringify(old.find(o => o.term === e.term))).map(e => e.term)
  await update($, entries, () => next)
  await update($, version, () => stamp)
  const terms = new Set(next.map(e => e.term))
  // A new or changed entry goes on top even if unused, so its light shows: it was just agreed.
  await update($, recent, list => [...changed, ...list.filter(t => terms.has(t) && !changed.includes(t))])
  if (changed.length > 0) await update($, lit, list => [...new Set([...changed, ...list])])
  return stamp ? where : noGlossary(where)
}

const noGlossary = (where: Where): Where =>
  'path' in where ? { why: `No glossary: ${where.path} does not exist.` } : where

async function remember($: EngineInterface, text: string) {
  const found = matchTerms(text, (await read($, entries)).map(e => e.term))
  if (found.length > 0) await update($, recent, list => [...found, ...list.filter(t => !found.includes(t))])
}

async function isOpen($: EngineInterface) {
  return (await $.ui.panes()).some(pane => pane.id === PANE && pane.isPlaced)
}

// Adds to the pane's warnings. The first of a session opens the pane; while it cannot be placed they come as toasts.
async function warn($: EngineInterface, hits: Warning[]) {
  const words = hits.map(h => h.word)
  const before = await read($, warnings)
  const next = hits.map(h => ({ ...h, count: h.count + (before.find(w => w.word === h.word)?.count ?? 0) }))
  await update($, warnings, list => [...next, ...list.filter(w => !words.includes(w.word))])
  const isFirst = !(await read($, hasWarned))
  await update($, hasWarned, () => true)
  if (await read($, isClosed)) return
  let isPlaced = await isOpen($)
  if (!isPlaced && isFirst) isPlaced = (await $.ui.open({ id: PANE, title: TITLE }).catch(() => ({ isPlaced: false }))).isPlaced
  if (!isPlaced) for (const w of next) $.ui.toast(say(w))
}

// Tells Claude once per word per session.
async function note($: EngineInterface, hits: Warning[]) {
  const done = await read($, noted)
  const fresh = hits.filter(h => !done.includes(h.word))
  if (fresh.length === 0) return
  await update($, noted, list => [...list, ...fresh.map(h => h.word)])
  const text = fresh.map(h => `"${h.word}" is an avoid word in GLOSSARY.md: say "${h.term}" instead.`).join('\n')
  await $.session.append({ message: { type: 'user', content: [{ type: 'text', text: `Glossary: ${text}` }] } })
}

// A changed repo file, by git's path, or null: ignored, outside the repo, unchanged.
async function changedFile($: EngineInterface, path: string) {
  // -z: the path as is, never quoted.
  const line = await git($, ['status', '--porcelain', '-z', '--', path])
  return line ? line.split('\0')[0]!.replace(/^\S+\s+/, '') : null
}

export const register: Register = on => {
  // Reads the glossary, but never opens the pane at session start.
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await $.command.register({ name: 'glossary', description: 'Open or close the glossary pane' })
    await refresh($)
    return result
  })

  on('command.run', { command: 'glossary' }, async $ => {
    if (await isOpen($)) {
      await update($, isClosed, () => true)
      await $.ui.close({ id: PANE })
      return { text: 'Glossary pane closed.' }
    }
    const where = await refresh($)
    if ('why' in where) return { text: where.why }
    await update($, isClosed, () => false)
    await $.ui.open({ id: PANE, title: TITLE })
    return { text: 'Glossary pane opened.' }
  })

  on('ui.close', async ($, e, next) => {
    if (e.id === PANE && e.origin.kind === 'person') await update($, isClosed, () => true)
    return next(e)
  })

  on('skill.prompt', { skill: 'domain-modeling' }, async ($, e, next) => {
    const result = await next(e)
    const where = await refresh($)
    if ('path' in where && !(await read($, isClosed))) void $.ui.open({ id: PANE, title: TITLE }).catch(() => {})
    return result
  })

  // The main conversation's typed prompts and the model's text. Tool results and subagents are skipped.
  on('session.append', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId !== undefined) return result
    const isPrompt = e.door === 'prompt' && e.message.role === 'user' && !e.message.isMeta
    const isAnswer = e.door === 'response' && e.message.type === 'assistant'
    if (!isPrompt && !isAnswer) return result
    if (isPrompt) {
      await update($, lit, () => [])
      await refresh($)
    }
    const text = e.message.content.map(block => (block.type === 'text' ? String(block.text) : '')).join('\n')
    await remember($, text)
    const hits = matchAvoid(text, await read($, entries))
    if (hits.length > 0) {
      await warn($, hits)
      if (isAnswer) await note($, hits)
    }
    return result
  })

  // A write to the glossary shows at once; a change from outside (a checkout) at the next turn.
  // An avoid word in the new text of a changed repo file gives a toast, after the write, a sub-agent's too.
  // The glossary itself is skipped: its _Avoid_ lines name them.
  on('tool.call', async ($, e, next) => {
    const result = await next(e)
    if (e.tool !== 'Write' && e.tool !== 'Edit') return result
    const where = e.agentId === undefined ? await refresh($) : await locate($)
    if (!('result' in result) || result.isError || ('path' in where && where.path === e.file_path)) return result
    const added = e.tool === 'Write' ? e.content : e.new_string
    const hits = matchAvoid(added, await read($, entries))
    const file = hits.length > 0 ? await changedFile($, e.file_path) : null
    if (file) for (const w of hits) $.ui.toast(`"${w.word}" in ${file} · means ${w.term}`)
    return result
  })
  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId === undefined) await refresh($)
    return result
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const all = await read($, entries)
    const shining = await read($, lit)
    const shown = (await read($, recent)).flatMap(term => all.filter(entry => entry.term === term))
    const warned = await read($, warnings)
    return (
      <Box flexDirection="column" gap="sm">
        {warned.map(w => <Text color="warning">{say(w)}</Text>)}
        {shown.length === 0 && <Text dimColor>No glossary terms in the conversation yet.</Text>}
        {shown.map(entry =>
          shining.includes(entry.term) ? (
            <Box flexDirection="column">
              <Text weight="bold" color="success">{entry.term}</Text>
              <Text>{entry.definition}</Text>
            </Box>
          ) : (
            <Box flexDirection="column">
              <Text weight="bold">{entry.term}</Text>
              <Text dimColor>{entry.definition}</Text>
            </Box>
          ),
        )}
      </Box>
    )
  })
}

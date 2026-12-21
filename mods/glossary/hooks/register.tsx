import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Entry } from '../types'

const PANE = 'glossary'
const TITLE = 'Glossary'

const entries = atom({ plugin: 'glossary', key: 'entries' } as const, [] as Entry[])
const version = atom({ plugin: 'glossary', key: 'version' } as const, null as string | null)
const recent = atom({ plugin: 'glossary', key: 'recent' } as const, [] as string[])
const lit = atom({ plugin: 'glossary', key: 'lit' } as const, [] as string[])
const isClosed = atom({ plugin: 'glossary', key: 'isClosed' } as const, false)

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

// Whole words, any case, with a simple plural (-s, -es). Returns the terms found, the last used first.
export function matchTerms(text: string, terms: string[]): string[] {
  const found: [string, number][] = []
  for (const term of terms) {
    const words = term.split(/\s+/).map(escape).join('\\s+')
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])${words}(?:e?s)?(?![\\p{L}\\p{N}_])`, 'giu')
    let at = -1
    for (const m of text.matchAll(re)) at = m.index ?? at
    if (at !== -1) found.push([term, at])
  }
  return found.sort((a, b) => b[1] - a[1]).map(([term]) => term)
}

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
    return result
  })

  // A write to the glossary shows at once; a change from outside (a checkout) at the next turn.
  on('tool.call', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId === undefined && (e.tool === 'Write' || e.tool === 'Edit')) await refresh($)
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
    return (
      <Box flexDirection="column" gap="sm">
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

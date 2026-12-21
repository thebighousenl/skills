import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Band, Modes, Step } from '../types'

const modes = atom({ plugin: 'flow', key: 'modes' } as const, { concise: false, ponytail: null } as Modes)
const band = atom({ plugin: 'flow', key: 'band' } as const, null as Band)
const isBandHidden = atom({ plugin: 'flow', key: 'isBandHidden' } as const, false)

const MODE_PROMPT = /^\s*(\/concise|\/ponytail|stop ponytail)\b/i

const STEPS: Step[] = ['spec', 'reviewed', 'committed', 'tickets', 'implement', 'review', 'PR']

// The command for the first step not done. `review` and `PR` come with the tracker steps (#34).
const NEXT: Partial<Record<Step, (slug: string) => string>> = {
  spec: () => '/to-spec',
  reviewed: () => 'review-spec',
  committed: () => 'commit the spec',
  tickets: slug => `/to-tickets ${slug}`,
  implement: slug => `/implement-all ${slug}`,
}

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

const slugKey = (common: string) => `slug:${common}`

async function readBand($: EngineInterface): Promise<Band> {
  const repo = await readRepo($)
  if (repo === null) return null
  const branch = (await git($, ['branch', '--show-current'])) ?? ''
  // shortcut: a ticket branch `<n>-<slug>` falls back to the last slug until the tracker comes (#34).
  const slug = branch.match(/^feature\/(.+)$/)?.[1] ?? ((await $.store.get(slugKey(repo.common))) as string | undefined)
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
  return { slug, done }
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

async function refresh($: EngineInterface) {
  const next = await readModes($)
  await update($, modes, old =>
    old.concise === next.concise && old.ponytail === next.ponytail ? old : next,
  )
  const nextBand = await readBand($)
  await update($, band, old => (JSON.stringify(old) === JSON.stringify(nextBand) ? old : nextBand))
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
      await refresh($)
    }
    return result
  })

  // Catches what changed outside a typed prompt: a mode set by a skill, a commit.
  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    await refresh($)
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
    const command = current && NEXT[current]?.(shown.slug)
    return (
      <Box gap="sm">
        <Text weight="bold">{shown.slug}</Text>
        {STEPS.map(step =>
          shown.done.includes(step) ? (
            <Text color="success">✓ {step}</Text>
          ) : step === current ? (
            <Text weight="bold">▸ {step}</Text>
          ) : (
            <Text dimColor>○ {step}</Text>
          ),
        )}
        {command ? <Text dimColor>next: {command}</Text> : null}
        <Button key="hide" label="Hide" onPress={() => update($, isBandHidden, () => true)} />
      </Box>
    )
  })
}

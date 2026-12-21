import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Modes } from '../types'

const modes = atom({ plugin: 'flow', key: 'modes' } as const, { concise: false, ponytail: null } as Modes)

const MODE_PROMPT = /^\s*(\/concise|\/ponytail|stop ponytail)\b/i

async function readFile($: EngineInterface, path: string): Promise<string | null> {
  try {
    return await $.fs.read(path)
  } catch {
    return null
  }
}

// Same paths as the concise skill's hook and ponytail's statusline script.
async function readModes($: EngineInterface): Promise<Modes> {
  const home = await $.env.get('HOME')
  const concisePath = (await $.env.get('CONCISE_STATE')) ?? `${home}/.claude/concise-mode`
  const ponytailPath = `${(await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${home}/.claude`}/.ponytail-active`
  const concise = (await readFile($, concisePath))?.trim() === 'on'
  const flag = await readFile($, ponytailPath)
  const ponytail = flag === null ? null : (flag.split('\n')[0] ?? '').trim() || 'full'
  return { concise, ponytail }
}

async function refresh($: EngineInterface) {
  const next = await readModes($)
  await update($, modes, old =>
    old.concise === next.concise && old.ponytail === next.ponytail ? old : next,
  )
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

  // Catches mode changes made outside a typed prompt, such as by a skill.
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
}

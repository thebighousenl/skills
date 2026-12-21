import type { EngineInterface } from 'claude-code'

export async function readFile($: EngineInterface, path: string): Promise<string | null> {
  try {
    return await $.fs.read(path)
  } catch {
    return null
  }
}

export async function git($: EngineInterface, args: string[]): Promise<string | null> {
  try {
    const ran = await $.process.run(['git', ...args])
    return ran.exitCode === 0 ? ran.stdout.trim() : null
  } catch {
    return null
  }
}

// The repo, when it is one whose CLAUDE.local.md has a `Specs:` line. The common dir is shared by worktrees.
export async function readRepo($: EngineInterface) {
  const dirs = await git($, ['rev-parse', '--show-toplevel', '--path-format=absolute', '--git-common-dir'])
  if (dirs === null) return null
  const [top = '', common = top] = dirs.split('\n')
  // CLAUDE.local.md is untracked, so a worktree has none of its own: read the main checkout's, beside the common dir.
  const local = (await readFile($, `${top}/CLAUDE.local.md`)) ?? (await readFile($, `${common.replace(/\/\.git$/, '')}/CLAUDE.local.md`))
  const specs = local?.match(/^Specs:[ \t]*(\S+)/m)?.[1]
  return specs ? { common, specs: `${top}/${specs.replace(/\/+$/, '')}` } : null
}

export type Repo = NonNullable<Awaited<ReturnType<typeof readRepo>>>

// Kept per branch, so a branch that never ran a flow skill shows no other branch's spec.
export const slugKey = (common: string, branch: string) => `slug:${common}@${branch}`

// A slug is kebab-case, so one from a branch or an issue body can neither leave the specs folder nor carry escapes.
export const asSlug = (text: string | undefined) => (text && /^[a-z0-9][a-z0-9-]*$/i.test(text) ? text : undefined)

// Text from GitHub, without the control characters that would reach the terminal.
export const printable = (text: string) => text.replace(/[\x00-\x1f\x7f]/g, '')

// The engine appends a skill's arguments as `ARGUMENTS: …`; the last word there naming a spec folder is the slug.
export async function findSlug($: EngineInterface, repo: Repo, text: string) {
  const at = text.lastIndexOf('ARGUMENTS:')
  if (at === -1) return undefined
  let names: Set<string>
  try {
    names = new Set((await $.fs.list(repo.specs)).filter(f => f.kind === 'dir').map(f => f.name))
  } catch {
    return undefined
  }
  return text.slice(at).split(/[^\w.-]+/).reverse().find(word => names.has(word))
}

// One entry of GLOSSARY.md; `avoid` is its `_Avoid_` line, empty when it has none.
export type Entry = { term: string; definition: string; avoid: string[] }

declare module 'claude-code' {
  interface PluginState {
    glossary: {
      entries: Entry[]
      // The file's path and mtime as last read: null before the first read, '' with no glossary.
      version: string | null
      // Terms used in the conversation, most recent first.
      recent: string[]
      // Terms new or changed since the last read, lit until the next prompt.
      lit: string[]
      isClosed: boolean
    }
  }
}

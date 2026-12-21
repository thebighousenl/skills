// One entry of GLOSSARY.md; `avoid` is its `_Avoid_` line, empty when it has none.
export type Entry = { term: string; definition: string; avoid: string[] }

// An avoid word used in the conversation: how often this session, and the term it stands for.
export type Warning = { word: string; term: string; count: number }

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
      // Avoid words used this session, most recent first.
      warnings: Warning[]
      // Whether a warning came this session: the first opens the pane.
      hasWarned: boolean
      // Avoid words Claude was told about this session.
      noted: string[]
    }
  }
}

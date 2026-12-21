// ponytail: its level, or null when off.
export type Modes = { concise: boolean; ponytail: string | null }

declare module 'claude-code' {
  interface PluginState {
    flow: { modes: Modes }
  }
}

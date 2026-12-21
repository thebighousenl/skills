// The ponytail level, or null when ponytail is off.
export type Modes = { concise: boolean; ponytail: string | null }

declare module 'claude-code' {
  interface PluginState {
    flow: { modes: Modes }
  }
}

// The ponytail level, or null when ponytail is off.
export type Modes = { concise: boolean; ponytail: string | null }

export type Step = 'spec' | 'reviewed' | 'committed' | 'tickets' | 'implement' | 'review' | 'PR'

// The current spec and the steps known to be done; null when the band has nothing to show.
export type Band = { slug: string; done: Step[] } | null

declare module 'claude-code' {
  interface PluginState {
    flow: { modes: Modes; band: Band; isBandHidden: boolean }
  }
}

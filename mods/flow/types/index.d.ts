// The ponytail level, or null when ponytail is off.
export type Modes = { concise: boolean; ponytail: string | null }

export type Step = 'spec' | 'reviewed' | 'committed' | 'tickets' | 'implement' | 'review' | 'PR'

export type Pr = { number: number; state: 'OPEN' | 'CLOSED' | 'MERGED'; url: string }

// What gh said for `key` (repo, spec and branch): the spec's closed tickets and the branch's PR.
export type Tracker = { key: string; isGhUnavailable: boolean; closed: number[]; pr: Pr | null } | null

// The current spec and the steps known to be done; null when the band has nothing to show.
export type Band = {
  slug: string
  done: Step[]
  ticket?: number // from a ticket branch `<n>-<slug>`
  ticketCount?: string // done/total, when tickets.md lists tickets
  pr: Pr | null
  isGhUnavailable: boolean
} | null

declare module 'claude-code' {
  interface PluginState {
    flow: {
      modes: Modes
      band: Band
      isBandHidden: boolean
      tracker: Tracker
      isTrackerStale: boolean
      reviewing: string | null
    }
  }
}

// The ponytail level, or null when ponytail is off.
export type Modes = { concise: boolean; ponytail: string | null }

export type Step = 'spec' | 'reviewed' | 'committed' | 'tickets' | 'implement' | 'review' | 'PR'

// The branch's PR, as the PR poll last read it: `head` is its head commit, `failing` its failing checks' names.
export type Pr = {
  number: number
  state: 'OPEN' | 'CLOSED' | 'MERGED'
  url: string
  head: string
  failing: string[]
  comments: { id: string; author: string }[] // review comments and reviews other than approvals
}

// What gh said for `key` (repo, spec and branch): the spec's closed tickets and the branch's PR.
export type Tracker = { key: string; isGhUnavailable: boolean; closed: number[]; pr: Pr | null } | null

// The current spec and the steps known to be done; null when the band has nothing to show.
export type Band = {
  slug: string
  done: Step[]
  ticket?: number // from a ticket branch `<n>-<slug>`
  title?: string // the ticket's title, from gh
  ticketCount?: string // done/total, when tickets.md lists tickets
  pr: Pr | null
  isGhUnavailable: boolean
} | null

// The run file, as skills/in-progress/implement-all/RUN-FILE.md documents it.
export type Axis = 'standards' | 'spec' | 'correctness'
export type RunTicket = {
  key: string
  title: string
  blockedBy: string[]
  state: 'waiting' | 'building' | 'question' | 'ci' | 'fixing-ci' | 'merged' | 'failed' | 'paused'
  pr: number | null
  ci: 'pass' | 'fail' | null
  findings: { axis: Axis; text: string }[]
  worst: string | null
  changed: string | null
  open: string | null
  question: string | null
}
export type RunFile = {
  version: 1
  slug: string
  branch: string
  started: string
  finished: string | null // set when the run is done
  state: 'running' | 'paused' | 'done'
  tickets: RunTicket[]
  review: { state: 'waiting' | 'running' | 'done'; findings: number | null }
  finalPr: number | null
}

// The run file the pane follows; `stamp` is its mtime, empty when it does not exist.
// `good` is the last readable file, so a change across an unreadable read still raises its toasts.
export type Run = { slug: string; path: string; stamp: string; file: RunFile | 'missing' | 'unreadable'; good?: RunFile } | null

declare module 'claude-code' {
  interface PluginState {
    flow: {
      modes: Modes
      band: Band
      isBandHidden: boolean
      tracker: Tracker
      isTrackerStale: boolean
      reviewing: string | null
      run: Run
      activity: Record<string, string>
      agents: Record<string, string>
      expanded: string[]
      minute: number
    }
  }
}

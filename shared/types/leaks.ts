/** A check of the leak report. */
export type LeakCheckId = 'cache' | 'payload' | 'cookie' | 'ledger' | 'sitemap' | 'image'

/**
 * `pending` is a check with nothing to check yet. No check reports it now (a
 * ledger without trades passes), but runs stored by earlier builds may.
 */
export type LeakCheckStatus = 'pass' | 'fail' | 'pending'

export interface LeakCheck {
  id: LeakCheckId
  status: LeakCheckStatus
  detail: string
  /** The verified warm HTML entry, for comparison with the open document. */
  tideRenderId?: string
}

/** The leak report of one host. */
export interface HostLeakReport {
  host: string
  /** The port the host belongs to, or `null` for the apex and operator. */
  port: string | null
  checkedAt: string
  checks: LeakCheck[]
}

/** A run of the leak report across every host of the sea. */
export interface SeaLeakRun {
  /** The build of the server that made the run. Runs kept by older versions of the app have none. */
  build?: string
  /** The report page can request a first run before the next scheduled check. */
  source?: 'scheduled' | 'on-demand'
  startedAt: string
  finishedAt: string
  passed: boolean
  hosts: HostLeakReport[]
}

/** What `/leaks` shows: the latest run, and the latest that failed. */
export interface SeaLeakSummary {
  latest: SeaLeakRun | null
  /** The scheduled check is overdue, so `latest` says little about the site as it is now. */
  outdated: boolean
  lastFailure: SeaLeakRun | null
}

/** Only a current result for the resolved owner carries diagnostics. */
export type HostLeakResult
  = | { status: 'current', report: HostLeakReport, source: SeaLeakRun['source'] }
    | { status: 'missing' | 'previous-owner' }
    | { status: 'outdated', checkedAt: string }

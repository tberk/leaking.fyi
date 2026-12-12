/** A check of the leak report. */
export type LeakCheckId = 'cache' | 'payload' | 'cookie' | 'ledger'

/** `pending` is a check with nothing to check yet, such as a ledger without trades. */
export type LeakCheckStatus = 'pass' | 'fail' | 'pending'

export interface LeakCheck {
  id: LeakCheckId
  status: LeakCheckStatus
  detail: string
}

/** The leak report of one host. */
export interface HostLeakReport {
  host: string
  /** The port the host belongs to, or `null` for the apex. */
  port: string | null
  checkedAt: string
  checks: LeakCheck[]
}

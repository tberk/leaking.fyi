import type { DashboardResponse } from '../../shared/types/harbour-office'
import type { PortLanguage } from '../../shared/utils/harbour-office'
import { displayPortName } from '../../shared/utils/port-names'
import type { SeaQueries } from '../database/open'
import type { PortRow } from '../database/schema'
import { abandonedAt, nearestSeededPort, toFoundedTenant } from './founded-ports'
import { portLedger, toLedgerEntry } from './trades'

/** How many of the ledger's trades the dashboard lists, the newest first. */
export const DASHBOARD_LEDGER_SIZE = 20

/**
 * What the harbour master's dashboard shows of a founded port: its settings
 * and server-only data, the fees it has earned, and its ledger, read through
 * the ledger scoped to this port, so no other port's trade can be in it.
 */
export function toDashboard(db: SeaQueries, row: PortRow, seeded: readonly { id: string, chart: { x: number, y: number } }[]): DashboardResponse {
  const ledger = portLedger(db, row.id)
  return {
    port: {
      id: row.id,
      name: displayPortName(row.id),
      flag: row.flag,
      chart: { x: row.chartX, y: row.chartY },
      produces: row.produces,
      wants: row.wants,
      fee: row.harbourFee,
      language: row.language as PortLanguage,
      charter: toFoundedTenant(row).charter,
      foundedAt: row.foundedAt.toISOString(),
    },
    fees: { earned: row.feesEarned, dockings: row.dockings },
    ledger: { count: ledger.count(), entries: ledger.recent(DASHBOARD_LEDGER_SIZE).map(toLedgerEntry) },
    movesTo: nearestSeededPort(seeded, { x: row.chartX, y: row.chartY }),
    abandonedAt: abandonedAt(db, row).toISOString(),
  }
}

/** The seeded ports' ids and spots, the nearest of which takes a removed port's ships that have nowhere else to go. */
export function seededSpots(): { id: string, chart: { x: number, y: number } }[] {
  return listSeededPorts().map(port => ({ id: port.id, chart: port.public.chart }))
}

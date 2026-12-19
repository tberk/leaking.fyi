/**
 * Plays greedy and random captains through days of the sea with the real
 * economy, and reports the spread of their scores and the best routes, to
 * tune the numbers in `server/utils/economy.ts`.
 *
 *   pnpm simulate                    365 days from 2027-01-01, with the fixed seed
 *   pnpm simulate --days 30 --from 2027-06-01 --seed another-seed
 *   pnpm simulate --json             the whole report as JSON
 *
 * The seed is a stand-in for `NUXT_SEA_SECRET`: the day's key is derived from
 * it as the server derives it, so the same seed gives the same days. It exits
 * with 1 when a check of the report fails, so CI keeps the numbers tuned.
 */
import { parseArgs } from 'node:util'
import { seededPorts } from '../server/data/sea'
import { deriveSeaKey } from '../server/utils/sea-secret'
import type { SimulationReport, Spread } from './simulation'
import { checkReport, daysFrom, routeName, simulate } from './simulation'

/** The seed CI runs with. Any other is as good; this one is fixed so runs compare. */
export const SIMULATION_SEED = 'leaking.fyi simulation seed, not a secret'

const { values } = parseArgs({
  options: {
    seed: { type: 'string', default: SIMULATION_SEED },
    days: { type: 'string', default: '365' },
    from: { type: 'string', default: '2027-01-01' },
    json: { type: 'boolean', default: false },
  },
})

const days = Number(values.days)
if (!Number.isInteger(days) || days < 1)
  throw new Error(`--days must be a whole number of at least 1, not "${values.days}"`)

const report = simulate({
  seed: deriveSeaKey(values.seed, 'day-seed'),
  ports: seededPorts.map(port => ({ id: port.id, produces: port.public.produces, wants: port.private.wants, charter: port.private.charter, harbourFee: port.private.harbourFee })),
  days: daysFrom(values.from, days),
})
const checks = checkReport(report)

if (values.json)
  console.log(JSON.stringify({ ...report, checks }, null, 2))
else
  console.log(format(report))

process.exitCode = checks.every(check => check.pass) ? 0 : 1

function format(report: SimulationReport): string {
  const spread = (name: string, s: Spread) =>
    `  ${name.padEnd(7)} ${[s.min, s.p25, s.median, s.p75, s.max, s.mean].map(n => String(n).padStart(7)).join('')}`
  const events = new Map<string, number>()
  for (const day of report.days) {
    const kind = day.event?.kind ?? 'none'
    events.set(kind, (events.get(kind) ?? 0) + 1)
  }
  return [
    `${report.days.length} days from ${report.days[0]?.day}, ${report.days[0]?.greedy.length} greedy and ${report.days[0]?.random.length} random captains a day`,
    `Events: ${[...events].map(([kind, count]) => `${kind} ${count}`).join(', ')}`,
    '',
    'Scores (coins at the end of the day)',
    `  ${''.padEnd(7)} ${['min', 'p25', 'median', 'p75', 'max', 'mean'].map(n => n.padStart(7)).join('')}`,
    spread('greedy', report.greedy),
    spread('random', report.random),
    '',
    'The best route of the day, on a sea at normal stock with 100 coins',
    ...report.bestRoutes.slice(0, 10).map(({ route, days }) => `  ${route.padEnd(26)} ${String(days).padStart(4)} days`),
    report.bestRoutes.length > 10 ? `  and ${report.bestRoutes.length - 10} more routes` : '',
    `Runner-up within 10 % of the best: ${Math.round(report.closeRunnerUpShare * 100)} % of days`,
    `Best route sails to the festival: ${Math.round(report.festivalRouteShare * 100)} % of festival days`,
    '',
    'Days',
    ...report.days.map(day =>
      `  ${day.day}  ${(day.event ? `${day.event.kind} ${day.event.port}` : 'no event').padEnd(18)} best ${routeName(day.best).padEnd(24)} +${String(day.best.profit).padEnd(4)} greedy ${Math.max(...day.greedy.map(c => c.score))}`),
    '',
    ...checkReport(report).map(check => `${check.pass ? 'pass' : 'FAIL'}  ${check.name}: ${check.detail}`),
  ].join('\n')
}

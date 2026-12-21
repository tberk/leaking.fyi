import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { seededPorts } from '../../server/data/sea'
import { deriveSeaKey } from '../../server/utils/sea-secret'
import type { CaptainDay, SimulatedTrade, SimulationCheck, SimulationReport } from '../../scripts/simulation'
import { checkReport, daysFrom, playDay, SeaDay, simulate, SIMULATION_SEED } from '../../scripts/simulation'
import type { TradeResponse, TradeSide } from '../../shared/types/market'
import { utcDay } from '../../shared/utils/captains'
import { captainAt, hostOf, openMarket, postTrade, quote, signOn, voyage } from './sea'
import { setupApp, TEST_SEA_SECRET, TEST_SEED_DAY } from './setup'

const root = fileURLToPath(new URL('../..', import.meta.url))
const run = promisify(execFile)

/** Runs `pnpm simulate` and reads its JSON report: it exits with 1 when a check fails. */
async function simulateCli(...args: string[]) {
  const { stdout, code } = await run(process.execPath, ['--import', 'tsx', 'scripts/simulate.ts', '--json', ...args], { cwd: root, maxBuffer: 16 * 1024 * 1024 })
    .then(({ stdout }) => ({ stdout, code: 0 }), (error: { stdout: string, code: number }) => ({ stdout: error.stdout, code: error.code }))
  const report = JSON.parse(stdout) as SimulationReport & { checks: SimulationCheck[] }
  expect(code).toBe(report.checks.every(check => check.pass) ? 0 : 1)
  return report
}

describe('the simulation script', () => {
  it('meets the score and route balance targets over a year with the fixed seed', () => {
    const report = simulate({
      seed: deriveSeaKey(SIMULATION_SEED, 'day-seed'),
      ports: seededPorts.map(port => ({ id: port.id, produces: port.public.produces, wants: port.private.wants, charter: port.private.charter, harbourFee: port.private.harbourFee })),
      days: daysFrom('2027-01-01', 365),
    })
    const checks = checkReport(report)
    expect(report.days).toHaveLength(365)
    expect(checks.map(check => [check.name, check.pass])).toEqual([
      ['greedy captains beat random ones', true],
      ['no one route is the best on most days', true],
      ['the festival is not the obvious destination', true],
    ])
    expect(report.greedy.median).toBeGreaterThan(report.random.p75)
    expect(report.topRouteShare).toBeLessThan(0.5)
    expect(report.bestRoutes.length).toBeGreaterThan(10)

    // A captain starts with 100 coins. The greedy median should end near 500.
    expect(report.greedy.median).toBeGreaterThanOrEqual(400)
    expect(report.greedy.median).toBeLessThanOrEqual(625)
  }, 30_000)

  it('honours --days, --from and --seed from the CLI and matches in-process output', async () => {
    const cliSeed = 'cli-option-check-seed'
    const report = await simulateCli('--days', '2', '--from', '2027-05-01', '--seed', cliSeed)
    const expected = simulate({
      seed: deriveSeaKey(cliSeed, 'day-seed'),
      ports: seededPorts.map(port => ({ id: port.id, produces: port.public.produces, wants: port.private.wants, charter: port.private.charter, harbourFee: port.private.harbourFee })),
      days: daysFrom('2027-05-01', 2),
    })
    expect(report).toEqual({ ...expected, checks: checkReport(expected) })
  })
})

/** Makes a trade the simulation made, at the total the market quotes, which must be the simulation's. */
async function replay(host: string, cookie: string, side: TradeSide, trade: SimulatedTrade) {
  const market = await openMarket(host, cookie)
  const quoted = quote(market, trade.good, side, trade.units)
  expect(quoted, `${side} ${trade.units} ${trade.good} at ${host}`).toBe(trade.total)
  const res = await postTrade(host, cookie, { ...trade, side })
  expect(res.status).toBe(201)
  expect((JSON.parse(res.body) as TradeResponse).trade).toMatchObject({ ...trade, side })
}

describe('a simulated day, played on the server', async () => {
  // No event: the server pins none, so the simulation plays a day without one.
  await setupApp()

  it('quotes every trade and fee the simulation played, and ends the day with its score', async () => {
    const day = utcDay(new Date())
    // The server draws every day from the pinned seed day, so the simulation plays that one.
    const sea = new SeaDay(deriveSeaKey(TEST_SEA_SECRET, 'day-seed'), TEST_SEED_DAY, seededPorts.map(port => ({
      id: port.id,
      produces: port.public.produces,
      wants: port.private.wants,
      harbourFee: port.private.harbourFee,
    })), null)
    const captain: CaptainDay = playDay(sea, 'greedy', 'saltwick')
    expect(captain.legs.length).toBeGreaterThan(1)

    let cookie = await signOn(hostOf(captain.start))
    let coins = (await captainAt(hostOf(captain.start), cookie)).coins
    for (const leg of captain.legs) {
      for (const trade of leg.bought)
        await replay(hostOf(leg.from), cookie, 'buy', trade)
      cookie = await voyage(cookie, leg.from, leg.to)
      const docked = await captainAt(hostOf(leg.to), cookie)
      expect(docked.port).toBe(leg.to)
      expect(docked.coins, `coins after docking at ${leg.to}`).toBe(coins - leg.bought.reduce((sum, trade) => sum + trade.total, 0) - leg.fee)
      for (const trade of leg.sold)
        await replay(hostOf(leg.to), cookie, 'sell', trade)
      coins += leg.profit
      expect((await captainAt(hostOf(leg.to), cookie)).coins).toBe(coins)
    }
    expect(coins).toBe(captain.score)
    expect(utcDay(new Date()), 'the day turned during the test').toBe(day)
  })
})

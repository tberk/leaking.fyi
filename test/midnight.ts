/**
 * Days turn at midnight UTC: captains start afresh, stock is back to normal
 * and the taverns hear new rumours. A test that runs across midnight sees
 * that happen halfway, so the runners wait it out before a test (Playwright)
 * or a suite (Vitest end-to-end) that could not finish before it.
 */

const DAY_MS = 24 * 60 * 60 * 1000

/** How long to wait at `now` before work that takes up to `budget` ms: until just past midnight UTC when that comes sooner, else 0. */
export function waitBeforeMidnight(budget: number, now = Date.now()): number {
  const untilMidnight = DAY_MS - (now % DAY_MS)
  return untilMidnight <= budget ? untilMidnight + 1000 : 0
}

/** Waits out midnight UTC if it comes within `budget` ms, and returns how long it waited. */
export async function clearOfMidnight(budget: number): Promise<number> {
  const wait = waitBeforeMidnight(budget)
  if (wait)
    await new Promise(resolve => setTimeout(resolve, wait))
  return wait
}

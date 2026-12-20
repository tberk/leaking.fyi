export const TIDE_SWR_SECONDS = 60

export interface TideObservation {
  port: string
  host: string
  at: string
  id: string
}

const TIDE_MARK = /data-tide-port="([^"]+)" data-tide-host="([^"]+)" data-tide-at="([^"]+)" data-tide-id="([^"]+)"/

/** Both the log and the full probe compare the document's own render mark. */
export function readTideDocument(body: string): TideObservation | null {
  const match = TIDE_MARK.exec(body)
  return match ? { port: match[1]!, host: match[2]!, at: match[3]!, id: match[4]! } : null
}

// One simulated lunar tide. Phase and range stay with the port across aliases.
const PERIOD = 745 * 60_000
const TURN = 2 * Math.PI

export function tideAt(port: string, time: number) {
  let seed = 0
  for (const letter of port)
    seed = (Math.imul(seed, 31) + letter.charCodeAt(0)) >>> 0

  const offset = (seed % 745) * 60_000
  const amplitude = 1 + (seed % 11) / 10
  const elapsed = (time + offset) % PERIOD
  const angle = TURN * elapsed / PERIOD
  const flow = -Math.sin(angle)
  const level = (radians: number) => 2.5 + amplitude * Math.cos(radians)

  return {
    rising: elapsed >= PERIOD / 2,
    metres: level(angle),
    knots: Math.abs(flow) * amplitude * 1.4,
    nextHigh: time + PERIOD - elapsed,
    levelAfter: (hours: number) => level(angle + TURN * hours * 3_600_000 / PERIOD),
  }
}

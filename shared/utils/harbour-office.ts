import type { FoundingRequest, PortSettings } from '../types/harbour-office'
import type { GoodId } from './goods'
import { GOODS } from './goods'
import { isPortName } from './port-names'

/**
 * The harbour office on the apex, where a visitor founds a port: the picks it
 * offers, and how the server reads a founding. Every setting is a pick from a
 * list, so nothing a stranger types is stored or shown.
 */

/** How many founded ports the sea holds at once. */
export const FOUNDED_PORTS_LIMIT = 200

const HOUR_MS = 60 * 60 * 1000

/**
 * How long a founded port lasts without a trade: from its founding until the
 * first trade, then from each trade to the next. A task removes it after.
 */
export const ABANDONED_AFTER_MS = 24 * HOUR_MS

/**
 * How long the name of a port that is gone rests before the office founds a
 * port of that name again: as long as the old port's cookies live (see
 * `SESSION_MAX_AGE`), so none of them, and none of its tickets, is left to
 * be taken for one of the new port.
 */
export const RETIRED_NAME_REST_MS = 30 * 24 * HOUR_MS

/** The flag colours a founder picks from, by name. */
export const FLAG_COLOURS: Readonly<Record<string, string>> = {
  '#b91c1c': 'Red',
  '#c2410c': 'Orange',
  '#b45309': 'Amber',
  '#4d7c0f': 'Olive',
  '#047857': 'Green',
  '#0f766e': 'Teal',
  '#0e7490': 'Cyan',
  '#1d4ed8': 'Blue',
  '#6d28d9': 'Violet',
  '#a21caf': 'Purple',
  '#be185d': 'Pink',
  '#44403c': 'Stone',
}

/**
 * The languages a port can speak. It is kept with the port and takes effect
 * once the sea speaks more than English.
 */
export const PORT_LANGUAGES = {
  en: 'English',
  de: 'Deutsch',
  fr: 'Français',
  es: 'Español',
  nl: 'Nederlands',
} as const

export type PortLanguage = keyof typeof PORT_LANGUAGES

/** The harbour fee a founder may ask, in coins. */
export const HARBOUR_FEE_RANGE = [1, 10] as const

/** How many goods a founded port produces, and how many it wants. */
export const FOUNDED_PORT_GOODS = 2

/** A point of the sea chart's 1000 × 600 grid. */
export interface ChartPoint {
  x: number
  y: number
}

/** How far apart the anchorages of founded ports lie on the chart. */
export const ANCHORAGE_SPACING = 40

/** The chart's size, and the margin kept clear around its edge. */
const CHART = { width: 1000, height: 600, margin: 60 }

/** The compass rose in the chart's corner, which no port may sit on. */
const COMPASS = { x: 910, y: 520, clearance: 70 }

/** How far a seeded port's name and goods reach from its point, which no anchorage may cover. */
const SEEDED_CLEARANCE = { x: 70, y: 60 }

/**
 * The spots where a port can be founded: the points of a grid over the chart,
 * away from its edge, from the compass rose and from the seeded ports, whose
 * names and goods are written around them. A founded port takes one, so the
 * sea has room for every founded port it holds at once.
 */
export function anchorages(seeded: readonly ChartPoint[]): ChartPoint[] {
  const spots: ChartPoint[] = []
  for (let y = CHART.margin; y <= CHART.height - CHART.margin; y += ANCHORAGE_SPACING) {
    for (let x = CHART.margin; x <= CHART.width - CHART.margin; x += ANCHORAGE_SPACING) {
      const nearSeeded = seeded.some(port => Math.abs(port.x - x) < SEEDED_CLEARANCE.x && Math.abs(port.y - y) < SEEDED_CLEARANCE.y)
      const onCompass = Math.hypot(COMPASS.x - x, COMPASS.y - y) < COMPASS.clearance
      if (!nearSeeded && !onCompass)
        spots.push({ x, y })
    }
  }
  return spots
}

const samePoint = (a: ChartPoint, b: ChartPoint) => a.x === b.x && a.y === b.y

/** The anchorages that no founded port has taken. */
export function freeAnchorages(seeded: readonly ChartPoint[], founded: readonly ChartPoint[]): ChartPoint[] {
  return anchorages(seeded).filter(spot => !founded.some(port => samePoint(port, spot)))
}

/** The spot of `spots` nearest to `point`, such as where a founder tapped the chart. */
export function nearestSpot(spots: readonly ChartPoint[], point: ChartPoint): ChartPoint | null {
  let nearest: ChartPoint | null = null
  let distance = Infinity
  for (const spot of spots) {
    const next = Math.hypot(spot.x - point.x, spot.y - point.y)
    if (next < distance) {
      nearest = spot
      distance = next
    }
  }
  return nearest
}

/** Whether `value` is one of the flag colours a port may fly. */
export function isFlagColour(value: unknown): value is string {
  return typeof value === 'string' && Object.hasOwn(FLAG_COLOURS, value)
}

/** Whether `value` is a harbour fee a port may ask: a whole number of coins in the range. */
export function isHarbourFee(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= HARBOUR_FEE_RANGE[0] && (value as number) <= HARBOUR_FEE_RANGE[1]
}

const isGood = (value: unknown): value is GoodId => typeof value === 'string' && Object.hasOwn(GOODS, value)

function readGoods(value: unknown): GoodId[] | null {
  if (!Array.isArray(value) || value.length !== FOUNDED_PORT_GOODS || !value.every(isGood))
    return null
  return new Set(value).size === value.length ? [...value] : null
}

function readPoint(value: unknown): ChartPoint | null {
  if (!value || typeof value !== 'object')
    return null
  const { x, y } = value as Record<string, unknown>
  return Number.isInteger(x) && Number.isInteger(y) ? { x: x as number, y: y as number } : null
}

/**
 * The founding a request asks for, when every field is one of the office's
 * picks: a name from the lists, a point of the chart, two goods produced and
 * two others wanted, a flag colour, a language and a fee. `null` for anything
 * else. Whether the name and the spot are still free is for the server's
 * database to say.
 */
export function readFounding(body: unknown): FoundingRequest | null {
  if (!body || typeof body !== 'object')
    return null
  const fields = body as Record<string, unknown>
  const chart = readPoint(fields.chart)
  const produces = readGoods(fields.produces)
  const wants = readGoods(fields.wants)
  const { name, flag, language, fee } = fields
  if (!isPortName(name) || !chart || !produces || !wants || produces.some(good => wants.includes(good)))
    return null
  if (!isFlagColour(flag))
    return null
  if (typeof language !== 'string' || !Object.hasOwn(PORT_LANGUAGES, language))
    return null
  if (!isHarbourFee(fee))
    return null
  return { name, chart, produces, wants, flag, language: language as PortLanguage, fee }
}

/**
 * The settings a harbour master asks for, when the fee and the flag are each
 * one of the office's picks, and nothing else is asked for. `null` for
 * anything else.
 */
export function readPortSettings(body: unknown): PortSettings | null {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    return null
  const fields = body as Record<string, unknown>
  if (Object.keys(fields).some(key => key !== 'fee' && key !== 'flag'))
    return null
  const { fee, flag } = fields
  return isHarbourFee(fee) && isFlagColour(flag) ? { fee, flag } : null
}

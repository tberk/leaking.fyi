import type { TodayResponse } from '../../shared/types/market'
import { utcDay } from '../../shared/utils/captains'

/**
 * Today at sea, for every host: the UTC day and its event. The event and its
 * port are public; what it does to prices is told only in port.
 */
export default defineEventHandler((): TodayResponse => {
  const day = utcDay(new Date())
  const event = seaEventOn(day)
  const port = event && listSeededPorts().find(port => port.id === event.port)
  return { day, event: event && port ? { ...event, name: port.public.name } : null }
})

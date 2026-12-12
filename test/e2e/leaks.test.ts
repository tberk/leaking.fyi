import { describe, expect, it } from 'vitest'
import type { HostLeakReport } from '../../shared/types/leaks'
import { seededPorts } from '../../server/data/sea'
import { fetchWithHost } from '../utils'
import { setupApp } from './setup'

const hosts = ['leaking.fyi', 'www.leaking.fyi', ...seededPorts.map(port => `${port.id}.leaking.fyi`)]

function statuses(report: HostLeakReport) {
  return Object.fromEntries(report.checks.map(check => [check.id, check.status]))
}

const clean = { cache: 'pass', payload: 'pass', cookie: 'pending', ledger: 'pending' }

describe('the leak report', async () => {
  await setupApp()

  it.each(hosts)('passes on %s', async (host) => {
    const res = await fetchWithHost('/api/leaks', host)
    expect(res.status).toBe(200)
    expect(res.headers['cache-control']).toBe('no-store')
    const report = JSON.parse(res.body) as HostLeakReport
    expect(report.host).toBe(host)
    expect(statuses(report)).toEqual(clean)
  })
})

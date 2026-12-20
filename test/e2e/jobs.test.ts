import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startServer } from '@nuxt/test-utils/e2e'
import { afterAll, describe, expect, it } from 'vitest'
import { fetchWithHost } from '../utils'
import { APEX } from './harbour'
import { setupApp } from './setup'

describe('scheduled work during deployment', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'leaking-fyi-jobs-'))
  const marker = join(dir, 'jobs-enabled')
  const reports = join(dir, 'reports')
  await setupApp({ build: 'tasks', runtimeConfig: { jobsEnableFile: marker, leakRuns: { dir: reports } } })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  async function runTasks() {
    const results = []
    for (const name of ['leaks:check', 'market:restock', 'ports:abandon', 'captains:rollover']) {
      const res = await fetchWithHost(`/__test/tasks/${name}`, APEX)
      expect(res.status, name).toBe(200)
      results.push(JSON.parse(res.body).result)
    }
    return results
  }

  it('starts paused, resumes without a restart and respects a new pause across restarts', async () => {
    const paused = Array.from({ length: 4 }, () => 'paused')
    expect(await runTasks()).toEqual(paused)
    expect(existsSync(join(reports, 'latest'))).toBe(false)
    mkdirSync(marker)
    expect(await runTasks()).toEqual(paused)
    rmSync(marker, { recursive: true })
    writeFileSync(marker, '')
    expect(await runTasks()).toEqual([
      'passed',
      { day: expect.any(String), restocked: expect.arrayContaining(['saltwick', 'gullhaven']) },
      { abandoned: [], forgotten: 0 },
      { day: expect.any(String), kept: 0, turned: 0, removed: 0, pruned: 0 },
    ])
    expect(existsSync(join(reports, 'latest'))).toBe(true)
    rmSync(marker)
    expect(await runTasks()).toEqual(paused)
    await startServer()
    expect(await runTasks()).toEqual(paused)
  }, 30_000)
})

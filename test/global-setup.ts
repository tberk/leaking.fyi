import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { TestProject } from 'vitest/node'

declare module 'vitest' {
  interface ProvidedContext {
    nuxtBuilds: string
  }
}

export default function setup(project: TestProject) {
  const parent = join(project.config.root, '.nuxt', 'test')
  mkdirSync(parent, { recursive: true })
  const builds = mkdtempSync(join(parent, 'run-'))
  project.provide('nuxtBuilds', builds)

  const clean = () => rmSync(builds, { recursive: true, force: true })
  project.onTestsRerun(() => {
    clean()
    mkdirSync(builds)
  })
  return clean
}

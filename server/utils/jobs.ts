import { lstatSync } from 'node:fs'
import type { Task } from 'nitropack/types'

/** Recheck the operator's marker on every invocation, including after a restart. */
function jobsEnabled(): boolean {
  const { jobsEnableFile } = useRuntimeConfig()
  if (jobsEnableFile === '')
    return true
  try {
    return lstatSync(jobsEnableFile, { throwIfNoEntry: false })?.isFile() === true
  }
  catch (error) {
    console.error('[leaking.fyi] Cannot check the jobs enable file. Jobs remain paused.', error)
    return false
  }
}

export function defineScheduledTask<T>(task: Task<T>) {
  return defineTask<T | 'paused'>({
    meta: task.meta,
    run(event) {
      return jobsEnabled() ? task.run(event) : { result: 'paused' }
    },
  })
}

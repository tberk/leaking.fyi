import fsDriver from 'unstorage/drivers/fs'
import memoryDriver from 'unstorage/drivers/memory'

/**
 * Mounts the storage of the leak report's runs where the runtime config says,
 * rather than where the build did, so a test server keeps its runs apart from
 * a local one's: `NUXT_LEAK_RUNS_DIR`, or `:memory:` for runs that last as long
 * as the server. In the image, `data/leak-runs` is on the persistent volume.
 */
export default defineNitroPlugin(() => {
  const { dir } = useRuntimeConfig().leakRuns
  useStorage().mount('leaks', dir === ':memory:' ? memoryDriver() : fsDriver({ base: dir }))
})

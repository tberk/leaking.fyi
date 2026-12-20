export default defineScheduledTask({
  meta: {
    name: 'leaks:check',
    description: 'Run the leak report across every host of the sea',
  },
  async run() {
    const run = await runSeaLeakCheck()
    return { result: run.passed ? 'passed' : 'failed' }
  },
})

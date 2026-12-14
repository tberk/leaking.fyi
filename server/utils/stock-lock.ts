const locks = new Map<string, Promise<void>>()

/**
 * Runs `fn` alone among the work on one port's stock: a trade reads the stock,
 * writes the ledger and writes the stock back, and the restock task does the
 * same, so two of them must not interleave. Work on other ports runs freely.
 * The sea runs as one instance, so a lock in memory is enough.
 */
export function withStockLock<T>(port: string, fn: () => Promise<T>): Promise<T> {
  const before = locks.get(port) ?? Promise.resolve()
  const run = before.then(fn)
  const settled = run.then(() => {}, () => {})
  locks.set(port, settled)
  void settled.then(() => {
    if (locks.get(port) === settled)
      locks.delete(port)
  })
  return run
}

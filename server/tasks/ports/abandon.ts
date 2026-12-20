/**
 * Removes the founded ports that have had no trade for 24 hours, counted from
 * their founding until the first trade, with their ledger, stock and rumours:
 * their hosts turn into uncharted waters, and their ships move to a port
 * their captains can reach (see `removeFoundedPort`). Seeded ports are never
 * abandoned. Scheduled every ten minutes, so a port goes within ten minutes
 * of its time.
 */
export default defineScheduledTask({
  meta: {
    name: 'ports:abandon',
    description: 'Removes founded ports that have had no trade for 24 hours',
  },
  async run() {
    const { abandoned, forgotten } = await abandonIdlePorts(new Date())
    return {
      result: {
        abandoned: abandoned.map(port => ({ port: port.row.id, moved: port.moved, movedTo: port.movedTo, turnedBack: port.turnedBack, trades: port.trades })),
        forgotten,
      },
    }
  },
})

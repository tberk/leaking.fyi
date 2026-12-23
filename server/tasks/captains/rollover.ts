/**
 * The rollover: keeps the score of the day that ended for every captain not
 * seen since midnight UTC, starts the new day for them, and removes captains
 * unseen for 30 days and scores and trades as old. Scheduled every hour, so a
 * server that was down or restarting at midnight catches up within the hour;
 * on any other hour it finds no day to turn. The captains' table never waits
 * for it, as it reads captains still on yesterday too.
 */
export default defineScheduledTask({
  meta: {
    name: 'captains:rollover',
    description: 'Keeps the day\'s scores, starts a new day for every captain and removes long-idle ones and old trades',
  },
  run() {
    return { result: rollOver(useDatabase(), new Date()) }
  },
})

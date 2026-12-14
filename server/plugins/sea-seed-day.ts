/**
 * Says when the server starts that `NUXT_SEA_SEED_DAY` pins the date every
 * day's prices, event and rumours are drawn from. It is for tests only: on a
 * live sea it would make every day the same puzzle, so a server started with
 * it says so in its log, and one with a value that is not a date fails to
 * start rather than at the first market.
 */
export default defineNitroPlugin(() => {
  const day = parseSeedDay(useRuntimeConfig().seaSeedDay)
  if (day)
    console.warn(`[leaking.fyi] NUXT_SEA_SEED_DAY is set: every day draws its prices, event and rumours from ${day}. This is for tests only.`)
})

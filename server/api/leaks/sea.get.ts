/** The latest leak report across every host, for `/leaks` on the apex. */
export default defineEventHandler(() => getSeaLeakSummary())

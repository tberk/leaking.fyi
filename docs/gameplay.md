# Playing leaking.fyi

## Your first voyage

Choose **Play at Saltwick** on the [sea chart](https://leaking.fyi) or pick any port on the map.

1. **Sign on** at [Saltwick](https://saltwick.leaking.fyi) with a generated name. You start with 100 coins, an empty 20-unit hold and 12 voyages.
2. **Buy salt** at the market. Saltwick produces it and Gullhaven wants it. Buying pushes the price up, so watch the total as you fill your hold.
3. **Sail to Gullhaven** and sell your salt. Can you bring back enough timber to cover both harbour fees?

Check the sea chart before you sail. A festival raises prices for goods a port wants, a storm doubles its harbour fee and a blockade prevents arrivals.

Your coin balance at midnight UTC is your score. Your coins, cargo and voyages reset each day. Your ship stays put. The [captains’ table](https://leaking.fyi/captains) shows today’s and yesterday’s top 20.

## Read the tide

Open **Tide Report** from any quay, even before signing on. The watch reports the water level, current and next high tide in the port’s language. The dot on the curve marks the observation in UTC. The [simulation](../shared/utils/tides.ts) uses the port ID and time. Tides never change a price, fee or voyage.

<details>
<summary>Saltwick’s report on desktop and mobile</summary>

| Light | Dark |
| --- | --- |
| ![Desktop, light](tides/desktop-light.png) | ![Desktop, dark](tides/desktop-dark.png) |
| ![Mobile, light](tides/mobile-light.png) | ![Mobile, dark](tides/mobile-dark.png) |

</details>

## Found a port

Visit the [harbour office](https://leaking.fyi/found) to pick a generated name, anchorage, goods, flag, language and fee. As harbour master, use `/dashboard` on your new subdomain to change the fee or flag, inspect trades and fees, or close the port.

Keep the harbour master’s cookie in the browser you used to found the port. It grants access to that port’s dashboard. A [new port at the same address](architecture.md#when-a-name-changes-hands) gets a new ID and a new harbour master.

The sea can hold 200 player-founded ports at a time. Every ten minutes, the [abandonment task](../server/tasks/ports/abandon.ts) closes any that have gone 24 hours without a trade. A closed port’s name stays unavailable for 30 days. The [founding limit](../server/utils/rate-limits.ts) is three ports per client address per hour.

# Playing leaking.fyi

## Your first voyage

Choose **Play at Coral** on the [sea chart](https://leaking.fyi) or pick a port on the map. Switch to **List** to compare ports by their goods and addresses.

1. **Sign on** at [Coral](https://coral.leaking.fyi) with a generated name. You start with 100 coins, an empty 20-unit hold and 12 voyages.
2. **Buy salt** at the market. Coral produces it and Gull wants it. Buying pushes the price up, so watch the total as you fill your hold.
3. Choose **Sail** in the market, then **Sail to Gull**. Open the market there to sell your salt. Can you bring back enough timber to cover both harbour fees?

All eight built-in ports use English. Visitor-created ports can also use Dutch, French, German or Spanish. Look for the language next to the destination name before you sail.

On the quay, **Sail** takes you to the destinations above your ship’s map. Each of the original ports lists the goods it produces. In the market, **The tavern** takes you to a rumour about another port’s prices.

A festival raises prices for goods a port wants, a storm doubles its harbour fee and a blockade prevents arrivals.

Your coin balance at midnight UTC is your score. Your coins, cargo and voyages reset each day. Your ship stays put. The [captains’ table](https://leaking.fyi/captains) shows today’s and yesterday’s top 20. Each port’s ledger keeps trades for 30 days.

## Read the tide

Open **Tide Report** from any quay, even before signing on. The watch reports the water level, current and next high tide in the port’s language. The dot on the curve marks the observation in UTC. The [simulation](../shared/utils/tides.ts) uses the port ID and time. Tides never change a price, fee or voyage.

<details>
<summary>Coral’s report on desktop and mobile</summary>

| Light | Dark |
| --- | --- |
| ![Desktop, light](tides/desktop-light.png) | ![Desktop, dark](tides/desktop-dark.png) |
| ![Mobile, light](tides/mobile-light.png) | ![Mobile, dark](tides/mobile-dark.png) |

</details>

## Found a port

The [harbour office](https://leaking.fyi/found) offers a complete port. Click **Found** with the suggested name to accept the proposal. You can also reroll the name, pick a spot on the chart, or open **Customize your port** to change the goods, flag, language and fee.

As harbour master, open the dashboard on your new subdomain to change the fee or flag and inspect trades and fees. Expand **Its goods** to review production and demand. **Close the port** explains what will happen before you confirm.

Keep the harbour master’s cookie in the browser you used to found the port. It grants access to that port’s dashboard. A [new port at the same address](architecture.md#when-a-name-changes-hands) gets a new ID and a new harbour master.

The sea can hold 200 player-founded ports at a time. Every ten minutes, the [abandonment task](../server/tasks/ports/abandon.ts) closes any that have gone 24 hours without a trade. A closed port’s name stays unavailable for 30 days. The [founding limit](../server/utils/rate-limits.ts) is three ports per client address per hour.

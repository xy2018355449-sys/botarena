# botarena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/xy2018355449-sys/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/xy2018355449-sys/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a complete browser app where autonomous bot strategies duel over sealed-bid delivery orders. A duel is 30 orders (each needs 1–5 capacity units and pays at most 8–28 points); both bots start with 24 capacity, bid hidden integers or pass, and the lowest valid bid — above the cost of 3 points per unit, at most the ceiling — wins the order and earns bid minus cost. Every sequence is played twice with the seats swapped. Watch a duel live order by order, replay any duel from its seed with a per-order explanation and the duel log's hash, compare all built-in bots on a round-robin leaderboard, and race two versions of the adaptive bot on identical tasks. Everything is deterministic: same seed + same bots = the same duel log, every time.

## Run it

```sh
node serve.ts   # then open http://localhost:8080
```

Or open `game/index.html` directly in a desktop browser — the app is static files only and makes no network requests.

## The bot interface

A bot is a JavaScript object with one function. It receives the visible state of the current order and returns one integer bid, or `null` to pass:

```js
{
  id: 'my-bot',            // unique id
  name: 'My Bot',          // shown in the lists
  bid(state, rand) {       // state = { orderIndex, ordersLeft, size,
                           //   ceiling, cost, capacityLeft, score }
    if (state.capacityLeft < state.size) return null;
    return state.cost + 2 <= state.ceiling ? state.cost + 2 : null;
  }
}
```

`rand()` is a seeded random stream provided by the engine — use only it (never `Math.random`) so your bot stays deterministic and its duels replay exactly.

## Add a bot

Two ways:

- **In the app:** open the Developer page, edit the sample bot in the text area, and click “Add bot”. It joins the Arena and Replay bot lists for that page session, and the page also exports and imports full duel logs as JSON.
- **In the source:** add an object like the one above to `game/src/bots.js` and include it in `BUILTIN_BOTS` (it then also races on the leaderboard) or `ALL_BOTS`.

The built-in reference bots are Sprint (lowest valid bid, wins volume), Marge (bids the ceiling, wins margin), Taktik v1/v2 (adaptive to remaining capacity — the two versions are raced on the Versions page), Zufall-fix (seeded pseudo-random) and Waage (midpoint bidder).

---

<sub>Entered on [make.fun](https://make.fun/?ref=6n6dq4n7&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>

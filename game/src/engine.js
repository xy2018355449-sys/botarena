// BotArena engine: sealed-bid delivery-order duels.
//
// The discipline, exactly as the arena rules state it:
//   - A duel has exactly 30 delivery orders. Each order needs 1 to 5
//     capacity units and pays at most 8 to 28 points (its price ceiling).
//   - Each bot starts with 24 capacity units.
//   - On every order both bots see the order size, the price ceiling and
//     their own remaining capacity. Each bot submits one hidden integer
//     bid, or passes.
//   - A bid is valid only if it is above the bot's cost (3 points per
//     capacity unit), not above the price ceiling, and the bot has
//     enough capacity left.
//   - The lowest valid bid wins the order. On equal bids a fixed seat
//     priority decides (seat 0). The winner spends the capacity and
//     earns its own bid minus its cost.
//   - Every order sequence is played twice with the seats swapped. The
//     higher total score wins the duel; equal totals are a draw.
//
// Everything here is deterministic: the same seed and the same two bots
// always produce exactly the same duel log.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const MIN_SIZE = 1;
export const MAX_SIZE = 5;
export const MIN_CEILING = 8;
export const MAX_CEILING = 28;

// mulberry32: a small seeded PRNG with a 32-bit state.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A stable string hash (FNV-1a, 32-bit), used for per-bot random streams
// and for the short duel-log hash shown on the replay screen.
export function hashString(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function shortHash(text) {
  return hashString(text).toString(16).padStart(8, '0');
}

// The 30 orders of a duel, drawn from the seed alone: both legs of a
// duel, and every replay of it, see the identical sequence.
export function generateOrders(seed) {
  const rng = makeRng(hashString(`orders:${seed}`));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      n: i + 1,
      size: MIN_SIZE + Math.floor(rng() * (MAX_SIZE - MIN_SIZE + 1)),
      ceiling: MIN_CEILING + Math.floor(rng() * (MAX_CEILING - MIN_CEILING + 1)),
    });
  }
  return orders;
}

// Why a bid does not count, in the arena's own terms. Returns null when
// the bid is valid.
export function bidProblem(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return 'passed';
  if (!Number.isInteger(bid)) return 'not an integer bid';
  if (capacityLeft < order.size) return 'not enough capacity left';
  const cost = COST_PER_UNIT * order.size;
  if (bid <= cost) return `bid ${bid} is not above cost ${cost}`;
  if (bid > order.ceiling) return `bid ${bid} is above the ceiling ${order.ceiling}`;
  return null;
}

// One leg: seat0 and seat1 play the order sequence once. A bot is any
// object with bid(state, rand) returning an integer bid or null (pass).
// The engine hands each bot its own seeded random stream, so a bot that
// uses it stays deterministic per duel, seat and leg.
export function runLeg(orders, seat0, seat1, seed, legIndex) {
  const bots = [seat0, seat1];
  const rand = bots.map((bot) => makeRng(hashString(`rand:${seed}:${legIndex}:${bot.id}`)));
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const log = [];

  orders.forEach((order, i) => {
    const cost = COST_PER_UNIT * order.size;
    const bids = bots.map((bot, seat) =>
      bot.bid(
        {
          orderIndex: i,
          ordersLeft: orders.length - i,
          size: order.size,
          ceiling: order.ceiling,
          cost,
          capacityLeft: capacity[seat],
          score: score[seat],
        },
        rand[seat],
      ),
    );
    const problems = bids.map((bid, seat) => bidProblem(bid, order, capacity[seat]));
    const valid = problems.map((p) => p === null);

    let winner = null;
    let reason;
    if (valid[0] && valid[1]) {
      if (bids[0] === bids[1]) {
        winner = 0;
        reason = `equal bids ${bids[0]}: seat priority decides`;
      } else {
        winner = bids[0] < bids[1] ? 0 : 1;
        reason = `lowest valid bid ${bids[winner]} wins`;
      }
    } else if (valid[0] || valid[1]) {
      winner = valid[0] ? 0 : 1;
      const loser = 1 - winner;
      reason = `${bots[loser].name} ${problems[loser] === 'passed' ? 'passed' : `bid refused (${problems[loser]})`}`;
    } else {
      reason = `no valid bid (${problems[0]}; ${problems[1]})`;
    }

    if (winner !== null) {
      capacity[winner] -= order.size;
      score[winner] += bids[winner] - cost;
    }
    log.push({
      n: order.n,
      size: order.size,
      ceiling: order.ceiling,
      cost,
      bids: [bids[0] ?? null, bids[1] ?? null],
      problems: [problems[0], problems[1]],
      winner,
      reason,
      capacityAfter: [capacity[0], capacity[1]],
      scoreAfter: [score[0], score[1]],
    });
  });

  return { seats: [seat0.id, seat1.id], log, score, capacityLeft: capacity };
}

// A full duel: the same order sequence twice, seats swapped. Returns
// everything a replay needs, plus the log's short hash.
export function runDuel(seed, botX, botY) {
  const orders = generateOrders(seed);
  const leg1 = runLeg(orders, botX, botY, seed, 1);
  const leg2 = runLeg(orders, botY, botX, seed, 2);
  const totals = {
    [botX.id]: leg1.score[0] + leg2.score[1],
    [botY.id]: leg1.score[1] + leg2.score[0],
  };
  const winner =
    totals[botX.id] === totals[botY.id] ? null : totals[botX.id] > totals[botY.id] ? botX.id : botY.id;
  const duel = {
    kind: 'botarena-duel',
    version: 1,
    seed,
    bots: [botX.id, botY.id],
    orders,
    legs: [leg1, leg2],
    totals,
    winner,
  };
  duel.hash = shortHash(
    JSON.stringify([duel.seed, duel.bots, duel.orders, duel.legs.map((l) => l.log), duel.totals]),
  );
  return duel;
}

// A plain-language explanation of one order, for the replay screen:
// who won, by what margin, and what it earned.
export function explainOrder(entry, seatNames) {
  const [b0, b1] = entry.bids.map((b) => (b === null ? 'pass' : `${b}`));
  const head = `Order ${entry.n}: size ${entry.size}, ceiling ${entry.ceiling}, cost ${entry.cost}. ${seatNames[0]} bid ${b0}, ${seatNames[1]} bid ${b1}.`;
  if (entry.winner === null) return `${head} Nobody takes it — ${entry.reason}.`;
  const w = entry.winner;
  const earned = entry.bids[w] - entry.cost;
  return `${head} ${seatNames[w]} takes it (${entry.reason}) and earns ${entry.bids[w]} − ${entry.cost} = ${earned}.`;
}

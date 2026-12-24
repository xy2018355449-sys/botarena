// The built-in reference bots. Every bot is a plain object with a
// bid(state, rand) function: it receives the visible state of one order
// and returns one integer bid, or null to pass. All five are
// deterministic — Zufall-fix draws only from the seeded stream the
// engine hands it, so its duels replay exactly.
//
// A bot's visible state (see the Developer page for the full contract):
//   { orderIndex, ordersLeft, size, ceiling, cost, capacityLeft, score }

function lowestValid(state) {
  // The cheapest bid the rules allow, or null when none exists.
  if (state.capacityLeft < state.size) return null;
  const bid = state.cost + 1;
  return bid <= state.ceiling ? bid : null;
}

export const Sprint = {
  id: 'sprint',
  name: 'Sprint',
  style: 'Bids the lowest valid price on everything: wins volume, lives on thin margins.',
  bid(state) {
    return lowestValid(state);
  },
};

export const Marge = {
  id: 'marge',
  name: 'Marge',
  style: 'Bids the full ceiling: rarely wins, but every win pays the maximum margin.',
  bid(state) {
    if (state.capacityLeft < state.size) return null;
    return state.ceiling > state.cost ? state.ceiling : null;
  },
};

// Taktik adapts its bid to how scarce its remaining capacity is. Two
// parameter sets ship as versions v1 and v2, so the Versions page can
// race them on identical tasks.
export function makeTaktik(version) {
  const aggression = version === 2 ? 0.85 : 0.5;
  const guardSize = version === 2 ? 4 : 6; // v2 also guards big orders when capacity runs low
  return {
    id: `taktik-v${version}`,
    name: `Taktik v${version}`,
    style:
      version === 2
        ? 'Adaptive, sharper: prices scarce capacity higher and guards big orders late.'
        : 'Adaptive: bids low while capacity is plentiful, higher as it runs scarce.',
    bid(state) {
      const base = lowestValid(state);
      if (base === null) return null;
      if (version === 2 && state.size >= guardSize && state.capacityLeft < 12) return null;
      const expectedNeed = state.ordersLeft * 3; // average order size is 3
      if (state.capacityLeft >= expectedNeed) return base;
      const scarcity = 1 - state.capacityLeft / expectedNeed; // 0 plentiful → 1 scarce
      const lift = Math.round(scarcity * aggression * (state.ceiling - base));
      return Math.min(state.ceiling, base + lift);
    },
  };
}

export const TaktikV1 = makeTaktik(1);
export const TaktikV2 = makeTaktik(2);

export const ZufallFix = {
  id: 'zufall-fix',
  name: 'Zufall-fix',
  style: 'Seeded pseudo-random: passes sometimes, otherwise bids anywhere in the valid range.',
  bid(state, rand) {
    const base = lowestValid(state);
    if (base === null) return null;
    if (rand() < 0.12) return null;
    const span = state.ceiling - base;
    return base + Math.floor(rand() * (span + 1));
  },
};

export const Waage = {
  id: 'waage',
  name: 'Waage',
  style: 'Bids the midpoint between cost and ceiling; sits out oversized orders when capacity is tight.',
  bid(state) {
    if (state.capacityLeft < state.size) return null;
    if (state.size >= 4 && state.capacityLeft < 10) return null;
    const mid = Math.round((state.cost + state.ceiling) / 2);
    return mid > state.cost && mid <= state.ceiling ? mid : null;
  },
};

// The bots that race in the leaderboard: one entry per strategy, with
// Taktik represented by its current version (v2). Both Taktik versions
// stay selectable in the Arena and are raced head-to-head on the
// Versions page.
export const BUILTIN_BOTS = [Sprint, Marge, TaktikV2, ZufallFix, Waage];
export const ALL_BOTS = [Sprint, Marge, TaktikV1, TaktikV2, ZufallFix, Waage];

export function botById(id, extra = []) {
  return [...ALL_BOTS, ...extra].find((b) => b.id === id) ?? null;
}

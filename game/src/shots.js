// Deterministic screenshot scenes. The entry screenshots are taken
// with URLs like index.html?shot=arena&seed=42 — each scene sets up a
// fixed state synchronously, so every capture of it is identical.

export function applyShot(api) {
  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  if (!shot) return;
  const seed = Number(params.get('seed') ?? 42) || 42;
  if (shot === 'arena') {
    api.showTab('arena');
    api.arenaSet('sprint', 'taktik-v2', seed, 60); // the finished duel: verdict shown, log scrolled to the last orders
  } else if (shot === 'replay') {
    api.showTab('replay');
    api.replaySet('marge', 'taktik-v2', seed, 39); // leg 2, order 10: a contested order, won 22 vs 27
  } else if (shot === 'board') {
    api.showTab('board');
  } else if (shot === 'versions') {
    api.showTab('versions');
  }
}

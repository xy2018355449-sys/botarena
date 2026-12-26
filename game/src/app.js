// BotArena app: wires the engine and the reference bots to the five
// screens — Arena (live duel), Replay, Leaderboard, Versions and the
// Developer page. A duel is computed in full the moment it is set up
// (it is deterministic), and the screens simply step through its log.

import {
  START_CAPACITY,
  explainOrder,
  runDuel,
} from './engine.js';
import {
  ALL_BOTS,
  BUILTIN_BOTS,
  Marge,
  Sprint,
  TaktikV1,
  TaktikV2,
  ZufallFix,
  botById,
} from './bots.js';
import { applyShot } from './shots.js';

const $ = (id) => document.getElementById(id);
const customBots = [];
const allBots = () => [...ALL_BOTS, ...customBots];

// ---------- shared helpers ----------

// Flatten a duel's two legs into 60 steps, mapped back to the duel's
// bot X and bot Y (leg 2 swaps the seats), with running totals.
function flattenDuel(duel) {
  const [xId, yId] = duel.bots;
  const steps = [];
  duel.legs.forEach((leg, legIndex) => {
    leg.log.forEach((entry) => {
      const seatOfX = legIndex === 0 ? 0 : 1;
      const seatOfY = 1 - seatOfX;
      steps.push({
        leg: legIndex + 1,
        entry,
        xBid: entry.bids[seatOfX],
        yBid: entry.bids[seatOfY],
        xProblem: entry.problems[seatOfX],
        yProblem: entry.problems[seatOfY],
        winnerId: entry.winner === null ? null : leg.seats[entry.winner],
        xCap: entry.capacityAfter[seatOfX],
        yCap: entry.capacityAfter[seatOfY],
        xScore: legIndex === 0 ? entry.scoreAfter[seatOfX] : steps[29].xScore + entry.scoreAfter[seatOfX],
        yScore: legIndex === 0 ? entry.scoreAfter[seatOfY] : steps[29].yScore + entry.scoreAfter[seatOfY],
      });
    });
  });
  return steps;
}

function botName(id) {
  return botById(id, customBots)?.name ?? id;
}

function fillBotSelect(select, selectedId) {
  select.innerHTML = '';
  for (const bot of allBots()) {
    const opt = document.createElement('option');
    opt.value = bot.id;
    opt.textContent = bot.name;
    if (bot.id === selectedId) opt.selected = true;
    select.appendChild(opt);
  }
}

function showTab(name) {
  document.querySelectorAll('.tabs button').forEach((b) =>
    b.classList.toggle('active', b.dataset.tab === name),
  );
  document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('active', s.id === `tab-${name}`));
  if (name === 'board') renderBoard();
  if (name === 'versions') renderVersions();
}
$('tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-tab]');
  if (btn) showTab(btn.dataset.tab);
});

// ---------- Arena ----------

const arena = { duel: null, steps: [], k: 0, timer: null };

function arenaRun() {
  const a = botById($('arena-a').value, customBots);
  const b = botById($('arena-b').value, customBots);
  const seed = Number($('arena-seed').value) || 0;
  arena.duel = runDuel(seed, a, b);
  arena.steps = flattenDuel(arena.duel);
  arena.k = 0;
  stopPlay();
  $('arena-seed-out').textContent = String(seed);
  $('arena-hash').textContent = arena.duel.hash;
  $('log-a-name').textContent = `${a.name} bid`;
  $('log-b-name').textContent = `${b.name} bid`;
  renderArenaLog();
  renderArena();
}

function stopPlay() {
  if (arena.timer) clearInterval(arena.timer);
  arena.timer = null;
  $('tp-play').textContent = '▶ Play';
}

function renderArena() {
  const duel = arena.duel;
  if (!duel) return;
  const [xId, yId] = duel.bots;
  const k = arena.k;
  const cur = k > 0 ? arena.steps[k - 1] : null;
  const xCap = cur ? cur.xCap : START_CAPACITY;
  const yCap = cur ? cur.yCap : START_CAPACITY;
  const xScore = cur ? cur.xScore : 0;
  const yScore = cur ? cur.yScore : 0;

  const panel = (el, id, cap, score, bid, problem, won) => {
    const bot = botById(id, customBots);
    el.innerHTML = `
      <h2>${bot?.name ?? id}</h2>
      <p class="style">${bot?.style ?? ''}</p>
      <div class="capbar"><i style="width:${(cap / START_CAPACITY) * 100}%"></i></div>
      <div class="bot-stats"><span>Capacity <b>${cap}</b>/24</span><span>Score <b>${score}</b></span></div>
      <div class="bid-box">${bidHtml(bid, problem, won)}</div>`;
  };
  const bidHtml = (bid, problem, won) => {
    if (k === 0) return 'Bid: —';
    if (bid === null || bid === undefined) return `Bid: pass <span class="lost">(${problem ?? 'passed'})</span>`;
    if (problem) return `Bid: ${bid} <span class="lost">refused — ${problem}</span>`;
    return `Bid: <b>${bid}</b> ${won ? '<span class="won">won the order</span>' : '<span class="lost">lost the order</span>'}`;
  };

  panel($('panel-a'), xId, xCap, xScore, cur?.xBid, cur?.xProblem, cur?.winnerId === xId);
  $('panel-a').classList.remove('b');
  panel($('panel-b'), yId, yCap, yScore, cur?.yBid, cur?.yProblem, cur?.winnerId === yId);
  $('panel-b').classList.add('b');

  const oc = $('order-card');
  if (k === 0) {
    oc.innerHTML = `<div class="order-no">Ready</div><div class="order-big">30 orders</div>
      <div class="order-sub">Each order: 1–5 capacity, ceiling 8–28, cost 3 per unit.<br>Lowest valid bid wins. Press ▶ Play or step ▸.</div>
      <span class="leg">Leg 1 of 2 — seats swap for leg 2</span>`;
  } else {
    const e = cur.entry;
    oc.innerHTML = `<div class="order-no">Leg ${cur.leg} · Order ${e.n} of 30</div>
      <div class="order-big">${e.size} units · ceiling ${e.ceiling}</div>
      <div class="order-sub">Cost ${e.cost} (${e.size} × 3) — a bid must be ${e.cost + 1} to ${e.ceiling} to count.</div>
      <span class="leg">${cur.winnerId ? `${botName(cur.winnerId)} takes it: ${e.reason}` : `No winner: ${e.reason}`}</span>`;
  }

  $('tp-progress').textContent =
    k === 0 ? 'At the start. Both bots hold 24 capacity.' : `Revealed ${k} of 60 orders (2 legs × 30).`;
  $('tp-verdict').textContent =
    k === 60
      ? duel.winner === null
        ? `Draw — ${duel.totals[xId]} : ${duel.totals[yId]}`
        : `🏆 ${botName(duel.winner)} wins the duel ${duel.totals[duel.winner]} : ${duel.totals[duel.winner === xId ? yId : xId]}`
      : '';
  document.querySelectorAll('#arena-log tbody tr').forEach((row, i) => {
    row.classList.toggle('current', i === k - 1);
    row.style.opacity = i < k ? '1' : '0.45';
  });
  // Keep the current order's row visible inside the scrolling log.
  if (k > 0) {
    const wrap = document.querySelector('.log-wrap');
    const row = document.querySelectorAll('#arena-log tbody tr')[k - 1];
    if (wrap && row) wrap.scrollTop = Math.max(0, row.offsetTop - wrap.offsetTop - 90);
  }
}

function renderArenaLog() {
  const tbody = document.querySelector('#arena-log tbody');
  tbody.innerHTML = '';
  arena.steps.forEach((s, i) => {
    const e = s.entry;
    const tr = document.createElement('tr');
    const bidCell = (bid, problem) =>
      bid === null ? 'pass' : problem ? `${bid} ✕` : `${bid}`;
    tr.innerHTML = `<td>${i + 1}</td><td>${e.size}</td><td>${e.ceiling}</td><td>${e.cost}</td>
      <td>${bidCell(s.xBid, s.xProblem)}</td><td>${bidCell(s.yBid, s.yProblem)}</td>
      <td>${s.winnerId ? botName(s.winnerId) : '—'}</td><td>${e.reason}</td>
      <td class="num">${s.xScore}–${s.yScore}</td>`;
    tbody.appendChild(tr);
  });
}

$('arena-run').addEventListener('click', arenaRun);
$('tp-step').addEventListener('click', () => { stopPlay(); arena.k = Math.min(60, arena.k + 1); renderArena(); });
$('tp-back').addEventListener('click', () => { stopPlay(); arena.k = Math.max(0, arena.k - 1); renderArena(); });
$('tp-start').addEventListener('click', () => { stopPlay(); arena.k = 0; renderArena(); });
$('tp-end').addEventListener('click', () => { stopPlay(); arena.k = 60; renderArena(); });
$('tp-play').addEventListener('click', () => {
  if (arena.timer) { stopPlay(); return; }
  if (arena.k >= 60) arena.k = 0;
  $('tp-play').textContent = '⏸ Pause';
  arena.timer = setInterval(() => {
    arena.k = Math.min(60, arena.k + 1);
    renderArena();
    if (arena.k >= 60) stopPlay();
  }, 550);
});

// ---------- Replay ----------

const replay = { duel: null, steps: [], at: 0 };

function replayLoad(duel) {
  replay.duel = duel;
  replay.steps = flattenDuel(duel);
  replay.at = 0;
  $('replay-seed-out').textContent = String(duel.seed);
  $('replay-hash').textContent = duel.hash;
  $('rp-slider').max = String(replay.steps.length - 1);
  renderReplay();
}

function renderReplay() {
  const duel = replay.duel;
  if (!duel) return;
  const s = replay.steps[replay.at];
  const e = s.entry;
  const seatNames = s.leg === 1 ? [botName(duel.bots[0]), botName(duel.bots[1])] : [botName(duel.bots[1]), botName(duel.bots[0])];
  $('rp-slider').value = String(replay.at);
  $('rp-progress').textContent = `Step ${replay.at + 1} of 60 · Leg ${s.leg}, order ${e.n}`;
  $('rp-detail').innerHTML =
    `<b>Leg ${s.leg} · Order ${e.n}</b> — size ${e.size}, ceiling ${e.ceiling}, cost ${e.cost}. ` +
    `Capacity after: ${seatNames[0]} ${s.leg === 1 ? s.xCap : s.yCap}, ${seatNames[1]} ${s.leg === 1 ? s.yCap : s.xCap}. ` +
    `Duel score so far: ${botName(duel.bots[0])} ${s.xScore} — ${s.yScore} ${botName(duel.bots[1])}.`;
  $('rp-why').textContent = explainOrder(e, seatNames);
}

$('replay-load').addEventListener('click', () => {
  const a = botById($('replay-a').value, customBots);
  const b = botById($('replay-b').value, customBots);
  replayLoad(runDuel(Number($('replay-seed').value) || 0, a, b));
});
$('rp-step').addEventListener('click', () => { replay.at = Math.min(59, replay.at + 1); renderReplay(); });
$('rp-back').addEventListener('click', () => { replay.at = Math.max(0, replay.at - 1); renderReplay(); });
$('rp-slider').addEventListener('input', () => { replay.at = Number($('rp-slider').value); renderReplay(); });

// ---------- Leaderboard ----------

let boardRendered = false;
function renderBoard() {
  if (boardRendered) return;
  boardRendered = true;
  const seeds = [7, 42, 123];
  const rows = new Map(BUILTIN_BOTS.map((b) => [b.id, { bot: b, p: 0, w: 0, d: 0, l: 0, pts: 0, scored: 0 }]));
  for (let i = 0; i < BUILTIN_BOTS.length; i++) {
    for (let j = i + 1; j < BUILTIN_BOTS.length; j++) {
      for (const seed of seeds) {
        const duel = runDuel(seed, BUILTIN_BOTS[i], BUILTIN_BOTS[j]);
        const ri = rows.get(BUILTIN_BOTS[i].id);
        const rj = rows.get(BUILTIN_BOTS[j].id);
        ri.p++; rj.p++;
        ri.scored += duel.totals[BUILTIN_BOTS[i].id];
        rj.scored += duel.totals[BUILTIN_BOTS[j].id];
        if (duel.winner === null) { ri.d++; rj.d++; ri.pts += 1; rj.pts += 1; }
        else if (duel.winner === BUILTIN_BOTS[i].id) { ri.w++; rj.l++; ri.pts += 3; }
        else { rj.w++; ri.l++; rj.pts += 3; }
      }
    }
  }
  const sorted = [...rows.values()].sort((a, b) => b.pts - a.pts || b.scored / b.p - a.scored / a.p);
  const top = sorted[0];
  $('board-champion').textContent =
    `🏆 League champion: ${top.bot.name} — ${top.pts} league points, ${top.w} wins in ${top.p} duels, ${(top.scored / top.p).toFixed(1)} points scored per duel.`;
  const maxPts = Math.max(...sorted.map((r) => r.pts), 1);
  const tbody = document.querySelector('#board-table tbody');
  tbody.innerHTML = '';
  sorted.forEach((r, i) => {
    const tr = document.createElement('tr');
    if (i === 0) tr.className = 'champion-row';
    tr.innerHTML = `<td>${i + 1}</td><td><b>${r.bot.name}</b></td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td><b>${r.pts}</b> <span class="ptsbar"><i style="width:${(r.pts / maxPts) * 100}%"></i></span></td><td class="num">${(r.scored / r.p).toFixed(1)}</td>`;
    tbody.appendChild(tr);
  });
}

// ---------- Versions ----------

let versionsRendered = false;
function renderVersions() {
  if (versionsRendered) return;
  versionsRendered = true;
  const opponents = [Sprint, Marge, ZufallFix];
  const seeds = [11, 42, 77];
  const tbody = document.querySelector('#versions-table tbody');
  tbody.innerHTML = '';
  let v1Total = 0;
  let v2Total = 0;
  let firstDiff = null;
  const outcome = (duel, id) => (duel.winner === null ? 'draw' : duel.winner === id ? 'win' : 'loss');
  for (const opp of opponents) {
    for (const seed of seeds) {
      const d1 = runDuel(seed, TaktikV1, opp);
      const d2 = runDuel(seed, TaktikV2, opp);
      const s1 = d1.totals[TaktikV1.id];
      const s2 = d2.totals[TaktikV2.id];
      v1Total += s1; v2Total += s2;
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${opp.name}</td><td>${seed}</td><td>${s1}</td><td>${s2}</td>
        <td class="num ${s2 - s1 >= 0 ? 'pos' : 'neg'}">${s2 - s1 >= 0 ? '+' : ''}${s2 - s1}</td>
        <td>${outcome(d1, TaktikV1.id)} → ${outcome(d2, TaktikV2.id)}</td>`;
      tbody.appendChild(tr);
      if (!firstDiff) {
        const f1 = flattenDuel(d1);
        const f2 = flattenDuel(d2);
        const changed = [];
        f1.forEach((s, i) => {
          const t1 = s.xBid; // flattenDuel always maps bot X (here Taktik) to xBid, in both legs
          const t2 = f2[i].xBid;
          const won1 = s.winnerId === TaktikV1.id;
          const won2 = f2[i].winnerId === TaktikV2.id;
          if (t1 !== t2 || won1 !== won2) changed.push({ s, t1, t2, won1, won2 });
        });
        if (changed.length) firstDiff = { opp, seed, changed };
      }
    }
  }
  $('versions-total').textContent =
    `Across all nine duels: Taktik v1 scores ${v1Total}, Taktik v2 scores ${v2Total} — a difference of ${v2Total - v1Total >= 0 ? '+' : ''}${v2Total - v1Total}.`;
  const ct = document.querySelector('#versions-changes tbody');
  ct.innerHTML = '';
  if (firstDiff) {
    document.querySelector('#tab-versions h3').textContent =
      `Orders where the result changed — Taktik vs ${firstDiff.opp.name}, seed ${firstDiff.seed}`;
    const fmt = (bid, won) => (bid === null ? 'pass' : `${bid}`) + (won ? ' · won' : ' · lost');
    firstDiff.changed.slice(0, 12).forEach(({ s, t1, t2, won1, won2 }) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>L${s.leg} · ${s.entry.n}</td><td>${s.entry.size}</td><td>${s.entry.ceiling}</td>
        <td>${fmt(t1, won1)}</td><td>${fmt(t2, won2)}</td>`;
      ct.appendChild(tr);
    });
  }
}

// ---------- Developer ----------

const INTERFACE_TEXT = `// A bot is an object with one function:
{
  id: 'my-bot',            // unique id
  name: 'My Bot',          // shown in the lists
  bid(state, rand) {       // returns an integer bid, or null to pass
    // state = {
    //   orderIndex,   // 0..29
    //   ordersLeft,   // including this order
    //   size,         // capacity units this order needs (1..5)
    //   ceiling,      // highest bid that counts (8..28)
    //   cost,         // 3 * size — a bid must be ABOVE this
    //   capacityLeft, // your remaining capacity (starts at 24)
    //   score,        // your score so far in this leg
    // }
    // rand() is a seeded stream: use it and your bot stays
    // deterministic, so every duel replays exactly.
    if (state.capacityLeft < state.size) return null;
    return state.cost + 2 <= state.ceiling ? state.cost + 2 : null;
  }
}`;

const SAMPLE_BOT = `{
  id: 'hawk',
  name: 'Hawk',
  bid(state, rand) {
    if (state.capacityLeft < state.size) return null;
    const room = state.ceiling - state.cost;
    if (room <= 0) return null;
    // Cheap when plenty of orders remain, greedier near the end.
    const share = state.ordersLeft > 10 ? 0.3 : 0.6;
    return state.cost + Math.max(1, Math.round(room * share));
  }
}`;

$('dev-interface').textContent = INTERFACE_TEXT;
$('dev-code').value = SAMPLE_BOT;

$('dev-add').addEventListener('click', () => {
  try {
    const bot = new Function(`return (${$('dev-code').value})`)();
    if (!bot || typeof bot.bid !== 'function' || !bot.id || !bot.name) {
      throw new Error('a bot needs id, name and a bid(state, rand) function');
    }
    if (botById(bot.id, customBots)) throw new Error(`a bot with id "${bot.id}" already exists`);
    bot.style = bot.style ?? 'Custom bot, added on the Developer page.';
    customBots.push(bot);
    fillBotSelect($('arena-a'), $('arena-a').value);
    fillBotSelect($('arena-b'), $('arena-b').value);
    fillBotSelect($('replay-a'), $('replay-a').value);
    fillBotSelect($('replay-b'), $('replay-b').value);
    $('dev-msg').textContent = `Added "${bot.name}" — it is now in the Arena and Replay lists.`;
  } catch (err) {
    $('dev-msg').textContent = `Could not add that bot: ${err.message}`;
  }
});

$('dev-export').addEventListener('click', () => {
  if (!arena.duel) { $('dev-msg').textContent = 'Run a duel in the Arena first.'; return; }
  const text = JSON.stringify(arena.duel, null, 1);
  $('dev-json').value = text;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = `botarena-duel-seed${arena.duel.seed}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

$('dev-import').addEventListener('click', () => {
  try {
    const duel = JSON.parse($('dev-json').value);
    if (duel.kind !== 'botarena-duel' || !Array.isArray(duel.legs)) throw new Error('not a BotArena duel log');
    replayLoad(duel);
    showTab('replay');
  } catch (err) {
    $('dev-msg').textContent = `Could not import that log: ${err.message}`;
  }
});

// ---------- init ----------

fillBotSelect($('arena-a'), 'sprint');
fillBotSelect($('arena-b'), 'taktik-v2');
fillBotSelect($('replay-a'), 'sprint');
fillBotSelect($('replay-b'), 'taktik-v2');
arenaRun();
replayLoad(arena.duel);

// Hooks for the deterministic screenshot scenes (?shot=...).
window.__botarena = {
  showTab,
  arenaSet(aId, bId, seed, k) {
    fillBotSelect($('arena-a'), aId);
    fillBotSelect($('arena-b'), bId);
    $('arena-seed').value = String(seed);
    arenaRun();
    arena.k = k;
    renderArena();
  },
  replaySet(aId, bId, seed, at) {
    const a = botById(aId, customBots);
    const b = botById(bId, customBots);
    fillBotSelect($('replay-a'), aId);
    fillBotSelect($('replay-b'), bId);
    $('replay-seed').value = String(seed);
    replayLoad(runDuel(seed, a, b));
    replay.at = at;
    renderReplay();
  },
};
applyShot(window.__botarena);

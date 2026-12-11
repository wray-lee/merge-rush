// State machine + run simulation. Pure logic: no DOM, no rendering.
// States: attract -> countdown -> play -> finished|crash -> tagpick -> leaderboard -> attract
import { makeRng, rint } from './rng.js';
import { makeLine } from './pattern.js';
import { botStep } from './bot.js';
import { phaseAt, RUN_MS, SHIP_Y } from './schedule.js';
import {
  applyFix, applyGolden, applyWrongTap, applyShipped, accuracy, rankForScore,
} from './scoring.js';

export const COUNTDOWN_MS = 3000;
export const CRASH_MS = 2500;
export const FINISHED_MS = 6000;
export const TAGPICK_MS = 12000;
export const LEADERBOARD_MS = 15000;
export const MAX_LINES = 12; // pooled-object cap
export const TANGLED_START_MS = 24000;
export const TANGLED_INTERVAL_MS = 15000;
export const TANGLED_WINDOW_MS = 1200;
export const TANGLED_POINTS = 750;
export const TANGLED_STABILITY_COST = 1;
// The 96px tangled row spans about 176.5 field units; the gap accommodates cursor labels.
export const COOP_LINE_HEIGHT = 180;
export const COOP_LINE_GAP = 40;
const SPAWN_Y = -90;
const COOP_SPAWN_DISTANCE = COOP_LINE_HEIGHT + COOP_LINE_GAP;
const COOP_SPAWN_INTERVAL_MULTIPLIER = 1.4;

export function createGame(seed = 0, opts = {}) {
  return {
    seed,
    opts: { mode: opts.mode ?? 'solo', autopilot: !!opts.autopilot },
    rng: makeRng(seed),
    state: 'attract',
    stateMs: 0,
    runMs: 0,
    attractMs: 0,
    demo: false,
    lines: [],
    nextSpawn: [0, 0],
    nextTangled: TANGLED_START_MS,
    nextLineId: 1,
    cursor: { lineId: -1, idx: 0 },
    cursors: [{ lineId: -1, idx: 0 }, { lineId: -1, idx: 0 }],
    pausedFirst: true,
    firstSpawned: false,
    events: [],
    lastPhase: 'warmup',
    _autoAcc: 0,
    score: 0, streak: 0, bestStreak: 0, fixes: 0, taps: 0, shipped: 0,
    refactors: 0, stability: 100, fastestFixMs: null,
  };
}

// One resetRun() for run end, abort and mode select. Rebuilding from the
// same seed makes it idempotent: identical state every time.
export function resetRun(game) {
  return createGame(game.seed, game.opts);
}

export function stats(game) {
  return {
    score: game.score,
    bestStreak: game.bestStreak,
    fixes: game.fixes,
    accuracy: accuracy(game),
    fastestFixMs: game.fastestFixMs,
    rank: rankForScore(game.score),
    refactors: game.refactors,
    shipped: game.shipped,
    stability: game.stability,
  };
}

function setState(game, s) {
  game.state = s;
  game.stateMs = 0;
}

export function startRun(game, { demo = false, mode = game.opts.mode } = {}) {
  const fresh = createGame(game.seed, { ...game.opts, mode });
  // demo runs skip the countdown so attract loops stay tight
  Object.assign(game, fresh, { state: demo ? 'play' : 'countdown', demo });
  return game;
}

export function startHumanOnInput(game) {
  if (game.state !== 'attract' && !game.demo) return false;
  startRun(game);
  return true;
}

export function abortRun(game) {
  Object.assign(game, resetRun(game));
  return game;
}

function toAttract(game) {
  Object.assign(game, resetRun(game));
}

export function panicSkip(game) {
  if (game.state === 'finished') { setState(game, 'tagpick'); return true; }
  if (game.state === 'tagpick') { setState(game, 'leaderboard'); return true; }
  if (game.state === 'leaderboard') { toAttract(game); return true; }
  return false;
}

function remainingGlitches(line) {
  return line.tokens.filter((t) => t.kind === 'glitch' && !t.fixed).length;
}

function reserveLine(game) {
  if (game.lines.length >= MAX_LINES) {
    const oldestCleared = game.lines.findIndex((line) => line.cleared);
    if (oldestCleared < 0) return false;
    game.lines.splice(oldestCleared, 1);
  }
  return true;
}

function coopSpawnClear(game, lane) {
  return game.lines.every((line) => line.dead ||
    (lane !== null && !line.tangled && line.lane !== lane) ||
    line.y - SPAWN_Y >= COOP_SPAWN_DISTANCE);
}

function spawnLine(game, lane, phase) {
  if (!reserveLine(game)) return;
  const first = !game.firstSpawned;
  const length = first ? 5 : phase.lenMin + rint(game.rng, phase.lenMax - phase.lenMin + 1);
  const built = makeLine(game.rng, {
    length,
    doubleChance: phase.doubleChance,
    decoyChance: phase.decoyChance,
    goldenChance: phase.goldenChance,
    first,
  });
  const line = {
    id: game.nextLineId++,
    lane,
    y: SPAWN_Y,
    tokens: built.tokens.map((t) => ({ ...t, fixed: false, flashWrongMs: 0 })),
    glitchIdx: built.glitchIdx,
    goldenIdx: built.goldenIdx,
    spawnedRunMs: game.runMs,
    cleared: false,
    dead: false,
  };
  game.lines.push(line);
  game.firstSpawned = true;
  if (first && game.cursor.lineId < 0) {
    game.cursor = { lineId: line.id, idx: line.glitchIdx[0] ?? 0 };
  }
}

function spawnTangled(game) {
  if (!reserveLine(game)) return false;
  const left = makeLine(game.rng, { length: 5 });
  const right = makeLine(game.rng, { length: 5 });
  const splitIndex = left.tokens.length;
  game.lines.push({
    id: game.nextLineId++, lane: 0, tangled: true, splitIndex,
    y: SPAWN_Y,
    tokens: [...left.tokens, ...right.tokens].map((t) => ({ ...t, fixed: false, flashWrongMs: 0 })),
    glitchIdx: [left.glitchIdx[0], splitIndex + right.glitchIdx[0]],
    goldenIdx: -1,
    spawnedRunMs: game.runMs, tangledFirstAt: null, cleared: false, dead: false,
  });
  return true;
}

function expireTangled(game, line) {
  if (!line.tangled || line.cleared || line.tangledFirstAt === null ||
      game.runMs - line.tangledFirstAt <= TANGLED_WINDOW_MS) return;
  for (const idx of line.glitchIdx) line.tokens[idx].fixed = false;
  line.tangledFirstAt = null;
  if (game.stability > 0) game.stability = Math.max(Number.EPSILON, game.stability - TANGLED_STABILITY_COST);
  game.events.push({ type: 'tangled-miss', lineId: line.id });
}

function fixTangled(game, line, idx) {
  line.tokens[idx].fixed = true;
  game.taps += 1;
  game.pausedFirst = false;
  if (line.tangledFirstAt === null) {
    line.tangledFirstAt = game.runMs;
    return { result: 'fix', gained: 0, mult: 1 };
  }
  line.cleared = true;
  game.score += TANGLED_POINTS;
  game.fixes += 2;
  game.refactors += 1;
  game.streak += 1;
  game.bestStreak = Math.max(game.bestStreak, game.streak);
  const elapsed = Math.max(0, game.runMs - line.spawnedRunMs);
  if (game.fastestFixMs === null || elapsed < game.fastestFixMs) game.fastestFixMs = elapsed;
  game.events.push({ type: 'tangled', gained: TANGLED_POINTS });
  return { result: 'tangled', gained: TANGLED_POINTS };
}

function fixToken(game, line, idx) {
  const tok = line.tokens[idx];
  tok.fixed = true;
  const r = applyFix(game, game.runMs, line.spawnedRunMs);
  game.events.push({ type: 'fix', lane: line.lane, idx, y: line.y, gained: r.gained, mult: r.mult });
  if (remainingGlitches(line) === 0) {
    line.cleared = true;
    game.events.push({ type: 'clear', lane: line.lane, idx, y: line.y });
  }
  game.pausedFirst = false;
  return { result: 'fix', gained: r.gained, mult: r.mult };
}

function crash(game) {
  setState(game, 'crash');
  game.events.push({ type: 'crash' });
}

export function selectToken(game, lineId, idx) {
  if (game.state !== 'play') return { result: 'ignored' };
  const line = game.lines.find((l) => l.id === lineId);
  if (!line || line.dead || line.cleared) return { result: 'ignored' };
  expireTangled(game, line);
  const tok = line.tokens[idx];
  if (!tok || tok.fixed) return { result: 'ignored' };
  if (tok.kind === 'golden') {
    tok.fixed = true;
    const remaining = remainingGlitches(line);
    game.fixes += remaining;
    for (const t of line.tokens) if (t.kind === 'glitch') t.fixed = true;
    const r = applyGolden(game);
    line.cleared = true;
    game.pausedFirst = false;
    game.events.push({ type: 'golden', lane: line.lane, idx, y: line.y, gained: r.gained });
    return { result: 'golden', gained: r.gained };
  }
  if (tok.kind === 'glitch') return line.tangled ? fixTangled(game, line, idx) : fixToken(game, line, idx);
  tok.flashWrongMs = 350;
  const r = applyWrongTap(game);
  game.events.push({ type: 'wrong', lane: line.lane, idx, y: line.y });
  if (game.stability <= 0) crash(game);
  return { result: 'wrong', mult: r.mult };
}

export function directLetter(game, letter) {
  if (game.state !== 'play') return { result: 'ignored' };
  const L = String(letter).toUpperCase();
  const ordered = [...game.lines].filter((l) => !l.dead && !l.cleared).sort((a, b) => b.y - a.y);
  for (const line of ordered) {
    const idx = line.tokens.findIndex((t) => t.kind === 'glitch' && !t.fixed && t.letter.toUpperCase() === L);
    if (idx >= 0) return selectToken(game, line.id, idx);
  }
  return { result: 'ignored' };
}

export function moveCursor(game, dx, dy) {
  const alive = game.lines.filter((l) => !l.dead && !l.cleared);
  if (!alive.length) return;
  let line = alive.find((l) => l.id === game.cursor.lineId) ?? alive[0];
  if (dy !== 0) {
    const same = alive.filter((l) => l.lane === line.lane).sort((a, b) => a.y - b.y);
    const i = Math.max(0, same.findIndex((l) => l.id === line.id));
    const j = Math.min(same.length - 1, Math.max(0, i + dy));
    line = same[j];
    game.cursor = { lineId: line.id, idx: Math.min(game.cursor.idx, line.tokens.length - 1) };
  }
  if (dx !== 0) {
    const idx = Math.min(line.tokens.length - 1, Math.max(0, game.cursor.idx + dx));
    game.cursor = { lineId: line.id, idx };
  } else if (game.cursor.lineId !== line.id) {
    game.cursor = { lineId: line.id, idx: game.cursor.idx };
  }
}

function playerRange(line, player) {
  if (line.tangled) return player === 0 ? [0, line.splitIndex] : [line.splitIndex, line.tokens.length];
  return line.lane === player ? [0, line.tokens.length] : null;
}

function playerLines(game, player) {
  return game.lines.filter((line) => !line.dead && !line.cleared && playerRange(line, player));
}

function refreshPlayerCursors(game) {
  if (game.opts.mode !== 'coop') return;
  for (let player = 0; player < 2; player++) {
    const alive = playerLines(game, player);
    const cursor = game.cursors[player];
    const line = alive.find((l) => l.id === cursor.lineId) ?? alive[0];
    if (!line) { game.cursors[player] = { lineId: -1, idx: 0 }; continue; }
    const [start, end] = playerRange(line, player);
    game.cursors[player] = { lineId: line.id, idx: Math.max(start, Math.min(end - 1, cursor.idx)) };
  }
}

export function moveCursorForPlayer(game, player, dx, dy) {
  if (game.opts.mode !== 'coop' || (player !== 0 && player !== 1)) return;
  const alive = playerLines(game, player).sort((a, b) => a.y - b.y);
  if (!alive.length) { game.cursors[player] = { lineId: -1, idx: 0 }; return; }
  const cursor = game.cursors[player];
  const i = Math.max(0, alive.findIndex((line) => line.id === cursor.lineId));
  const line = alive[Math.max(0, Math.min(alive.length - 1, i + dy))];
  const [start, end] = playerRange(line, player);
  game.cursors[player] = { lineId: line.id, idx: Math.max(start, Math.min(end - 1, cursor.idx + dx)) };
}

export function selectAtCursorForPlayer(game, player) {
  if (game.opts.mode !== 'coop' || (player !== 0 && player !== 1)) return { result: 'ignored' };
  const cursor = game.cursors[player];
  const line = game.lines.find((l) => l.id === cursor.lineId && !l.dead && !l.cleared);
  const range = line && playerRange(line, player);
  if (!range || cursor.idx < range[0] || cursor.idx >= range[1]) return { result: 'ignored' };
  return selectToken(game, cursor.lineId, cursor.idx);
}

export function directLetterForPlayer(game, player, letter) {
  if (game.state !== 'play' || game.opts.mode !== 'coop' || (player !== 0 && player !== 1)) return { result: 'ignored' };
  const L = String(letter).toUpperCase();
  const ordered = playerLines(game, player).sort((a, b) => b.y - a.y);
  for (const line of ordered) {
    const [start, end] = playerRange(line, player);
    for (let idx = start; idx < end; idx++) {
      const token = line.tokens[idx];
      if (token.kind === 'glitch' && !token.fixed && token.letter.toUpperCase() === L) return selectToken(game, line.id, idx);
    }
  }
  return { result: 'ignored' };
}

export function autopilotStep(game) {
  if (game.state !== 'play') return null;
  const ordered = [...game.lines].filter((l) => !l.dead && !l.cleared).sort((a, b) => b.y - a.y);
  for (const line of ordered) {
    const idx = line.tokens.findIndex((t) => t.kind === 'glitch' && !t.fixed);
    if (idx >= 0) return selectToken(game, line.id, idx);
  }
  return null;
}

function shipLine(game, line) {
  const remaining = remainingGlitches(line);
  for (let i = 0; i < remaining; i++) {
    const r = applyShipped(game);
    game.events.push({ type: 'ship', lane: line.lane, y: line.y });
    if (r.crashed) { crash(game); break; }
  }
  line.dead = true;
}

export function update(game, dtMs, { speedScale = 1, autopilot = false, bot = null } = {}) {
  if (dtMs <= 0) return game;
  game.stateMs += dtMs;

  switch (game.state) {
    case 'attract':
      game.attractMs += dtMs;
      break;
    case 'countdown':
      if (game.stateMs >= COUNTDOWN_MS) setState(game, 'play');
      break;
    case 'play': {
      game.runMs += dtMs;
      const tSec = game.runMs / 1000;
      const phase = phaseAt(tSec);
      if (phase.name !== game.lastPhase) {
        game.events.push({ type: 'phase', phase: phase.name, label: phase.label });
        game.lastPhase = phase.name;
      }
      const coop = game.opts.mode === 'coop';
      if (coop && game.runMs >= game.nextTangled && coopSpawnClear(game, null) && spawnTangled(game)) {
        game.nextTangled = game.runMs + TANGLED_INTERVAL_MS;
        const delay = COOP_SPAWN_DISTANCE * 1000 / (phase.speed * (speedScale > 0 ? speedScale : 1));
        game.nextSpawn = game.nextSpawn.map((next) => Math.max(next, game.runMs + delay));
      }
      const lanes = coop ? 2 : phase.lanes;
      for (let lane = 0; lane < lanes; lane++) {
        if (game.runMs >= game.nextSpawn[lane] && (!coop || coopSpawnClear(game, lane))) {
          spawnLine(game, lane, phase);
          game.nextSpawn[lane] = game.runMs + (coop ? phase.spawnInterval * COOP_SPAWN_INTERVAL_MULTIPLIER : phase.spawnInterval);
        }
      }
      const paused = game.pausedFirst && game.lines.length >= 1;
      if (paused && game.lines[0]) game.lines[0].y = 300; // tutorial line rests mid-field
      if (paused && game.opts.mode === 'coop') {
        const secondLane = game.lines.find((line) => line.lane === 1 && !line.dead && !line.cleared);
        if (secondLane) secondLane.y = 300;
      }
      for (const line of game.lines) {
        if (line.dead) continue;
        const speed = paused ? 0 : phase.speed * speedScale / 1000;
        const toGate = line.y >= SHIP_Y ? 0 : speed > 0 ? (SHIP_Y - line.y) / speed : Infinity;
        const shipsBeforeExpiry = line.tangled && line.tangledFirstAt !== null &&
          toGate <= dtMs && game.runMs - dtMs + toGate <= line.tangledFirstAt + TANGLED_WINDOW_MS;
        if (!shipsBeforeExpiry) expireTangled(game, line);
        if (!paused) line.y += (phase.speed * speedScale * dtMs) / 1000;
        for (const t of line.tokens) {
          if (t.flashWrongMs > 0) t.flashWrongMs = Math.max(0, t.flashWrongMs - dtMs);
        }
        if (line.y >= SHIP_Y) shipLine(game, line);
        if (game.state !== 'play') break;
      }
      game.lines = game.lines.filter((l) => !l.dead);
      if (game.state === 'play') {
        if (bot && bot.skill < 1) botStep(bot, game, selectToken);
        else if (bot || autopilot) {
          game._autoAcc += dtMs;
          if (game._autoAcc >= 120) { game._autoAcc = 0; autopilotStep(game); }
        }
      }
      refreshPlayerCursors(game);
      if (game.state === 'play' && game.runMs >= RUN_MS) setState(game, 'finished');
      break;
    }
    case 'crash':
      if (game.stateMs >= CRASH_MS) setState(game, 'finished');
      break;
    case 'finished':
      if (game.stateMs >= FINISHED_MS) setState(game, 'tagpick');
      break;
    case 'tagpick':
      if (game.stateMs >= TAGPICK_MS) setState(game, 'leaderboard');
      break;
    case 'leaderboard':
      if (game.stateMs >= LEADERBOARD_MS) toAttract(game);
      break;
    default:
      break;
  }
  return game;
}

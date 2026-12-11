// MERGE RUSH: Glitch Hunt - M0 solo. Booth shell around pure src/core logic.
// States: attract -> countdown -> play -> finished|crash -> tagpick -> leaderboard -> attract
// ?seed=N deterministic runs Ʈleaderboard Ʈsoak modes for booth/mirror/soak test.
import {
  createGame, update, startRun, abortRun, resetRun, selectToken, directLetter,
  moveCursor, moveCursorForPlayer, selectAtCursorForPlayer, directLetterForPlayer, stats, panicSkip, COUNTDOWN_MS,
} from './core/game.js';
import { createBot } from './core/bot.js';
import { STABILITY_SHIP_COST } from './core/scoring.js';
import { addEntry, dailyTop, dayStamp, PRESET_TAGS } from './core/leaderboard.js';
import { draw, burst, popup, shake, particleCount, clearTransientFx, attractZoneRect, LW, LH } from './render.js';
import { toLogical, hitToken, hitTag, keyToPlayerAction } from './input.js';
import { loadBoard, saveBoard, clearBoard, onBoardChange } from './storage.js';
import { sfx, setMuted, isMuted, unlockAudio } from './audio.js';

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const seed = seedParam === null ? Math.floor(Math.random() * 1e9) : Number(seedParam) || 0;
const isMirror = params.get('leaderboard') === '1';
const isSoak = params.get('soak') === '1';
const defaultMode = params.get('mode') === 'coop' ? 'coop' : 'solo';
const botParam = params.get('bot');
const botSkill = botParam !== null && botParam.trim() !== '' ? Number(botParam) : NaN;
const hasBot = Number.isFinite(botSkill) && botSkill >= 0 && botSkill <= 1;
let bot = null;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const btnFs = document.getElementById('btnFs');
const btnMute = document.getElementById('btnMute');
const mirrorEl = document.getElementById('mirror');
const healthEl = document.getElementById('health');
const hintEl = document.getElementById('hint');

let board = loadBoard();
let game = createGame(seed, { mode: defaultMode });
let hintMode = null;
function syncHint() {
  if (isMirror || hintMode === game.opts.mode) return;
  hintMode = game.opts.mode;
  hintEl.textContent = hintMode === 'coop'
    ? 'P1: WASD + Space · P2: Arrows + Enter · or tap'
    : 'Tap the odd token · Arrows/WASD + Space · or press its letter';
}
syncHint();
const ui = {
  board, daily: null, stats: stats(game), tagIndex: 0,
  savedIdx: -1, saved: false, isNewBest: false,
  muted: false, autopilot: false, confirmReset: false,
};

function refreshDaily() {
  const day = dayStamp();
  ui.daily = dailyTop(board, day, 'solo');
  ui.coopDaily = dailyTop(board, day, 'coop');
}
function modeBoard(mode = game.opts.mode) { return board.filter((entry) => (entry.mode ?? 'solo') === mode); }
refreshDaily();

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(LW * dpr);
  canvas.height = Math.round(LH * dpr);
}
addEventListener('resize', resize);
resize();

// ---- actions (also exposed on window for headless verification)
function onAnyInput(mode = defaultMode) {
  touchIdle();
  unlockAudio();
  if (ui.confirmReset || isSoak) return false;
  return startHuman(mode);
}

function startHuman(mode = defaultMode) {
  if (game.state !== 'attract' && !game.demo) return false;
  startRun(game, { mode });
  syncHint();
  ui.saved = false; ui.savedIdx = -1; ui.isNewBest = false; ui.tagIndex = 0;
  ui.tangledFlash = null;
  savedThisRun = false;
  ui.autopilot = false;
  clearTransientFx();
  sfx.ui();
  return true;
}

function finishRunIfNeeded() {
  if ((game.state === 'finished' || game.state === 'crash') && !ui.statsFrozen) {
    // frozen in onEnter below via state watch
  }
}

let lastState = game.state;
function watchState() {
  if (game.state === lastState) return;
  const prev = lastState; lastState = game.state;
  if (prev === 'play' && game.state === 'finished') clearTransientFx();
  if (game.state === 'tagpick' || game.state === 'leaderboard') clearTransientFx();
  if (game.state === 'finished') {
    ui.stats = stats(game);
    ui.isNewBest = game.score > 0 && game.score > (modeBoard()[0]?.score ?? 0);
    ui.saved = false; ui.savedIdx = -1;
    if (game.demo || isSoak) scheduleEntry();
  }
  if (game.state === 'tagpick') {
    if (!ui.saved && game.demo) saveScore(true);
    else if (!ui.saved && !isSoak) { /* human picks; auto-save on 12s timeout handled by timer */ }
  }
  if (game.state === 'leaderboard' && !ui.saved) saveScore(false);
  if (game.state === 'attract') { game.opts.mode = defaultMode; ui.saved = false; ui.stats = stats(game); }
  if (prev === 'play' && game.state === 'finished') sfx.ui();
}

let savedThisRun = false;
function scheduleEntry() { /* demo/soak: entry saved on leaderboard entry */ }
function saveScore(auto) {
  if (savedThisRun) return;
  savedThisRun = true;
  const tag = PRESET_TAGS[ui.tagIndex] ?? 'SKY';
  const prevBest = modeBoard()[0]?.score ?? 0;
  const entry = { tag, score: game.score, day: dayStamp(), ts: Date.now(), mode: game.opts.mode };
  board = addEntry(board, entry);
  ui.savedIdx = board.indexOf(entry);
  ui.isNewBest = game.score > prevBest;
  saveBoard(board);
  ui.board = board; refreshDaily();
  if (auto) popup(LW / 2, 625, 'AUTO-SAVED · ' + tag, '#ffd94d', true);
}

function toAttractReset() {
  game = resetRun(game);
  game.opts.mode = defaultMode;
  ui.saved = false; savedThisRun = false; ui.savedIdx = -1; ui.autopilot = false; ui.tangledFlash = null;
  ui.stats = stats(game);
}

// ---- idle timers
let lastInputAt = performance.now();
function touchIdle() { lastInputAt = performance.now(); }
let tagpickSaveDone = false;
let nextDemoMode = 'solo';
function idleStep(dtMs) {
  const now = performance.now();
  const idle = now - lastInputAt;
  if (isSoak) return;
  if (game.state === 'attract' && !game.demo && game.attractMs >= 20000) {
    // attract autopilot after 20s idle on title
    startRun(game, { demo: true, mode: nextDemoMode });
    nextDemoMode = nextDemoMode === 'solo' ? 'coop' : 'solo';
    ui.autopilot = true; savedThisRun = false; ui.tangledFlash = null;
    lastInputAt = now;
  }
  if (game.state === 'play' && !game.demo && !hasBot && idle >= 8000) {
    abortRun(game); // no score saved
    toAttractReset();
    popup(LW / 2, 200, 'RUN ABORTED — IDLE', '#ffd94d', true);
    lastInputAt = now;
  }
  if (game.state === 'tagpick' && !savedThisRun) {
    // 12s tag-pick auto-save picks current preset tag
    if (game.stateMs >= 11900) saveScore(true);
  }
  if (game.state === 'leaderboard' && ui.saved === false && savedThisRun === false) saveScore(false);
}

// ---- Esc-hold-to-reset-board on title or demo
let escSince = 0;
function escStep() {
  if (escHeld && (game.state === 'attract' || game.demo)) {
    if (!escSince) escSince = performance.now();
    if (performance.now() - escSince >= 3000) {
      ui.confirmReset = true; escHeld = false; escSince = 0;
    }
  } else escSince = 0;
}

// ---- audio toggle + fullscreen
btnMute.addEventListener('click', () => {
  unlockAudio();
  ui.muted = !ui.muted; setMuted(ui.muted);
  btnMute.textContent = ui.muted ? 'Sound: Off' : 'Sound: On';
  btnMute.setAttribute('aria-pressed', String(ui.muted));
  if (!ui.muted) sfx.ui();
});
btnFs.addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
});

// ---- pointer
let downAt = 0;
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  canvas.focus?.();
  unlockAudio(); touchIdle(); downAt = performance.now();
  const p = toLogical(canvas, e.clientX, e.clientY);
  if (ui.confirmReset) { confirmReset(p); return; }
  if (isSoak) return;
  const zone = game.state === 'attract' && ['solo', 'coop'].find((mode) => {
    const r = attractZoneRect(mode);
    return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  });
  if (onAnyInput(zone || defaultMode)) return;
  if (game.state === 'tagpick') {
    const ti = hitTag(p.x, p.y);
    if (ti >= 0) { ui.tagIndex = ti; saveScore(false); popup(p.x, p.y - 30, PRESET_TAGS[ti] + ' SAVED', '#6ec1ff'); }
    else if (!(p.x > LW / 2 - 220 && p.x < LW / 2 + 220 && p.y > LH - 90)) { /* tap elsewhere: keep picking until timer */ }
    return;
  }
  if (game.state === 'play' && !game.demo) {
    const hit = hitToken(game, p.x, p.y);
    if (hit) {
      if (game.opts.mode === 'coop') game.cursors[hit.player] = { lineId: hit.lineId, idx: hit.idx };
      const r = game.opts.mode === 'coop' ? selectAtCursorForPlayer(game, hit.player) : selectToken(game, hit.lineId, hit.idx);
      afterSelect(r, hit);
    }
    return;
  }
  if (game.state === 'finished' || game.state === 'leaderboard') { panicSkip(game); return; }
});
canvas.addEventListener('pointerup', (e) => { e.preventDefault(); });

function confirmReset(p) {
  const yes = p.x > LW / 2 - 280 && p.x < LW / 2 + 280 && p.y > LH / 2 + 20 && p.y < LH / 2 + 110;
  if (yes) { clearBoard(); board = []; ui.board = board; refreshDaily(); }
  ui.confirmReset = false;
}

// ---- keyboard
let escHeld = false;
addEventListener('keydown', (e) => {
  unlockAudio(); touchIdle();
  const k = e.key;
  if (k === 'Escape') { escHeld = true; if (ui.confirmReset) ui.confirmReset = false; return; }
  if (k === 'm' || k === 'M') { btnMute.click(); return; }
  if (game.demo && onAnyInput(k === '2' ? 'coop' : defaultMode)) { e.preventDefault(); return; }
  if (ui.confirmReset) {
    if (k === 'Enter' || k === ' ') { clearBoard(); board = []; ui.board = board; refreshDaily(); ui.confirmReset = false; }
    return;
  }
  if (isSoak) return;
  if (onAnyInput(k === '2' ? 'coop' : defaultMode)) return;
  if (game.state === 'play' && !game.demo) {
    if (game.opts.mode === 'coop') {
      const action = keyToPlayerAction(k);
      if (action?.action === 'move') moveCursorForPlayer(game, action.player, action.dx, action.dy);
      else if (action?.action === 'select') afterSelect(selectAtCursorForPlayer(game, action.player));
      else if (/^[a-zA-Z]$/.test(k)) afterSelect(directLetterForPlayer(game, 0, k));
      if (action) e.preventDefault();
      return;
    }
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { moveCursor(game, -1, 0); e.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { moveCursor(game, 1, 0); e.preventDefault(); }
    else if (k === 'ArrowUp' || k === 'w' || k === 'W') { moveCursor(game, 0, -1); e.preventDefault(); }
    else if (k === 'ArrowDown' || k === 's' || k === 'S') { moveCursor(game, 0, 1); e.preventDefault(); }
    else if (k === ' ' || k === 'Enter') {
      const r = selectToken(game, game.cursor.lineId, game.cursor.idx);
      if (r.result !== 'ignored') afterSelect(r, game.cursor);
      e.preventDefault();
    } else if (/^[a-zA-Z]$/.test(k)) {
      const r = directLetter(game, k);
      if (r.result !== 'ignored') afterSelect(r, game.cursor);
    }
    return;
  }
  if (game.state === 'tagpick') {
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { ui.tagIndex = (ui.tagIndex + PRESET_TAGS.length - 1) % PRESET_TAGS.length; sfx.ui(); }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { ui.tagIndex = (ui.tagIndex + 1) % PRESET_TAGS.length; sfx.ui(); }
    else if (k === 'Enter' || k === ' ') { saveScore(false); }
    return;
  }
  if (game.state === 'finished' || game.state === 'leaderboard') {
    if (k === 'Enter' || k === ' ' || k === 'Escape') panicSkip(game);
  }
});
addEventListener('keyup', (e) => { if (e.key === 'Escape') escHeld = false; });
addEventListener('blur', () => { escHeld = false; });

// ---- gamepad (polled each frame)
const padPrev = new Map();
function pollGamepad(dtMs) {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  padPrev._acc = (padPrev._acc ?? 0) + dtMs;
  for (const gp of pads) {
    if (!gp) continue;
    const id = gp.index;
    const prev = padPrev.get(id) ?? {};
    const btn = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
    const dpadL = btn(14), dpadR = btn(15), dpadU = btn(12), dpadD = btn(13);
    const aBtn = btn(0), bBtn = btn(1);
    const ax = gp.axes[0] ?? 0, ay = gp.axes[1] ?? 0;
    const buttons = Array.from(gp.buttons, (b) => b.pressed);
    const now2 = performance.now();
    const edge = (name, v) => v && !prev[name];
    padPrev._acc = padPrev._acc; // (repeat handled below via edge + hold timer)
    if (isSoak) { padPrev.set(id, { dpadL, dpadR, dpadU, dpadD, aBtn, bBtn }); continue; }
    const input = buttons.some((pressed, i) => pressed && !prev.buttons?.[i]) ||
      edge('axL', ax < -0.6) || edge('axR', ax > 0.6) || edge('axU', ay < -0.6) || edge('axD', ay > 0.6);
    const started = input && onAnyInput(id === 1 && edge('A', aBtn) ? 'coop' : defaultMode);
    if (started) { /* input starts a run instead of acting in it */ }
    else if (game.state === 'play' && !game.demo) {
      const coop = game.opts.mode === 'coop';
      if (!coop || id === 0 || id === 1) {
        const move = (dx, dy) => coop ? moveCursorForPlayer(game, id, dx, dy) : moveCursor(game, dx, dy);
        const ready = () => (coop ? (prev.lastDir ?? 0) : (padPrev._lastDir ?? 0)) < now2 - 150;
        const moved = (dx, dy) => { move(dx, dy); if (coop) prev.lastDir = now2; else padPrev._lastDir = now2; };
        if (edge('L', dpadL) || (ax < -0.6 && !prev.axL && ready())) moved(-1, 0);
        if (edge('R', dpadR) || (ax > 0.6 && !prev.axR && ready())) moved(1, 0);
        if (edge('U', dpadU) || (ay < -0.6 && !prev.axU && ready())) moved(0, -1);
        if (edge('D', dpadD) || (ay > 0.6 && !prev.axD && ready())) moved(0, 1);
        if (edge('A', aBtn)) {
          const r = coop ? selectAtCursorForPlayer(game, id) : selectToken(game, game.cursor.lineId, game.cursor.idx);
          if (r.result !== 'ignored') afterSelect(r);
        }
        if (edge('B', bBtn)) abortRun(game);
      }
    } else if (game.state === 'tagpick') {
      if (edge('L', dpadL)) ui.tagIndex = (ui.tagIndex + PRESET_TAGS.length - 1) % PRESET_TAGS.length;
      if (edge('R', dpadR)) ui.tagIndex = (ui.tagIndex + 1) % PRESET_TAGS.length;
      if (edge('A', aBtn)) saveScore(false);
    } else if (game.state === 'finished' || game.state === 'leaderboard') {
      if (edge('A', aBtn)) panicSkip(game);
    }
    padPrev.set(id, { buttons, L: dpadL, R: dpadR, U: dpadU, D: dpadD, A: aBtn, B: bBtn, axL: ax < -0.6, axR: ax > 0.6, axU: ay < -0.6, axD: ay > 0.6, lastDir: prev.lastDir });
    void prev;
  }
}

// ---- sound + fx from core events
function drainEvents() {
  const lanesNow = game.runMs >= 20000 ? 2 : 1;
  for (const ev of game.events) {
    const y = ev.y != null ? 92 + (ev.y / 1000) * (LH - 92 - 84) : LH / 2;
    if (ev.type === 'fix') {
      sfx.fix(ev.mult ?? 1);
      if (ev.gained) popup(LW / 2, Math.max(120, y - 50), `+${ev.gained}` + (ev.mult > 1 ? `  x${ev.mult}` : ''), ev.mult >= 3 ? '#ffd94d' : '#bfffd9');
      burst(LW / 2, y, '#7df0c8', 8, 130);
      if (ev.mult >= 2 && game.streak > 0 && game.streak % 5 === 0) popup(LW / 2, 170, `HOT STREAK x${ev.mult}!`, '#ffd94d', true);
    } else if (ev.type === 'golden') {
      sfx.golden(); popup(LW / 2, Math.max(140, y - 60), `REFACTOR +500`, '#ffd94d', true);
      burst(LW / 2, y, '#ffd94d', 18, 220); shake(180);
    } else if (ev.type === 'wrong') { sfx.wrong(); shake(160); popup(LW / 2, Math.max(120, y - 40), 'WRONG', '#ff5a5a'); }
    else if (ev.type === 'ship') { sfx.ship(); shake(220); popup(LW / 2, LH - 110, `BUG SHIPPED -${STABILITY_SHIP_COST}%`, '#ffd94d', true); }
    else if (ev.type === 'crash') { sfx.crash(); shake(500); }
    else if (ev.type === 'phase') { popup(LW / 2, 200, ev.label, ev.phase === 'finalrush' ? '#ffd94d' : '#6ec1ff', true); if (ev.phase === 'finalrush') sfx.count(true); }
    else if (ev.type === 'tangled') { sfx.golden(); popup(LW / 2, LH / 2, 'MERGED! +750', '#ffd94d', true); burst(LW / 2, LH / 2, '#ffd94d', 18, 220); }
    else if (ev.type === 'tangled-miss') ui.tangledFlash = { lineId: ev.lineId, untilRunMs: game.runMs + 350 };
    void lanesNow;
  }
  game.events.length = 0;
}
function afterSelect(r) {
  if (r.result === 'fix') sfx.fix(r.mult);
  else if (r.result === 'golden') sfx.golden();
  else if (r.result === 'wrong') { sfx.wrong(); }
}

// ---- countdown beeps
let lastCountSec = -1;
function countdownBeeps() {
  if (game.state !== 'countdown') { lastCountSec = -1; return; }
  const left = Math.ceil((COUNTDOWN_MS - game.stateMs) / 1000);
  if (left !== lastCountSec && left > 0) { lastCountSec = left; sfx.count(false); }
  if (game.stateMs >= COUNTDOWN_MS - 50 && lastCountSec !== 0) { lastCountSec = 0; sfx.count(true); }
}

// ---- mirror view (?leaderboard=1)
function renderMirror() {
  if (!isMirror) return;
  mirrorEl.hidden = false; canvas.hidden = true;
  hintEl.textContent = 'Mirror leaderboard — updates live via storage events.';
  const paint = (b) => {
    mirrorEl.innerHTML = '<h1>LEADERBOARD</h1>' + ['solo', 'coop'].map((mode) => {
      const entries = b.filter((entry) => (entry.mode ?? 'solo') === mode);
      return `<h2>${mode === 'coop' ? 'CO-OP' : 'SOLO'}</h2>` + (entries.length
        ? '<table><tr><th>#</th><th>Tag</th><th>Score</th></tr>' + entries.map((e, i) => `<tr><td>${i + 1}</td><td>${e.tag}</td><td>${e.score}</td></tr>`).join('') + '</table>'
        : '<p>No scores yet.</p>');
    }).join('');
  };
  paint(board);
  onBoardChange((b) => { board = b; ui.board = b; paint(b); });
}

// ---- soak health readout (?soak=1)
let fpsEMA = 60, frames = 0, soakStart = performance.now();
function soakStep(dtMs) {
  if (!isSoak) return;
  healthEl.hidden = false;
  const inst = dtMs > 0 ? 1000 / dtMs : 0;
  fpsEMA = fpsEMA * 0.9 + inst * 0.1;
  frames++;
  const heap = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1;
  const toks = game.lines.reduce((n, l) => n + l.tokens.length, 0);
  healthEl.textContent =
    `SOAK ${((performance.now() - soakStart) / 1000).toFixed(0)}s frames=${frames}\nfps=${fpsEMA.toFixed(1)}\nlines=${game.lines.length} tokens=${toks} particles=${particleCount()}\nstate=${game.state} score=${game.score} heapMB=${heap}`;
  window.__soak = {
    fps: fpsEMA, frames, lines: game.lines.length, tokens: toks,
    particles: particleCount(), heapMB: heap, state: game.state, score: game.score,
  };
}

// ---- main loop
let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  if (isMirror) return;
  let dt = now - lastT; lastT = now;
  if (dt > 100) dt = 100; // tab-throttle guard; soak measures rAF fps honestly
  if (dt <= 0) dt = 16;

  if (hasBot && game.state === 'attract') {
    startRun(game, { mode: defaultMode });
    bot = createBot(seed, botSkill);
    ui.saved = false; ui.savedIdx = -1; ui.isNewBest = false; ui.tagIndex = 0;
    savedThisRun = false;
  }
  pollGamepad(dt);
  const speedScale = game.demo ? 0.55 : 1;
  update(game, dt, { speedScale, autopilot: game.demo || isSoak || ui.autopilot, bot });
  watchState();
  idleStep(dt);
  syncHint();
  escStep();
  countdownBeeps();
  drainEvents();

  ui.board = board;
  draw(ctx, game, ui, dt);
  soakStep(dt);
}

renderMirror();
if (isSoak) {
  healthEl.hidden = false;
  savedThisRun = false;
  // soak: perpetual autopilot runs
  setInterval(() => {
    if (!hasBot && game.state === 'attract') { startRun(game, { demo: true, mode: defaultMode }); ui.autopilot = true; savedThisRun = false; }
    if ((game.state === 'finished' || game.state === 'crash') && !savedThisRun) { /* saved on leaderboard entry */ }
  }, 500);
}
requestAnimationFrame(frame);

// debug/verification handle (read-only state snapshot)
window.__game = () => ({
  state: game.state, runMs: game.runMs, score: game.score, streak: game.streak,
  stability: game.stability, fixes: game.fixes, taps: game.taps, shipped: game.shipped,
  demo: game.demo, mode: game.opts.mode, lines: game.lines.length,
  tokens: game.lines.map((l) => l.tokens.map((t, i) => ({ i, kind: t.kind, fixed: t.fixed, letter: t.letter }))),
  cursor: { ...game.cursor }, cursors: game.cursors.map((cursor) => ({ ...cursor })), seed,
  board: board.map((e) => ({ ...e })),
});
window.__tapToken = (lineIdx, tokIdx) => {
  const line = game.lines[lineIdx]; if (!line) return null;
  const r = selectToken(game, line.id, tokIdx);
  return r;
};
window.__start = () => { startHuman(); };
window.__soakRead = () => window.__soak ?? null;
canvas.focus?.();

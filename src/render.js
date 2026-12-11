// Canvas 2D rendering. All art is code-drawn vector shapes.
// Palette: dark editor bg, sky-blue + white accents, one warm yellow
// (golden tokens + warnings only). Status is never colour-only: glitches
// always carry a squiggle, jitter and a wrong shape; fixed tokens get a
// check mark; wrong taps get an X.
import { SHIP_Y, FIELD_H } from './core/schedule.js';
import { PRESET_TAGS } from './core/leaderboard.js';
import { comboMultiplier } from './core/scoring.js';
import { TANGLED_WINDOW_MS } from './core/game.js';

export const LW = 1280, LH = 720;
export const COOP_FIELD_TOP = 130, COOP_FIELD_BOTTOM = LH - 84 + 6;
const COL = {
  bg: '#0e1626', panel: '#13203547', chrome: '#16283f',
  sky: '#6ec1ff', white: '#ffffff', dim: '#9db8d2',
  yellow: '#ffd94d', red: '#ff5a5a', green: '#7df0c8',
};

// ---- pooled particles & popups (fixed caps, no per-frame allocation churn)
const PMAX = 140;
const parts = Array.from({ length: PMAX }, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 3, color: '#fff' }));
let pCursor = 0;
export function burst(x, y, color, n = 10, speed = 160) {
  for (let i = 0; i < n; i++) {
    const p = parts[pCursor]; pCursor = (pCursor + 1) % PMAX;
    const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
    p.x = x; p.y = y; p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v - 40;
    p.life = p.max = 380 + Math.random() * 320; p.size = 2 + Math.random() * 3; p.color = color;
  }
}
const pops = [];
export function popup(x, y, text, color = COL.white, big = false) {
  pops.push({ x, y, text, color, big, life: big ? 1400 : 900 });
  if (pops.length > 12) pops.shift();
}
let shakeT = 0;
export function shake(ms = 220) { shakeT = Math.max(shakeT, ms); }

// ---- geometry (shared with input hit-testing)
export function fieldToScreenY(fy) { return 92 + (fy / FIELD_H) * (LH - 92 - 84); }
export function laneRect(lane, lanes) {
  const w = LW / lanes;
  return { x: lane * w + 14, y: 92, w: w - 28, h: LH - 92 - 84 };
}
export function tokenRect(line, idx, lanes, coop = false) {
  let lane = line.lane, n = line.tokens.length, tokenIdx = idx;
  if (line.tangled) {
    const right = idx >= line.splitIndex;
    const start = right ? line.splitIndex : 0;
    const end = right ? line.tokens.length : line.splitIndex;
    lane = right ? 1 : 0; lanes = 2; n = end - start; tokenIdx = idx - start; coop = true;
  }
  const lr = laneRect(lane, lanes);
  const gap = 10;
  const tw = Math.min(92, (lr.w - (coop ? 16 : 0) - gap * (n - 1)) / n);
  const th = 64;
  const total = tw * n + gap * (n - 1);
  const x0 = lr.x + (lr.w - total) / 2;
  return { x: x0 + tokenIdx * (tw + gap), y: fieldToScreenY(line.y), w: tw, h: th };
}

export function attractZoneRect(mode) {
  return mode === 'coop' ? { x: 670, y: 614, w: 420, h: 58 } : { x: 190, y: 614, w: 420, h: 58 };
}

function drawShape(ctx, shape, cx, cy, s, color, filled) {
  ctx.save();
  ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = 4;
  ctx.beginPath();
  if (shape === 'circle') { ctx.arc(cx, cy, s, 0, 7); if (filled) ctx.fill(); else ctx.stroke(); }
  else if (shape === 'ring') {
    ctx.arc(cx, cy, s, 0, 7);
    if (filled) { ctx.fill(); ctx.save(); ctx.fillStyle = '#0e1626'; ctx.beginPath(); ctx.arc(cx, cy, s * 0.5, 0, 7); ctx.fill(); ctx.restore(); }
    else ctx.stroke();
  }
  else if (shape === 'triangle') { ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s, cy + s * 0.8); ctx.lineTo(cx - s, cy + s * 0.8); ctx.closePath(); if (filled) ctx.fill(); else ctx.stroke(); }
  else if (shape === 'square') { ctx.rect(cx - s * 0.85, cy - s * 0.85, s * 1.7, s * 1.7); if (filled) ctx.fill(); else ctx.stroke(); }
  else if (shape === 'diamond') { ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s, cy); ctx.lineTo(cx, cy + s); ctx.lineTo(cx - s, cy); ctx.closePath(); if (filled) ctx.fill(); else ctx.stroke(); }
  else { // cross
    const t = s * 0.38;
    ctx.rect(cx - s, cy - t, s * 2, t * 2); ctx.rect(cx - t, cy - s, t * 2, s * 2);
    if (filled) ctx.fill(); else ctx.stroke();
  }
  ctx.restore();
}

function squiggle(ctx, x, y, w, t) {
  ctx.save(); ctx.strokeStyle = COL.red; ctx.lineWidth = 3; ctx.beginPath();
  const amp = 3, step = 9;
  for (let i = 0; i <= w; i += step) {
    const yy = y + Math.sin(i * 0.9 + t * 0.02) * amp;
    i === 0 ? ctx.moveTo(x + i, yy) : ctx.lineTo(x + i, yy);
  }
  ctx.stroke(); ctx.restore();
}

function fit(ctx) {
  const s = Math.min(ctx.canvas.width / LW, ctx.canvas.height / LH);
  ctx.setTransform(s, 0, 0, s, (ctx.canvas.width - LW * s) / 2, (ctx.canvas.height - LH * s) / 2);
  return s;
}

function drawToken(ctx, tok, r, now, isCursor, cleared) {
  const jx = tok.kind === 'glitch' && !tok.fixed ? Math.sin(now * 0.05 + r.x) * 3 : 0;
  const jy = tok.kind === 'glitch' && !tok.fixed ? Math.cos(now * 0.07 + r.y) * 2 : 0;
  const x = r.x + jx, y = r.y + jy;
  ctx.save();
  // plate
  ctx.fillStyle = cleared ? '#123d36' : (tok.kind === 'golden' ? '#3a2f08' : '#182c47');
  ctx.strokeStyle = cleared ? COL.green : (tok.kind === 'golden' ? COL.yellow : (isCursor ? COL.white : '#33597d'));
  ctx.lineWidth = isCursor ? 4 : 2;
  ctx.beginPath(); ctx.roundRect(x, y, r.w, r.h, 10); ctx.fill(); ctx.stroke();
  if (isCursor) { ctx.strokeStyle = COL.sky; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x - 4, y - 4, r.w + 8, r.h + 8, 12); ctx.stroke(); }

  const cx = x + r.w / 2, hit = tok.kind === 'glitch' && !tok.fixed;
  if (tok.kind !== 'golden') drawShape(ctx, tok.shape, cx, y + 24, 11, hit ? COL.red : tok.color, !hit);
  if (tok.kind === 'golden') {
    drawShape(ctx, 'diamond', cx, y + 24, 13, COL.yellow, true);
    ctx.fillStyle = COL.bg; ctx.font = 'bold 17px ui-monospace, monospace';
    ctx.textAlign = 'center'; ctx.fillText('★', cx, y + 30);
  }
  ctx.fillStyle = tok.fixed ? COL.green : '#eaf4ff';
  ctx.font = 'bold 19px ui-monospace, monospace'; ctx.textAlign = 'center';
  ctx.fillText(tok.letter === '*' ? 'REFACTOR' : tok.letter, cx, y + 56);

  if (hit) squiggle(ctx, x + 6, y + r.h - 6, r.w - 12, now);
  if (tok.fixed && tok.kind !== 'golden') {
    ctx.strokeStyle = COL.green; ctx.lineWidth = 4; ctx.beginPath();
    ctx.moveTo(cx - 12, y + 24); ctx.lineTo(cx - 4, y + 32); ctx.lineTo(cx + 13, y + 14); ctx.stroke();
  }
  if (tok.flashWrongMs > 0) {
    ctx.strokeStyle = COL.red; ctx.lineWidth = 5; ctx.beginPath();
    const m = 10;
    ctx.moveTo(x + m, y + m); ctx.lineTo(x + r.w - m, y + r.h - m);
    ctx.moveTo(x + r.w - m, y + m); ctx.lineTo(x + m, y + r.h - m);
    ctx.stroke();
  }
  ctx.restore();
  tok._rect = { x, y, w: r.w, h: r.h };
}

function stabilityColor(s) {
  if (s > 50) return COL.sky;
  if (s > 25) return COL.yellow;
  return COL.red;
}

function text(ctx, str, x, y, size, color, align = 'left', weight = 'bold') {
  ctx.save(); ctx.font = `${weight} ${size}px system-ui, Segoe UI, Arial, sans-serif`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y); ctx.restore();
}

function modeBoard(board, mode) {
  return (board ?? []).filter((entry) => (entry.mode ?? 'solo') === mode);
}

function playerCursor(ctx, r, player) {
  const color = player === 0 ? COL.sky : COL.green;
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = 4;
  ctx.setLineDash(player === 0 ? [] : [8, 4]);
  ctx.beginPath(); ctx.roundRect(r.x - 5, r.y - 5, r.w + 10, r.h + 10, 12); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#0e1626'; ctx.fillRect(r.x + 3, r.y - 15, 35, 18);
  text(ctx, `P${player + 1}`, r.x + 20, r.y - 6, 14, color, 'center');
  ctx.restore();
}

function drawBoard(ctx, board, highlightIdx = -1, compact = false) {
  if (!board.length) { text(ctx, 'No scores yet. Be the first.', LW / 2, LH / 2, 26, COL.dim, 'center'); return; }
  const rowH = compact ? 34 : 44, y0 = compact ? 250 : 214;
  text(ctx, 'RANK', LW / 2 - 220, y0 - 34, 20, COL.sky, 'left');
  text(ctx, 'TAG', LW / 2 - 120, y0 - 34, 20, COL.sky, 'left');
  text(ctx, 'SCORE', LW / 2 + 220, y0 - 34, 20, COL.sky, 'right');
  board.slice(0, 10).forEach((e, i) => {
    const y = y0 + i * rowH, hot = i === highlightIdx;
    if (hot) { ctx.fillStyle = '#274b73'; ctx.fillRect(LW / 2 - 240, y - rowH / 2 + 4, 480, rowH - 6); }
    text(ctx, `${i + 1}.`, LW / 2 - 220, y, 21, hot ? COL.yellow : COL.white);
    text(ctx, e.tag, LW / 2 - 120, y, 21, hot ? COL.yellow : COL.sky);
    text(ctx, String(e.score), LW / 2 + 220, y, 21, hot ? COL.yellow : COL.white, 'right');
  });
}

export function draw(ctx, game, ui, dtMs) {
  const now = performance.now();
  fit(ctx);
  shakeT = Math.max(0, shakeT - dtMs);
  const shx = shakeT > 0 ? (Math.random() - 0.5) * 8 * (shakeT / 220) : 0;
  const shy = shakeT > 0 ? (Math.random() - 0.5) * 8 * (shakeT / 220) : 0;
  ctx.save(); ctx.translate(shx, shy);

  ctx.fillStyle = COL.bg; ctx.fillRect(-20, -20, LW + 40, LH + 40);
  // editor chrome
  ctx.fillStyle = COL.chrome; ctx.fillRect(0, 0, LW, 44);
  ['#ff5a5a', COL.yellow, COL.green].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(24 + i * 26, 22, 7, 0, 7); ctx.fill(); });
  text(ctx, 'merge-rush — build.glitch.js', 110, 22, 16, COL.dim, 'left', 'normal');
  text(ctx, ui.muted ? 'MUTED (M)' : '', LW - 16, 22, 15, COL.yellow, 'right');

  const playing = game.state === 'play' || game.state === 'countdown' || game.state === 'crash';
  if (playing) drawPlay(ctx, game, ui, now);
  else if (game.state === 'attract') drawAttract(ctx, game, ui, now);
  else if (game.state === 'finished') drawFinished(ctx, game, ui);
  else if (game.state === 'tagpick') drawTagpick(ctx, game, ui);
  else if (game.state === 'leaderboard') drawLeaderboard(ctx, game, ui);

  // particles
  for (const p of parts) {
    if (p.life <= 0) continue;
    p.life -= dtMs; p.x += (p.vx * dtMs) / 1000; p.y += (p.vy * dtMs) / 1000; p.vy += (380 * dtMs) / 1000;
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color; ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
  // popups
  const popupTop = game.opts.mode === 'coop' ? COOP_FIELD_TOP : fieldToScreenY(0);
  if (playing) {
    ctx.save(); ctx.beginPath(); ctx.rect(0, popupTop, LW, LH - popupTop); ctx.clip();
  }
  for (let i = pops.length - 1; i >= 0; i--) {
    const p = pops[i]; p.life -= dtMs; p.y -= dtMs * 0.045;
    if (p.life <= 0) { pops.splice(i, 1); continue; }
    const size = p.big ? 40 : 24;
    const y = playing ? Math.max(p.y, popupTop + size / 2) : p.y;
    ctx.save();
    ctx.font = `bold ${size}px system-ui, Segoe UI, Arial, sans-serif`;
    const width = (ctx.measureText(p.text)?.width ?? p.text.length * size * 0.6) + 16;
    ctx.fillStyle = COL.bg; ctx.fillRect(p.x - width / 2, y - size / 2 - 2, width, size + 4);
    text(ctx, p.text, p.x, y, size, p.color, 'center');
    ctx.restore();
  }
  if (playing) ctx.restore();
  ctx.globalAlpha = 1;

  if (ui.confirmReset) {
    ctx.fillStyle = 'rgba(4,10,20,0.78)'; ctx.fillRect(0, 0, LW, LH);
    ctx.fillStyle = '#16283f'; ctx.strokeStyle = COL.yellow; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(LW / 2 - 280, LH / 2 - 110, 560, 220, 14); ctx.fill(); ctx.stroke();
    text(ctx, 'RESET LEADERBOARD?', LW / 2, LH / 2 - 55, 34, COL.yellow, 'center');
    text(ctx, 'Tap RESET or press Enter to confirm. Esc cancels.', LW / 2, LH / 2 + 5, 20, COL.white, 'center');
    text(ctx, 'Hold Esc 3s on title to reset the board.', LW / 2, LH / 2 + 60, 16, COL.dim, 'center');
  }
  ctx.restore();
}

function drawHud(ctx, game, coop) {
  const remain = Math.max(0, 90 - game.runMs / 1000);
  const mm = String(Math.floor(remain / 60)), ss = String(Math.floor(remain % 60)).padStart(2, '0');
  // HUD
  text(ctx, `SCORE ${game.score}`, 18, 66, 26, COL.white);
  if (!game.demo) {
    const mult = comboMultiplier(game.streak);
    text(ctx, `x${mult} COMBO`, 330, 66, 24, mult > 1 ? COL.yellow : COL.dim);
    text(ctx, `STREAK ${game.streak}`, 520, 66, 20, COL.sky);
  }
  if (coop && !game.demo) text(ctx, '2P CO-OP', 940, 66, 20, COL.green, 'right');
  text(ctx, `${mm}:${ss}`, LW - 18, 66, 30, remain <= 10 ? COL.yellow : COL.white, 'right');
  // stability bar
  const bw = 420, bx = (LW - bw) / 2, by = LH - 34;
  text(ctx, 'BUILD STABILITY', bx, by - 16, 15, COL.dim, 'center');
  ctx.fillStyle = '#0a1526'; ctx.fillRect(bx, by, bw, 16);
  ctx.fillStyle = stabilityColor(game.stability);
  ctx.fillRect(bx, by, (bw * game.stability) / 100, 16);
  ctx.strokeStyle = '#33597d'; ctx.lineWidth = 2; ctx.strokeRect(bx, by, bw, 16);
  if (game.stability <= 25) text(ctx, '! LOW — SHIP BUGS DRAIN THE BUILD !', LW / 2, by - 38, 18, COL.yellow, 'center');
}

function drawPlay(ctx, game, ui, now) {
  const coop = game.opts.mode === 'coop';
  const lanes = coop || game.runMs >= 20000 ? 2 : 1;
  if (!coop) drawHud(ctx, game, coop);

  // ship gate
  const shipY = fieldToScreenY(SHIP_Y);
  ctx.strokeStyle = COL.yellow; ctx.lineWidth = 3; ctx.setLineDash([14, 10]);
  ctx.beginPath(); ctx.moveTo(10, shipY); ctx.lineTo(LW - 10, shipY); ctx.stroke(); ctx.setLineDash([]);
  text(ctx, '▼ SHIP IT ▼', LW - 14, shipY - 14, 17, COL.yellow, 'right');

  // lanes
  for (let l = 0; l < lanes; l++) {
    const lr = laneRect(l, lanes);
    ctx.strokeStyle = '#223d5c'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(lr.x - 6, lr.y - 6, lr.w + 12, lr.h + 12, 12); ctx.stroke();
  }

  ctx.save();
  ctx.beginPath();
  if (coop) ctx.rect(8, COOP_FIELD_TOP, LW - 16, COOP_FIELD_BOTTOM - COOP_FIELD_TOP);
  else for (let l = 0; l < lanes; l++) { const lr = laneRect(l, lanes); ctx.rect(lr.x - 6, lr.y - 6, lr.w + 12, lr.h + 12); }
  ctx.clip();
  for (const line of game.lines) {
    if (coop && line.tangled) {
      const y = fieldToScreenY(line.y), missed = ui.tangledFlash?.lineId === line.id && game.runMs < ui.tangledFlash.untilRunMs;
      ctx.fillStyle = missed ? 'rgba(255,90,90,0.3)' : 'rgba(110,193,255,0.12)';
      ctx.fillRect(14, y, LW - 28, 96);
      ctx.strokeStyle = missed ? COL.red : COL.sky; ctx.lineWidth = missed ? 5 : 2;
      ctx.strokeRect(14, y, LW - 28, 96);
      const countdown = line.tangledFirstAt == null || line.cleared ? '' : ` · ${(Math.max(0, TANGLED_WINDOW_MS - (game.runMs - line.tangledFirstAt)) / 1000).toFixed(1)}s`;
      text(ctx, `MERGE CONFLICT · ${missed ? '✕ MISSED WINDOW' : 'BOTH PLAYERS'}${countdown}`, LW / 2, y + 77, 16, COL.white, 'center');
      text(ctx, 'P1', 42, y + 77, 16, COL.white);
      text(ctx, 'P2', LW - 42, y + 77, 16, COL.white, 'right');
      if (line.tangledFirstAt != null && !line.cleared) {
        const remaining = Math.max(0, Math.min(1, 1 - (game.runMs - line.tangledFirstAt) / TANGLED_WINDOW_MS));
        ctx.fillStyle = '#0a1526'; ctx.fillRect(20, y + 89, LW - 40, 6);
        ctx.fillStyle = COL.yellow; ctx.fillRect(20, y + 89, (LW - 40) * remaining, 6);
      }
    }
    line.tokens.forEach((tok, idx) => {
      const r = tokenRect(line, idx, lanes, coop);
      const isCur = !coop && game.cursor.lineId === line.id && game.cursor.idx === idx && !line.cleared && !ui.autopilot && !game.demo;
      drawToken(ctx, tok, r, now, isCur, line.cleared);
      if (coop && !line.cleared && !ui.autopilot && !game.demo) {
        game.cursors.forEach((cursor, player) => {
          if (cursor.lineId === line.id && cursor.idx === idx) playerCursor(ctx, tok._rect, player);
        });
      }
    });
    if (line.cleared) {
      const lr = laneRect(line.tangled ? 1 : line.lane, lanes);
      if (coop) {
        const r = tokenRect(line, line.tokens.length - 1, lanes, true);
        ctx.fillStyle = '#123d36'; ctx.fillRect(r.x + r.w - 82, r.y + 42, 78, 20);
        text(ctx, '✓ FIXED', r.x + r.w - 6, r.y + 52, 15, COL.green, 'right');
      } else text(ctx, '✓ FIXED', lr.x + lr.w - 8, fieldToScreenY(line.y) - 10, 15, COL.green, 'right');
    }
  }
  ctx.restore();

  if (coop) {
    drawHud(ctx, game, coop);
    text(ctx, 'P1 · WASD + SPACE', 28, 110, 17, COL.sky);
    text(ctx, 'P2 · ARROWS + ENTER', LW - 28, 110, 17, COL.green, 'right');
  }

  if (game.pausedFirst && game.lines.length) {
    const pulse = 1 + Math.sin(now * 0.008) * 0.06;
    ctx.save(); ctx.translate(LW / 2, 150); ctx.scale(pulse, pulse);
    text(ctx, 'TAP THE ODD ONE', 0, 0, 44, COL.yellow, 'center');
    ctx.restore();
    text(ctx, 'One token breaks the pattern. Tap it before it ships.', LW / 2, 196, 21, COL.white, 'center');
  }
  if (game.state === 'countdown') {
    const left = Math.ceil((3000 - game.stateMs) / 1000);
    const label = left > 0 ? String(left) : 'FIX!';
    ctx.fillStyle = 'rgba(4,10,20,0.55)'; ctx.fillRect(0, 0, LW, LH);
    text(ctx, label, LW / 2, LH / 2 - 10, 110, label === 'FIX!' ? COL.yellow : COL.white, 'center');
    text(ctx, coop ? 'Each player fixes their own lane' : 'Spot the token that breaks the pattern', LW / 2, LH / 2 + 80, 24, COL.sky, 'center');
  }
  if (game.state === 'crash') {
    ctx.fillStyle = 'rgba(30,4,4,0.72)'; ctx.fillRect(0, 0, LW, LH);
    text(ctx, 'BUILD CRASHED', LW / 2, LH / 2 - 30, 64, COL.red, 'center');
    text(ctx, `Score so far: ${game.score}`, LW / 2, LH / 2 + 35, 28, COL.white, 'center');
  }
  if (game.runMs >= 80000 && game.state === 'play') {
    text(ctx, 'FINAL RUSH!', LW / 2, 122, 30, COL.yellow, 'center');
  }
  if (game.demo) {
    ctx.fillStyle = 'rgba(10,21,38,0.85)'; ctx.fillRect(LW / 2 - 430, 50, 860, 34);
    text(ctx, 'ATTRACT MODE — PRESS ANY BUTTON OR TAP TO PLAY - 1P SOLO / 2P CO-OP', LW / 2, 67, 19, COL.sky, 'center');
  }
}

function drawAttract(ctx, game, ui, now) {
  // 12s title, then 4s per mode before the 20s demo.
  const phase = game.attractMs % 20000;
  const showBoard = phase >= 12000 && !game.demo;
  if (showBoard) {
    const mode = phase < 16000 || !modeBoard(ui.board, 'coop').length ? 'solo' : 'coop';
    text(ctx, `TOP BUILDERS · ${mode === 'coop' ? 'CO-OP' : 'SOLO'}`, LW / 2, 130, 44, COL.sky, 'center');
    drawBoard(ctx, modeBoard(ui.board, mode), -1, true);
    drawAttractZones(ctx);
    return;
  }
  text(ctx, 'MERGE', LW / 2, 150, 92, COL.white, 'center');
  text(ctx, 'RUSH', LW / 2, 252, 92, COL.sky, 'center');
  text(ctx, 'GLITCH HUNT', LW / 2, 322, 34, COL.yellow, 'center');
  text(ctx, '90 seconds. One runaway build. Spot the token that breaks the pattern.', LW / 2, 392, 23, COL.dim, 'center');
  shapeRow(ctx, now);
  text(ctx, ui.daily ? `SOLO #1 — ${ui.daily.tag} · ${ui.daily.score}` : 'SOLO — No scores yet', LW / 2, 545, 20, COL.sky, 'center');
  text(ctx, ui.coopDaily ? `CO-OP #1 — ${ui.coopDaily.tag} · ${ui.coopDaily.score}` : 'CO-OP — No scores yet', LW / 2, 578, 20, COL.green, 'center');
  drawAttractZones(ctx);
  text(ctx, 'Press 2 for co-op · any other key to play · hold Esc 3s to reset board', LW / 2, LH - 22, 16, COL.dim, 'center');
}

function drawAttractZones(ctx) {
  for (const mode of ['solo', 'coop']) {
    const r = attractZoneRect(mode), color = mode === 'coop' ? COL.green : COL.sky;
    ctx.fillStyle = '#132035'; ctx.strokeStyle = color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 12); ctx.fill(); ctx.stroke();
    text(ctx, mode === 'coop' ? '2P CO-OP' : '1P SOLO', r.x + r.w / 2, r.y + r.h / 2, 27, color, 'center');
  }
}

function shapeRow(ctx, now) {
  const shapes = ['circle', 'triangle', 'square', 'diamond', 'cross', 'ring'];
  shapes.forEach((s, i) => {
    const x = LW / 2 - 250 + i * 100, y = 470 + Math.sin(now * 0.004 + i) * 6;
    drawShape(ctx, s, x, y, 20, COL.sky, true);
  });
}

function statCard(ctx, game, ui) {
  const s = ui.stats;
  const rows = [
    ['FINAL SCORE', String(s.score)],
    ['RANK', s.rank],
    ['BEST STREAK', `${s.bestStreak} fixes`],
    ['BUGS FIXED', String(s.fixes)],
    ['ACCURACY', `${s.accuracy}%`],
    ['FASTEST FIX', s.fastestFixMs == null ? '—' : `${s.fastestFixMs} ms`],
    ['SHIPPED BUGS', String(s.shipped)],
    ['BUILD STABILITY', `${Math.round(s.stability)}%`],
  ];
  ctx.fillStyle = '#132035'; ctx.strokeStyle = COL.sky; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(LW / 2 - 310, 150, 620, 84 + rows.length * 52, 16); ctx.fill(); ctx.stroke();
  rows.forEach(([k, v], i) => {
    const y = 205 + i * 52, hot = i === 0;
    text(ctx, k, LW / 2 - 270, y, hot ? 24 : 20, hot ? COL.sky : COL.dim);
    text(ctx, v, LW / 2 + 270, y, hot ? 34 : 24, hot ? COL.yellow : COL.white, 'right');
  });
  if (ui.isNewBest) text(ctx, '★ NEW BEST SCORE ★', LW / 2, 150 + 84 + rows.length * 52 + 26, 26, COL.yellow, 'center');
}

export function clearTransientFx() { pops.length = 0; shakeT = 0; for (const p of parts) p.life = 0; }

function drawFinished(ctx, game, ui) {
  text(ctx, game.stability > 0 ? 'BUILD SHIPPED!' : 'RUN OVER', LW / 2, 84, 52, game.stability > 0 ? COL.green : COL.red, 'center');
  if (game.opts.mode === 'coop') text(ctx, 'CO-OP', LW / 2, 124, 20, COL.green, 'center');
  statCard(ctx, game, ui);
  const hintY = ui.isNewBest ? LH - 24 : LH - 40;
  text(ctx, 'Press Enter / tap to pick your tag', LW / 2, hintY, 20, COL.dim, 'center');
}

export function tagCellRect(i) {
  const cols = 4, cw = 210, ch = 78;
  const cx = LW / 2 - (cols * cw) / 2 + cw / 2 + (i % cols) * cw;
  const cy = 210 + Math.floor(i / cols) * (ch + 22);
  return { x: cx - cw / 2 + 10, y: cy - ch / 2, w: cw - 20, h: ch, cx, cy };
}

export function particleCount() {
  let n = 0; for (const p of parts) if (p.life > 0) n++;
  return n;
}

function drawTagpick(ctx, game, ui) {
  text(ctx, game.opts.mode === 'coop' ? 'PICK YOUR TEAM TAG · CO-OP' : 'PICK YOUR TAG', LW / 2, 92, 48, COL.sky, 'center');
  text(ctx, `${game.opts.mode === 'coop' ? 'CO-OP' : 'SOLO'} BOARD · Score ${ui.stats.score} — auto-saves soon. Left/right or tap.`, LW / 2, 140, 21, COL.dim, 'center');
  PRESET_TAGS.forEach((tag, i) => {
    const r = tagCellRect(i);
    const sel = i === ui.tagIndex;
    ctx.fillStyle = sel ? '#274b73' : '#132035';
    ctx.strokeStyle = sel ? COL.yellow : '#33597d'; ctx.lineWidth = sel ? 4 : 2;
    ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 12); ctx.fill(); ctx.stroke();
    text(ctx, tag, r.cx, r.cy, sel ? 32 : 25, sel ? COL.yellow : COL.white, 'center');
  });
  const remain = 1 - game.stateMs / 12000;
  ctx.fillStyle = '#0a1526'; ctx.fillRect(LW / 2 - 220, LH - 70, 440, 12);
  ctx.fillStyle = COL.sky; ctx.fillRect(LW / 2 - 220, LH - 70, 440 * Math.max(0, remain), 12);
  text(ctx, 'Enter / tap to save now', LW / 2, LH - 92, 18, COL.dim, 'center');
}

function drawLeaderboard(ctx, game, ui) {
  const mode = game.opts.mode ?? 'solo';
  const board = modeBoard(ui.board, mode);
  const saved = ui.board?.[ui.savedIdx];
  text(ctx, `LEADERBOARD · ${mode === 'coop' ? 'CO-OP' : 'SOLO'}`, LW / 2, 104, 50, COL.sky, 'center');
  text(ctx, 'Top 10 · this machine · no network', LW / 2, 152, 19, COL.dim, 'center');
  drawBoard(ctx, board, saved ? board.indexOf(saved) : -1);
  text(ctx, 'Back to title in ' + Math.max(0, Math.ceil((15000 - game.stateMs) / 1000)) + 's — tap to continue now', LW / 2, LH - 34, 19, COL.dim, 'center');
}

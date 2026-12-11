import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, startRun, update } from '../src/core/game.js';
import { COLORS } from '../src/core/pattern.js';
import { draw, clearTransientFx, popup } from '../src/render.js';

function rgba(color) {
  if (color.startsWith('rgba(')) return color.slice(5, -1).split(',').map(Number);
  const hex = color.slice(1);
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)).concat(full.length === 8 ? parseInt(full.slice(6), 16) / 255 : 1);
}

function over(fg, bg, alpha = 1) {
  const a = fg[3] * alpha;
  return fg.slice(0, 3).map((v, i) => v * a + bg[i] * (1 - a)).concat(1);
}

function contrast(a, b) {
  const luminance = (rgb) => rgb.slice(0, 3).map((v) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// Record actual canvas colours and composite the plates underneath each text anchor.
function canvas() {
  const texts = [], shapes = [], fills = [], stack = [];
  let path = [];
  const background = (x, y) => fills.reduce((bg, f) =>
    x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h ? over(rgba(f.color), bg, f.alpha) : bg, [0, 0, 0, 1]);
  const ctx = new Proxy({
    canvas: { width: 1280, height: 720 }, fillStyle: '#000000', strokeStyle: '#000000', globalAlpha: 1,
    save() { stack.push({ fillStyle: this.fillStyle, strokeStyle: this.strokeStyle, globalAlpha: this.globalAlpha, font: this.font }); },
    restore() { Object.assign(this, stack.pop()); },
    beginPath() { path = []; },
    rect(x, y, w, h) { path.push({ x, y, w, h }); },
    roundRect(x, y, w, h) { path.push({ x, y, w, h }); },
    arc(x, y, r) { path.push({ x: x - r, y: y - r, w: r * 2, h: r * 2 }); },
    moveTo(x, y) { path.push({ x, y, w: 0, h: 0 }); },
    lineTo(x, y) { path.push({ x, y, w: 0, h: 0 }); },
    fillRect(x, y, w, h) { fills.push({ x, y, w, h, color: this.fillStyle, alpha: this.globalAlpha }); },
    fill() {
      if (!path.length) return;
      const x = Math.min(...path.map((p) => p.x)), y = Math.min(...path.map((p) => p.y));
      const right = Math.max(...path.map((p) => p.x + p.w)), bottom = Math.max(...path.map((p) => p.y + p.h));
      if (right > x && bottom > y) this.fillRect(x, y, right - x, bottom - y);
    },
    fillText(value, x, y) {
      if (!value) return;
      const bg = background(x, y);
      texts.push({ value, color: this.fillStyle, bg, alpha: this.globalAlpha, font: this.font });
    },
    stroke() {
      if (!path.length) return;
      const x = path[0].x, y = path[0].y;
      shapes.push({ color: this.strokeStyle, bg: background(x, y), path: path.slice() });
    },
  }, { get(target, prop) { return prop in target ? target[prop] : () => {}; } });
  return { ctx, texts, shapes, fills };
}

function checkTexts(texts) {
  const failures = [];
  for (const t of texts) {
    const size = Number(t.font.match(/(\d+)px/)[1]);
    const min = size >= 24 || (size >= 19 && t.font.startsWith('bold')) ? 3 : 4.5;
    const ratio = contrast(over(rgba(t.color), t.bg, t.alpha), t.bg);
    if (ratio < min) failures.push(`${t.value}: ${t.color} on ${t.bg.slice(0, 3).map((v) => Math.round(v)).join(',')} = ${ratio.toFixed(2)} (< ${min})`);
  }
  assert.deepEqual(failures, []);
}

test('renderer text and token glyphs meet WCAG contrast on their actual plates', () => {
  const all = [];
  const game = createGame(12, { mode: 'coop' });
  startRun(game); game.state = 'play'; update(game, 16); game.pausedFirst = false;
  const line = game.lines[0]; line.y = 300; game.lines = [line];
  const render = (ui = {}) => { const c = canvas(); draw(c.ctx, game, ui, 0); all.push(...c.texts); return c; };
  for (const color of COLORS) {
    line.tokens = [{ kind: 'pattern', shape: 'circle', color, letter: 'A' }];
    for (const cleared of [false, true]) {
      line.cleared = cleared;
      const c = render();
      const plate = c.fills.find((f) => f.w === 92 && f.h === 64);
      const glyph = c.fills.find((f) => f.color === color && f.w === 22 && f.h === 22);
      assert.ok(plate && glyph);
      assert.ok(contrast(rgba(glyph.color), rgba(plate.color)) >= 3, `${color} on ${plate.color}`);
      line.tokens[0].shape = 'ring';
      const ring = render();
      const hole = ring.fills.find((f) => f.w === 11 && f.h === 11);
      assert.ok(hole && contrast(rgba(hole.color), rgba(color)) >= 3, `ring hole on ${color}`);
      line.tokens[0].shape = 'circle';
    }
  }
  line.cleared = false;
  line.tokens = [{ kind: 'glitch', shape: 'circle', color: COLORS[0], letter: 'A' }, { kind: 'golden', shape: 'diamond', letter: '*' }];
  let c = render();
  const plate = c.fills.find((f) => f.color === '#182c47');
  const glitch = c.shapes.find((s) => s.path.length === 1 && s.path[0].w === 22 && s.path[0].h === 22);
  const diamond = c.fills.find((f) => f.w === 26 && f.h === 26);
  const goldenPlate = c.fills.find((f) => f.color === '#3a2f08');
  assert.ok(glitch && contrast(rgba(glitch.color), rgba(plate.color)) >= 3, 'glitch glyph contrasts with its plate');
  assert.ok(diamond && contrast(rgba(diamond.color), rgba(goldenPlate.color)) >= 3, 'golden glyph contrasts with its plate');
  line.cleared = true; line.tokens[0].fixed = true; render();

  line.cleared = false; line.tangled = true; line.splitIndex = 1; line.tangledFirstAt = 0;
  game.runMs = 100;
  render(); render({ tangledFlash: { lineId: line.id, untilRunMs: 200 } });

  const ui = { board: [{ tag: 'ABC', score: 123, mode: 'coop' }], savedIdx: 0, tagIndex: 0,
    stats: { score: 123, rank: 'A', bestStreak: 1, fixes: 1, accuracy: 100, shipped: 0, stability: 100 }, muted: true };
  for (const state of ['attract', 'finished', 'tagpick', 'leaderboard']) {
    game.state = state; game.attractMs = 0; render(ui);
  }
  game.state = 'attract'; game.attractMs = 17000; render(ui);
  game.state = 'leaderboard'; render({ ...ui, savedIdx: -1 }); render({ ...ui, board: [] });
  game.state = 'countdown'; game.lines = []; render(ui);
  game.state = 'crash'; render(ui);
  game.state = 'play'; game.demo = true; render(ui);
  render({ ...ui, confirmReset: true });
  game.opts.mode = 'solo'; game.demo = false; game.lines = [line]; line.tangled = false; line.cleared = true;
  game.pausedFirst = true; game.stability = 10; game.runMs = 85000; render(ui);
  game.opts.mode = 'coop'; game.pausedFirst = false;
  game.demo = false; line.tangled = false; line.tokens = [{ kind: 'pattern', shape: 'circle', color: COLORS[0], letter: 'A' }];
  game.lines = [line];
  for (const color of ['#ffffff', '#ffd94d', '#bfffd9', '#ff5a5a', '#6ec1ff']) {
    for (const dt of [0, 800]) {
      clearTransientFx();
      popup(320, 280 + dt * 0.045, 'NOTICE', color);
      const recorded = canvas(); draw(recorded.ctx, game, ui, dt); all.push(...recorded.texts);
    }
  }
  clearTransientFx();
  assert.ok(all.some((t) => t.value === '★'));
  assert.ok(all.some((t) => t.value.includes('MISSED WINDOW')));
  assert.ok(all.some((t) => t.value === 'ABC'));
  checkTexts(all);
});
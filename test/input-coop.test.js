import test from 'node:test';
import assert from 'node:assert/strict';
import { hitToken, keyToPlayerAction, lanesFor, toClient, toLogical } from '../src/input.js';
import { tokenRect } from '../src/render.js';

const line = (id, lane, extra = {}) => ({
  id, lane, y: 120, tokens: Array.from({ length: 5 }, () => ({})), ...extra,
});
const game = (mode, lines, runMs = 0) => ({ opts: { mode }, lines, runMs });
const center = (r) => [r.x + r.w / 2, r.y + r.h / 2];

test('co-op keyboard actions are mapped to independent zero-based players', () => {
  for (const [key, expected] of [
    ['a', { player: 0, action: 'move', dx: -1, dy: 0 }],
    ['D', { player: 0, action: 'move', dx: 1, dy: 0 }],
    ['w', { player: 0, action: 'move', dx: 0, dy: -1 }],
    ['S', { player: 0, action: 'move', dx: 0, dy: 1 }],
    [' ', { player: 0, action: 'select' }],
    ['ArrowLeft', { player: 1, action: 'move', dx: -1, dy: 0 }],
    ['ArrowRight', { player: 1, action: 'move', dx: 1, dy: 0 }],
    ['ArrowUp', { player: 1, action: 'move', dx: 0, dy: -1 }],
    ['ArrowDown', { player: 1, action: 'move', dx: 0, dy: 1 }],
    ['Enter', { player: 1, action: 'select' }],
    ['NumpadEnter', { player: 1, action: 'select' }],
    ['/', { player: 1, action: 'select' }],
  ]) assert.deepEqual(keyToPlayerAction(key), expected, key);
  for (const key of ['q', 'Escape', 'Space', '', null, undefined]) {
    assert.equal(keyToPlayerAction(key), null);
  }
});

test('co-op always uses two lanes and ordinary hits identify the lane owner', () => {
  const left = line(1, 0), right = line(2, 1);
  const g = game('coop', [left, right]);
  assert.equal(lanesFor(g), 2);
  assert.deepEqual(hitToken(g, ...center(tokenRect(left, 1, 2))), { lineId: 1, idx: 1, player: 0 });
  assert.deepEqual(hitToken(g, ...center(tokenRect(right, 2, 2))), { lineId: 2, idx: 2, player: 1 });
  assert.equal(hitToken(g, -100, -100), null);
});

test('co-op hit testing matches the narrowed rows and excludes clipped areas', () => {
  const wide = line(4, 1, { y: 0, tokens: Array.from({ length: 7 }, () => ({})) });
  const g = game('coop', [wide]);
  const r = tokenRect(wide, 0, 2, true);
  assert.equal(hitToken(g, r.x + 1, 120), null);
  assert.deepEqual(hitToken(g, r.x + 1, 140), { lineId: 4, idx: 0, player: 1 });
  assert.equal(hitToken(g, r.x - 1, 140), null);
});

test('tangled hits use the full field and split ownership at splitIndex', () => {
  const tangled = line(3, 0, { tangled: true, splitIndex: 5, tokens: Array.from({ length: 10 }, () => ({})) });
  const g = game('coop', [tangled]);
  for (const idx of [0, 4, 5, 9]) {
    const r = tokenRect(tangled, idx, 1);
    assert.deepEqual(hitToken(g, ...center(r)), { lineId: 3, idx, player: idx < 5 ? 0 : 1 });
  }
});

test('hits use rendered rectangles, ignore inactive lines, and select the topmost token', () => {
  const left = line(1, 0), right = line(2, 1);
  left.tokens[0]._rect = { x: 900, y: 400, w: 30, h: 30 };
  right.tokens[1]._rect = { x: 900, y: 400, w: 30, h: 30 };
  const g = game('coop', [left, right]);
  assert.deepEqual(hitToken(g, 910, 410), { lineId: 2, idx: 1, player: 1 });
  right.cleared = true;
  assert.deepEqual(hitToken(g, 910, 410), { lineId: 1, idx: 0, player: 0 });
  left.dead = true;
  assert.equal(hitToken(g, 910, 410), null);
});

test('solo hit shape and phase-based geometry remain unchanged', () => {
  const l = line(7, 0);
  const g = game('solo', [l]);
  assert.equal(lanesFor(g), 1);
  assert.deepEqual(hitToken(g, ...center(tokenRect(l, 0, 1))), { lineId: 7, idx: 0 });
  g.runMs = 21000;
  assert.equal(lanesFor(g), 2);
  assert.deepEqual(hitToken(g, ...center(tokenRect(l, 4, 2))), { lineId: 7, idx: 4 });
});

test('client and logical coordinates round-trip with letterboxing', () => {
  const canvas = { width: 1600, height: 1200, getBoundingClientRect: () => ({ left: 40, top: 20, width: 800, height: 600 }) };
  const p = toClient(canvas, 1000, 300);
  assert.deepEqual(toLogical(canvas, p.x, p.y), { x: 1000, y: 300 });
});
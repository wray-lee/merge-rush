import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, startRun, update, selectToken } from '../src/core/game.js';
import { draw } from '../src/render.js';

function recordingContext() {
  const texts = [], strokes = [];
  const ctx = new Proxy({
    canvas: { width: 1280, height: 720 },
    fillText(value, x, y) { texts.push({ value, x, y, color: this.fillStyle }); },
    stroke() { strokes.push(this.strokeStyle); },
  }, {
    get(target, prop) { return prop in target ? target[prop] : () => {}; },
  });
  return { ctx, texts, strokes };
}

test('cleared lines are rendered green with a fixed label', () => {
  const game = createGame(77);
  startRun(game, { demo: true });
  update(game, 16);
  const line = game.lines[0];
  selectToken(game, line.id, line.glitchIdx[0]);
  const { ctx, texts, strokes } = recordingContext();
  draw(ctx, game, { muted: false, autopilot: true }, 16);
  assert.ok(texts.some((t) => t.value === '✓ FIXED' && t.color === '#7df0c8'));
  assert.ok(strokes.includes('#7df0c8'));
});

test('demo banner does not overlap the combo and streak HUD', () => {
  const game = createGame(1);
  startRun(game, { demo: true });
  game.streak = 20;
  const demo = recordingContext();
  draw(demo.ctx, game, { muted: false, autopilot: true }, 16);
  assert.ok(demo.texts.some((t) => t.value.startsWith('ATTRACT MODE')));
  assert.ok(!demo.texts.some((t) => t.value.includes('COMBO') || t.value.startsWith('STREAK')));

  startRun(game);
  game.streak = 20;
  const human = recordingContext();
  draw(human.ctx, game, { muted: false, autopilot: false }, 16);
  assert.ok(human.texts.some((t) => t.value === 'x5 COMBO'));
  assert.ok(human.texts.some((t) => t.value === 'STREAK 20'));
});

test('leaderboard columns separate rank and tag headers in both views', () => {
  const game = createGame(1);
  const ui = { board: [{ tag: 'ABC', score: 12345 }], savedIdx: -1, muted: false };
  for (const state of ['leaderboard', 'attract']) {
    game.state = state;
    game.attractMs = 13000;
    const { ctx, texts } = recordingContext();
    draw(ctx, game, ui, 16);
    const rank = texts.find((t) => t.value === 'RANK');
    const tag = texts.find((t) => t.value === 'TAG');
    const score = texts.find((t) => t.value === 'SCORE');
    assert.ok(tag.x - rank.x >= 90, state);
    assert.ok(score.x > tag.x + 90, state);
    assert.equal(texts.find((t) => t.value === '1.').x, rank.x);
    assert.equal(texts.find((t) => t.value === 'ABC').x, tag.x);
    assert.equal(texts.find((t) => t.value === '12345').x, score.x);
  }
});
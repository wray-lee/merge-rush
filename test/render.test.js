import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, startRun, update, selectToken } from '../src/core/game.js';
import { draw, tokenRect, attractZoneRect } from '../src/render.js';

function recordingContext() {
  const texts = [], strokes = [], strokeRects = [], fillRects = [];
  const ctx = new Proxy({
    canvas: { width: 1280, height: 720 },
    fillText(value, x, y) { texts.push({ value, x, y, color: this.fillStyle }); },
    stroke() { strokes.push(this.strokeStyle); },
    strokeRect(x, y, w, h) { strokeRects.push({ x, y, w, h, color: this.strokeStyle }); },
    fillRect(x, y, w, h) { fillRects.push({ x, y, w, h, color: this.fillStyle }); },
  }, {
    get(target, prop) { return prop in target ? target[prop] : () => {}; },
  });
  return { ctx, texts, strokes, strokeRects, fillRects };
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

test('co-op shows both players and their cursors from the start', () => {
  const game = createGame(12, { mode: 'coop' });
  startRun(game);
  game.state = 'play';
  update(game, 16);
  game.pausedFirst = false;
  game.lines[1].y = 300;
  const { ctx, texts, strokes } = recordingContext();
  draw(ctx, game, { muted: false, autopilot: false }, 16);
  assert.ok(texts.some((t) => t.value === 'P1' && t.x < 640));
  assert.ok(texts.some((t) => t.value === 'P2' && t.x > 640));
  assert.ok(texts.some((t) => t.value.includes('P1') && t.value.includes('WASD')));
  assert.ok(texts.some((t) => t.value.includes('P2') && t.value.includes('ARROWS')));
  assert.ok(strokes.includes('#6ec1ff'));
  assert.ok(strokes.includes('#7df0c8'));
  assert.ok(texts.some((t) => t.value === '2P CO-OP'));
});

test('tangled lines span both lanes, show the countdown, and flash only during the miss interval', () => {
  const game = createGame(21, { mode: 'coop' });
  startRun(game);
  game.state = 'play';
  game.runMs = 24000;
  update(game, 1, { speedScale: 0 });
  const line = game.lines.find((l) => l.tangled);
  line.y = 300;
  game.pausedFirst = false;
  const left = tokenRect(line, 0, 2), right = tokenRect(line, line.splitIndex, 2);
  assert.ok(left.x < 640 && right.x >= 640);
  selectToken(game, line.id, line.glitchIdx[0]);
  let recorded = recordingContext();
  draw(recorded.ctx, game, { tangledFlash: { lineId: line.id, untilRunMs: game.runMs + 200 } }, 16);
  assert.ok(recorded.texts.some((t) => t.value.includes('MERGE CONFLICT')));
  assert.ok(recorded.texts.some((t) => t.value === 'P1' && t.x === 42));
  assert.ok(recorded.texts.some((t) => t.value === 'P2' && t.x === 1238));
  assert.ok(recorded.texts.some((t) => t.value.includes('1.2')));
  assert.ok(recorded.fillRects.some((r) => r.w === 1240 && r.h === 6 && r.color === '#ffd94d'));
  assert.ok(recorded.texts.some((t) => t.value.includes('MISSED')));
  assert.ok(recorded.strokeRects.some((r) => r.x === 14 && r.w === 1252 && r.color === '#ff5a5a'));
  game.runMs += 500;
  recorded = recordingContext();
  draw(recorded.ctx, game, { tangledFlash: { lineId: line.id + 1, untilRunMs: game.runMs + 200 } }, 16);
  assert.ok(recorded.texts.some((t) => t.value.includes('0.7s')));
  assert.ok(recorded.fillRects.some((r) => Math.abs(r.w - 1240 * 7 / 12) < 0.01 && r.h === 6 && r.color === '#ffd94d'));
  assert.ok(!recorded.texts.some((t) => t.value.includes('MISSED')));
  recorded = recordingContext();
  draw(recorded.ctx, game, { tangledFlash: { lineId: line.id, untilRunMs: game.runMs } }, 16);
  assert.ok(!recorded.texts.some((t) => t.value.includes('MISSED')));
});

test('leaderboards isolate modes and retain the saved entry highlight', () => {
  const game = createGame(1, { mode: 'coop' });
  game.state = 'leaderboard';
  const board = [{ tag: 'SOLO', score: 200 }, { tag: 'TEAM', score: 100, mode: 'coop' }];
  const { ctx, texts } = recordingContext();
  draw(ctx, game, { board, savedIdx: 1 }, 16);
  assert.ok(texts.some((t) => t.value.includes('CO-OP')));
  assert.ok(texts.some((t) => t.value === 'TEAM' && t.color === '#ffd94d'));
  assert.ok(!texts.some((t) => t.value === 'SOLO'));
  game.opts.mode = 'solo';
  const solo = recordingContext();
  draw(solo.ctx, game, { board, savedIdx: 0 }, 16);
  assert.ok(solo.texts.some((t) => t.value === 'SOLO' && t.color === '#ffd94d'));
  assert.ok(!solo.texts.some((t) => t.value === 'TEAM'));
});

test('co-op end screens identify the mode and team tag', () => {
  const game = createGame(1, { mode: 'coop' });
  const ui = { stats: { score: 0, rank: 'Junior', bestStreak: 0, fixes: 0, accuracy: 0, fastestFixMs: null, shipped: 0, stability: 100 }, tagIndex: 0 };
  game.state = 'finished';
  let recorded = recordingContext();
  draw(recorded.ctx, game, ui, 16);
  assert.ok(recorded.texts.some((t) => t.value === 'CO-OP'));
  game.state = 'tagpick';
  recorded = recordingContext();
  draw(recorded.ctx, game, ui, 16);
  assert.ok(recorded.texts.some((t) => t.value.includes('TEAM TAG') && t.value.includes('CO-OP')));
  assert.ok(recorded.texts.some((t) => t.value.includes('CO-OP BOARD')));
  game.opts.mode = 'solo';
  recorded = recordingContext();
  draw(recorded.ctx, game, ui, 16);
  assert.ok(recorded.texts.some((t) => t.value.includes('SOLO BOARD')));
});

test('attract presents fixed solo/co-op choices, daily leaders and rotating separate boards', () => {
  const game = createGame(1);
  const ui = { board: [{ tag: 'S', score: 12 }, { tag: 'C', score: 10, mode: 'coop' }], daily: { tag: 'S', score: 12 }, coopDaily: { tag: 'C', score: 10 } };
  assert.deepEqual(attractZoneRect('solo'), { x: 190, y: 614, w: 420, h: 58 });
  assert.deepEqual(attractZoneRect('coop'), { x: 670, y: 614, w: 420, h: 58 });
  let recorded = recordingContext();
  draw(recorded.ctx, game, ui, 16);
  assert.ok(recorded.texts.some((t) => t.value.includes('S · 12')));
  assert.ok(recorded.texts.some((t) => t.value.includes('C · 10')));
  assert.ok(recorded.texts.some((t) => t.value === '1P SOLO'));
  assert.ok(recorded.texts.some((t) => t.value === '2P CO-OP'));
  for (const [ms, visible, hidden] of [[13000, 'S', 'C'], [17000, 'C', 'S']]) {
    game.attractMs = ms;
    recorded = recordingContext();
    draw(recorded.ctx, game, ui, 16);
    assert.ok(recorded.texts.some((t) => t.value === visible));
    assert.ok(!recorded.texts.some((t) => t.value === hidden));
    assert.ok(recorded.texts.some((t) => t.value.includes('CO-OP') && t.y >= 614));
  }
  game.attractMs = 17000;
  recorded = recordingContext();
  draw(recorded.ctx, game, { board: [ui.board[0]] }, 16);
  assert.ok(recorded.texts.some((t) => t.value === 'S'));
});
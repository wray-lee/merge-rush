import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, startRun, update, selectToken, COOP_LINE_HEIGHT, COOP_LINE_GAP } from '../src/core/game.js';
import { PHASES } from '../src/core/schedule.js';
import { draw, tokenRect, laneRect, fieldToScreenY, attractZoneRect, popup, clearTransientFx, COOP_FIELD_TOP, LH } from '../src/render.js';

function recordingContext() {
  const texts = [], strokes = [], strokePaths = [], strokeRects = [], fillRects = [];
  const clips = [], stack = [];
  let clip = null, path = [], dash = [];
  const ctx = new Proxy({
    canvas: { width: 1280, height: 720 },
    save() { stack.push({ clip, dash }); },
    restore() { ({ clip, dash } = stack.pop()); },
    beginPath() { path = []; },
    rect(x, y, w, h) { path.push({ x, y, w, h }); },
    roundRect(x, y, w, h, radius) { path.push({ x, y, w, h, radius }); },
    setLineDash(value) { dash = value.slice(); },
    clip() { clip = path.slice(); clips.push(clip); },
    fillText(value, x, y) { texts.push({ value, x, y, color: this.fillStyle, font: this.font, clip }); },
    stroke() { strokes.push(this.strokeStyle); strokePaths.push({ path: path.slice(), dash: dash.slice(), width: this.lineWidth }); },
    strokeRect(x, y, w, h) { strokeRects.push({ x, y, w, h, color: this.strokeStyle }); },
    fillRect(x, y, w, h) { fillRects.push({ x, y, w, h, color: this.fillStyle }); },
  }, {
    get(target, prop) { return prop in target ? target[prop] : () => {}; },
  });
  return { ctx, texts, strokes, strokePaths, strokeRects, fillRects, clips };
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

test('play popups stay below the HUD and co-op headers throughout their lifetime', () => {
  try {
    for (const mode of ['solo', 'coop']) {
      clearTransientFx();
      const game = createGame(1, { mode });
      startRun(game);
      game.state = 'play';
      popup(640, 120, '+100');
      popup(640, 140, 'REFACTOR +500', '#ffd94d', true);
      const top = mode === 'coop' ? COOP_FIELD_TOP : 92;
      for (const dt of [0, 300, 300, 200]) {
        const { ctx, texts } = recordingContext();
        draw(ctx, game, {}, dt);
        const score = texts.find((t) => t.value === '+100');
        const golden = texts.find((t) => t.value === 'REFACTOR +500');
        assert.ok(score && score.y - 12 >= top, `${mode}: score at ${score?.y}`);
        assert.ok(golden && golden.y - 20 >= top, `${mode}: golden at ${golden?.y}`);
        assert.ok(score.clip.every((r) => r.y >= top));
        assert.ok(golden.clip.every((r) => r.y >= top));
      }
      const expired = recordingContext();
      draw(expired.ctx, game, {}, 100);
      assert.ok(!expired.texts.some((t) => t.value === '+100'));
      assert.ok(expired.texts.some((t) => t.value === 'REFACTOR +500'));
      const finished = recordingContext();
      draw(finished.ctx, game, {}, 500);
      assert.ok(!finished.texts.some((t) => t.value === 'REFACTOR +500'));
    }
  } finally {
    clearTransientFx();
  }
});

test('popups away from the HUD retain their movement, including outside play', () => {
  try {
    const game = createGame(1);
    startRun(game);
    game.state = 'play';
    popup(640, 300, '+100');
    let recorded = recordingContext();
    draw(recorded.ctx, game, {}, 100);
    assert.equal(recorded.texts.find((t) => t.value === '+100').y, 295.5);
    clearTransientFx();
    game.state = 'attract';
    popup(640, 80, 'NOTICE');
    recorded = recordingContext();
    draw(recorded.ctx, game, {}, 100);
    assert.equal(recorded.texts.find((t) => t.value === 'NOTICE').y, 75.5);
  } finally {
    clearTransientFx();
  }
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

test('co-op cursor outlines and labels identify each player without colour', () => {
  const game = createGame(12, { mode: 'coop' });
  startRun(game); game.state = 'play'; update(game, 16); game.pausedFirst = false;
  game.lines.forEach((line) => { line.y = 300; });
  const recorded = recordingContext();
  draw(recorded.ctx, game, { autopilot: false }, 0);
  for (const [player, cursor] of game.cursors.entries()) {
    const line = game.lines.find((candidate) => candidate.id === cursor.lineId);
    const r = line.tokens[cursor.idx]._rect;
    const outline = recorded.strokePaths.find((stroke) => stroke.width === 4 && stroke.path.length === 1 &&
      stroke.path[0].x === r.x - 5 && stroke.path[0].y === r.y - 5 &&
      stroke.path[0].w === r.w + 10 && stroke.path[0].h === r.h + 10 && stroke.path[0].radius === 12);
    assert.ok(outline, `P${player + 1} cursor outline`);
    assert.deepEqual(outline.dash, player === 0 ? [] : [8, 4], `P${player + 1} stroke pattern`);
    assert.ok(recorded.texts.some((t) => t.value === `P${player + 1}` && t.x === r.x + 20 && t.y === r.y - 6),
      `P${player + 1} cursor label`);
  }
});

test('play tokens and text meet minimum booth sizes in solo and co-op', () => {
  try {
    for (const mode of ['solo', 'coop']) {
      const game = createGame(12, { mode });
      startRun(game); game.state = 'play'; update(game, 16); game.pausedFirst = false;
      game.lines.forEach((line) => { line.y = 300; });
      game.lines[0].tokens[0] = { kind: 'golden', shape: 'diamond', letter: '*' };
      const recorded = [];
      const render = (ui = {}) => {
        const c = recordingContext(); draw(c.ctx, game, ui, 0); recorded.push(...c.texts);
        for (const line of game.lines) for (const tok of line.tokens) {
          assert.ok(tok._rect.h * 1080 / LH >= 56, `${mode} token: ${tok._rect.h * 1080 / LH}px`);
        }
      };
      render();
      game.lines[0].cleared = true; render(); game.lines[0].cleared = false;
      if (mode === 'coop') {
        const line = game.lines[0]; line.tangled = true; line.splitIndex = 2; line.tangledFirstAt = 0;
        game.runMs = 100; render({ tangledFlash: { lineId: line.id, untilRunMs: 200 } });
        line.tangled = false;
      }
      game.pausedFirst = true; render(); game.pausedFirst = false;
      game.runMs = 85000; render(); game.demo = true; render(); game.demo = false;
      game.state = 'countdown'; render(); game.state = 'crash'; render(); game.state = 'play';
      popup(640, 300, 'NOTICE'); render(); clearTransientFx();
      assert.ok(recorded.some((t) => t.value === 'REFACTOR'));
      if (mode === 'coop') assert.ok(recorded.some((t) => t.value === 'P1'));
      const small = recorded.filter((t) => Number(t.font.match(/(\d+)px/)[1]) < 15);
      assert.deepEqual(small.map((t) => `${t.value}: ${t.font}`), [], mode);
    }
  } finally {
    clearTransientFx();
  }
});

test('co-op clips scrolling lines below the headers, then draws headers and HUD unclipped', () => {
  const game = createGame(12, { mode: 'coop' });
  startRun(game);
  game.state = 'play';
  update(game, 16);
  game.pausedFirst = false;
  const recorded = recordingContext();
  draw(recorded.ctx, game, { muted: false, autopilot: false }, 16);
  const header = recorded.texts.find((t) => t.value === 'P1 · WASD + SPACE');
  const hud = recorded.texts.find((t) => t.value.startsWith('SCORE '));
  const token = recorded.texts.find((t) => t.value === game.lines[0].tokens[0].letter);
  assert.ok(token.clip);
  assert.ok(token.clip.every((r) => r.y >= header.y + 10));
  assert.equal(header.clip, null);
  assert.equal(hud.clip, null);
  assert.ok(recorded.texts.indexOf(header) > recorded.texts.indexOf(token));
  assert.ok(recorded.texts.indexOf(hud) > recorded.texts.indexOf(token));
});

test('co-op status labels stay within their own line areas', () => {
  const game = createGame(21, { mode: 'coop' });
  startRun(game);
  game.state = 'play';
  update(game, 1, { speedScale: 0 });
  game.pausedFirst = false;
  game.lines.forEach((line) => { line.y = 300; });
  game.nextSpawn = [Infinity, Infinity];
  game.runMs = 24000;
  update(game, 1, { speedScale: 0 });
  const line = game.lines.find((l) => !l.tangled && l.lane === 1);
  const tangled = game.lines.find((l) => l.tangled);
  game.lines.filter((l) => !l.tangled).forEach((l) => { l.y = 100; });
  tangled.y = 300; line.cleared = true;
  const { ctx, texts } = recordingContext();
  draw(ctx, game, { muted: false, autopilot: true }, 16);
  const fixed = texts.find((t) => t.value === '✓ FIXED');
  const conflict = texts.find((t) => t.value.includes('MERGE CONFLICT'));
  assert.ok(fixed.y >= fieldToScreenY(line.y) && fixed.y <= fieldToScreenY(line.y) + 64);
  assert.ok(fixed.x > laneRect(1, 2).x && fixed.x <= laneRect(1, 2).x + laneRect(1, 2).w);
  assert.ok(conflict.y >= fieldToScreenY(tangled.y) && conflict.y <= fieldToScreenY(tangled.y) + 96);
});

test('widest phase and tangled token rows fit inside both co-op lanes with 8px margins', () => {
  const length = Math.max(...PHASES.map((phase) => phase.lenMax));
  for (const lane of [0, 1]) {
    const normal = { lane, y: 0, tokens: Array(length).fill({}) };
    const tangled = { lane: 0, y: 0, tangled: true, splitIndex: length, tokens: Array(length * 2).fill({}) };
    for (const [line, start] of [[normal, 0], [tangled, lane * length]]) {
      const first = tokenRect(line, start, 2, true);
      const last = tokenRect(line, start + length - 1, 2, true);
      const lr = laneRect(lane, 2);
      assert.ok(first.x >= lr.x + 8 - 1e-9, `${lane}: left`);
      assert.ok(last.x + last.w <= lr.x + lr.w - 8 + 1e-9, `${lane}: right`);
    }
  }
});

test('tangled lines span both lanes, show the countdown, and flash only during the miss interval', () => {
  const game = createGame(21, { mode: 'coop' });
  startRun(game);
  game.state = 'play';
  game.nextSpawn = [Infinity, Infinity];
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
  const box = recorded.strokeRects.find((r) => r.x === 14 && r.w === 1252 && r.color === '#ff5a5a');
  assert.ok(box);
  assert.ok(fieldToScreenY(COOP_LINE_HEIGHT) - fieldToScreenY(0) >= box.h);
  assert.ok(fieldToScreenY(COOP_LINE_HEIGHT + COOP_LINE_GAP) - fieldToScreenY(0) >= box.h + 20);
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
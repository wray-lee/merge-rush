import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../src/core/rng.js';
import { makeLine } from '../src/core/pattern.js';
import { phaseAt, PHASES, SHIP_Y } from '../src/core/schedule.js';
import {
  comboMultiplier, applyFix, applyGolden, applyWrongTap, applyShipped, rankForScore,
  STABILITY_MAX, STABILITY_SHIP_COST,
} from '../src/core/scoring.js';
import {
  createGame, resetRun, startRun, update, selectToken, directLetter, moveCursor, autopilotStep, stats, MAX_LINES,
} from '../src/core/game.js';
import * as gameCore from '../src/core/game.js';
import { addEntry, parseBoard, dailyTop, PRESET_TAGS } from '../src/core/leaderboard.js';
import { hitToken } from '../src/input.js';
import { tokenRect } from '../src/render.js';

function blankState() {
  return {
    score: 0, streak: 0, bestStreak: 0, fixes: 0, taps: 0, shipped: 0,
    refactors: 0, stability: STABILITY_MAX, fastestFixMs: null,
  };
}

test('each line has exactly one corrupted token unless double-glitch', () => {
  const rng = makeRng(42);
  for (let i = 0; i < 600; i++) {
    const line = makeLine(rng, { length: 6, doubleChance: 0.3, decoyChance: 0.5, goldenChance: 0.2 });
    const glitches = line.tokens.filter((t) => t.kind === 'glitch').length;
    assert.ok(glitches === 1 || glitches === 2, `glitch count ${glitches}`);
    assert.equal(glitches, line.glitchIdx.length);
    // corrupted token differs from the pattern token at that slot
    for (const gi of line.glitchIdx) {
      assert.notEqual(line.tokens[gi].shape, line.pattern[gi].shape);
    }
  }
});

test('first line is always single-glitch length 5', () => {
  const rng = makeRng(7);
  for (let i = 0; i < 200; i++) {
    const line = makeLine(rng, { length: 5, doubleChance: 1, decoyChance: 1, goldenChance: 1, first: true });
    assert.equal(line.tokens.filter((t) => t.kind === 'glitch').length, 1);
    assert.equal(line.tokens.length, 5);
  }
});

test('decoys never break the pattern', () => {
  const rng = makeRng(123);
  let sawDecoy = false;
  for (let i = 0; i < 1000; i++) {
    const line = makeLine(rng, { length: 7, decoyChance: 1 });
    line.tokens.forEach((t, j) => {
      if (t.kind === 'decoy') {
        sawDecoy = true;
        assert.equal(t.shape, line.pattern[j].shape);
        assert.equal(t.letter, line.pattern[j].letter);
      }
    });
  }
  assert.ok(sawDecoy);
});

test('pattern tokens never break the repeating pattern', () => {
  const rng = makeRng(99);
  for (let i = 0; i < 500; i++) {
    const line = makeLine(rng, { length: 7, decoyChance: 0, goldenChance: 0 });
    line.tokens.forEach((t, j) => {
      if (t.kind === 'pattern') {
        assert.equal(t.shape, line.pattern[j].shape);
        assert.equal(t.letter, line.pattern[j].letter);
      }
    });
    // after removing the glitch, the rest must be a clean repeating pattern
    const clean = line.tokens.filter((t) => t.kind === 'pattern');
    assert.ok(new Set(clean.map((t) => t.shape)).size <= 2);
  }
});

test('combo multiplier rises every 5 and caps at x5', () => {
  assert.equal(comboMultiplier(0), 1);
  assert.equal(comboMultiplier(4), 1);
  assert.equal(comboMultiplier(5), 2);
  assert.equal(comboMultiplier(9), 2);
  assert.equal(comboMultiplier(10), 3);
  assert.equal(comboMultiplier(15), 4);
  assert.equal(comboMultiplier(20), 5);
  assert.equal(comboMultiplier(99), 5);
});

test('fix scoring, wrong tap and shipped-bug maths', () => {
  const s = blankState();
  for (let i = 0; i < 5; i++) applyFix(s, 1000 + i * 100, i * 100);
  assert.equal(s.streak, 5);
  assert.equal(s.fixes, 5);
  assert.equal(s.score, 100 * 5); // first five all at x1 (streak evaluated pre-increment)
  const r = applyFix(s, 1200, 200);
  assert.equal(r.mult, 2);
  assert.equal(s.score, 700);
  assert.equal(s.fastestFixMs, 1000); // every fix above took 1000ms

  applyWrongTap(s);
  assert.equal(s.streak, 0);
  assert.equal(s.stability, 98.5);

  const before = s.stability;
  const out = applyShipped(s);
  assert.equal(s.stability, before - STABILITY_SHIP_COST);
  assert.equal(out.crashed, false);

  const s2 = blankState();
  s2.stability = STABILITY_SHIP_COST;
  assert.equal(applyShipped(s2).crashed, true);
  assert.equal(s2.stability, 0);

  const s3 = blankState();
  const g = applyGolden(s3);
  assert.equal(g.gained, 500);
  assert.equal(s3.refactors, 1);
});

test('rank titles span Junior Debugger to Merge Legend', () => {
  assert.equal(rankForScore(0), 'Junior Debugger');
  assert.equal(rankForScore(100000), 'Merge Legend');
  let last = -1;
  for (const score of [0, 1600, 4100, 8100, 13100, 20100, 30100]) {
    const idx = ['Junior Debugger', 'Syntax Sleuth', 'Bug Hunter', 'Refactor Ranger', 'Merge Captain', 'Code Guardian', 'Merge Legend'].indexOf(rankForScore(score));
    assert.ok(idx > last, `${score} rank order`);
    last = idx;
  }
});

test('resetRun is idempotent and identical for a given seed', () => {
  const a = createGame(31337);
  startRun(a);
  for (let t = 0; t < 120; t++) update(a, 16);
  const b = resetRun(a);
  const c = resetRun(a);
  const strip = (g) => JSON.stringify({ ...g, rng: undefined, events: undefined });
  assert.equal(strip(b), strip(c));
  // running the same seed through the same steps yields identical scoring
  const run = (seed) => {
    const g = createGame(seed);
    startRun(g);
    for (let t = 0; t < 3000; t++) update(g, 16, { autopilot: true });
    const s = stats(g);
    return { state: g.state, score: s.score, fixes: s.fixes, shipped: s.shipped };
  };
  assert.deepEqual(run(555), run(555));
});

test('input starts a fresh human run from attract or any demo state', () => {
  for (const state of ['attract', 'countdown', 'play', 'finished', 'leaderboard']) {
    const g = createGame(31337);
    startRun(g, { demo: true });
    g.state = state;
    g.score = 1234; g.runMs = 5000; g.streak = 4;
    g.lines.push({ id: 99 });
    assert.equal(gameCore.startHumanOnInput(g), true, state);
    assert.equal(g.state, 'countdown');
    assert.equal(g.demo, false);
    assert.equal(g.score, 0);
    assert.equal(g.runMs, 0);
    assert.equal(g.streak, 0);
    assert.deepEqual(g.lines, []);
    assert.equal(g.seed, 31337);
  }
  const g = createGame(1);
  assert.equal(gameCore.startHumanOnInput(g), true);
  assert.equal(g.state, 'countdown');
  g.score = 100;
  assert.equal(gameCore.startHumanOnInput(g), false);
  g.state = 'play';
  assert.equal(gameCore.startHumanOnInput(g), false);
  assert.equal(g.score, 100);
});

test('spawn schedule matches the phases', () => {
  assert.equal(phaseAt(0).name, 'warmup');
  assert.equal(phaseAt(19.9).name, 'warmup');
  assert.equal(phaseAt(20).name, 'escalation');
  assert.equal(phaseAt(50).name, 'crunch');
  assert.equal(phaseAt(80).name, 'finalrush');
  assert.equal(phaseAt(90).name, 'finalrush');
  const [warm, esc, crunch] = PHASES;
  assert.equal(warm.lanes, 1);
  assert.equal(esc.lanes, 2);
  assert.ok(crunch.speed > esc.speed * 1.3, 'crunch ~40% faster');
  assert.ok(crunch.doubleChance > 0);
  assert.ok(PHASES[3].speed > crunch.speed);

  // in-sim: warm-up keeps one lane only
  const g = createGame(11);
  startRun(g);
  let maxLanesSeen = 0;
  for (let t = 0; t < 3000; t++) {
    update(g, 16, { autopilot: true });
    if (g.state === 'play' && g.runMs < 20000) {
      for (const l of g.lines) maxLanesSeen = Math.max(maxLanesSeen, l.lane + 1);
    }
    if (g.state !== 'countdown' && g.state !== 'play') break;
  }
  assert.equal(maxLanesSeen, 1);
});

test('a shipped bug costs stability and crash ends the run early', () => {
  const g = createGame(2024);
  startRun(g);
  while (!g.lines.length) update(g, 100);
  selectToken(g, g.lines[0].id, g.lines[0].glitchIdx[0]);
  // After the tutorial, let every subsequent glitch ship.
  let guard = 0;
  while (guard++ < 1000) {
    update(g, 100);
    if (g.state === 'finished' || g.state === 'crash') break;
  }
  assert.ok(g.shipped > 0);
  assert.equal(g.state, 'crash');
  assert.equal(g.stability, 0);
  assert.ok(g.runMs < 90000);
});

test('direct letter hit fixes the matching glitch only', () => {
  const g = createGame(77);
  startRun(g);
  for (let t = 0; t < 400 && !g.lines.length; t++) update(g, 16);
  assert.ok(g.lines.length >= 1);
  const line = g.lines[0];
  const gi = line.glitchIdx[0];
  const letter = line.tokens[gi].letter;
  const res = directLetter(g, letter);
  assert.equal(res.result, 'fix');
  assert.equal(g.fixes >= 1, true);
});

test('fixed lines keep scrolling until the ship gate and cannot be selected', () => {
  const g = createGame(77);
  startRun(g, { demo: true });
  update(g, 16);
  const line = g.lines[0];
  const glitch = line.glitchIdx[0];
  assert.equal(selectToken(g, line.id, glitch).result, 'fix');
  assert.equal(line.cleared, true);
  assert.equal(selectToken(g, line.id, (glitch + 1) % line.tokens.length).result, 'ignored');
  assert.equal(directLetter(g, line.tokens[glitch].letter).result, 'ignored');
  assert.equal(autopilotStep(g), null);
  const r = tokenRect(line, 0, 1);
  assert.equal(hitToken(g, r.x + r.w / 2, r.y + r.h / 2), null);
  const y = line.y;
  update(g, 1000);
  assert.ok(g.lines.includes(line));
  assert.ok(line.y > y);
  line.y = SHIP_Y - 1;
  update(g, 100);
  assert.ok(!g.lines.includes(line));
  assert.equal(g.shipped, 0);
  assert.equal(g.stability, 100);
});

test('cursor skips retained fixed lines', () => {
  const g = createGame(77);
  startRun(g, { demo: true });
  update(g, 16);
  const line = g.lines[0];
  selectToken(g, line.id, line.glitchIdx[0]);
  update(g, 3400);
  const active = g.lines.find((l) => !l.cleared);
  assert.ok(active);
  moveCursor(g, 0, 1);
  assert.equal(g.cursor.lineId, active.id);
});

test('partially fixed lines remain playable and golden clears persist until shipping', () => {
  const g = createGame(77);
  startRun(g, { demo: true });
  update(g, 16);
  const line = g.lines[0];
  const first = line.glitchIdx[0], second = (first + 1) % line.tokens.length;
  line.tokens[second].kind = 'glitch';
  assert.equal(selectToken(g, line.id, first).result, 'fix');
  assert.equal(line.cleared, false);
  assert.equal(selectToken(g, line.id, second).result, 'fix');
  assert.equal(line.cleared, true);

  const goldenGame = createGame(78);
  startRun(goldenGame, { demo: true });
  update(goldenGame, 16);
  const goldenLine = goldenGame.lines[0];
  const golden = (goldenLine.glitchIdx[0] + 1) % goldenLine.tokens.length;
  goldenLine.tokens[golden].kind = 'golden';
  assert.equal(selectToken(goldenGame, goldenLine.id, golden).result, 'golden');
  assert.equal(goldenLine.cleared, true);
  update(goldenGame, 1000);
  assert.ok(goldenGame.lines.includes(goldenLine));
  goldenLine.y = SHIP_Y - 1;
  update(goldenGame, 100);
  assert.ok(!goldenGame.lines.includes(goldenLine));
  assert.equal(goldenGame.shipped, 0);
});

test('kept fixed lines are bounded by the line cap', () => {
  const g = createGame(88);
  startRun(g, { demo: true });
  let max = 0;
  for (let i = 0; i < 700; i++) {
    update(g, 100, { speedScale: 0, autopilot: true });
    max = Math.max(max, g.lines.length);
    assert.ok(g.lines.length <= MAX_LINES);
  }
  assert.equal(max, MAX_LINES);
  assert.ok(g.lines.every((line) => line.cleared));
  assert.ok(g.nextLineId > MAX_LINES + 1, 'new lines continue spawning at the cap');
  assert.ok(g.lines[0].id > 1, 'the oldest cleared lines are removed');
});

test('a full line cap evicts only the oldest cleared line', () => {
  const g = createGame(89);
  startRun(g, { demo: true });
  for (let i = 0; i < MAX_LINES; i++) {
    g.nextSpawn[0] = 0;
    update(g, 1, { speedScale: 0 });
  }
  const original = [...g.lines];
  assert.equal(original.length, MAX_LINES);
  g.nextSpawn[0] = 0;
  update(g, 1, { speedScale: 0 });
  assert.deepEqual(g.lines, original);
  assert.equal(g.nextLineId, MAX_LINES + 1);

  const older = original[2], newer = original[4];
  selectToken(g, newer.id, newer.glitchIdx[0]);
  selectToken(g, older.id, older.glitchIdx[0]);
  g.nextSpawn[0] = 0;
  update(g, 1, { speedScale: 0 });
  assert.equal(g.lines.length, MAX_LINES);
  assert.ok(!g.lines.includes(older));
  assert.ok(g.lines.includes(newer));
  assert.ok(original.filter((line) => line !== older).every((line) => g.lines.includes(line)));
  assert.equal(g.lines.at(-1).id, MAX_LINES + 1);
});

test('full state machine reaches leaderboard then attract', () => {
  const g = createGame(8080);
  startRun(g);
  const seen = new Set([g.state]);
  let guard = 0;
  while (guard++ < 40000) {
    update(g, 16, { autopilot: true });
    seen.add(g.state);
    if (g.state === 'attract' && seen.has('leaderboard')) break;
  }
  for (const s of ['countdown', 'play', 'finished', 'tagpick', 'leaderboard', 'attract']) {
    assert.ok(seen.has(s), `missing state ${s}`);
  }
});

test('leaderboard: preset tags only, top 10, daily top', () => {
  let board = [];
  for (let i = 0; i < 15; i++) board = addEntry(board, { tag: PRESET_TAGS[i % PRESET_TAGS.length], score: i * 10, day: '2026-12-12' });
  assert.equal(board.length, 10);
  assert.equal(board[0].score, 140);
  board = addEntry(board, { tag: 'XYZ', score: 9999, day: '2026-12-12' });
  assert.equal(board[0].score, 140); // invalid tag rejected
  const top = dailyTop(board, '2026-12-12');
  assert.equal(top.score, 140);
  const parsed = parseBoard(JSON.stringify(board));
  assert.equal(parsed.length, 10);
  assert.deepEqual(parseBoard('not json'), []);
});

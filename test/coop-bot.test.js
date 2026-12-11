import test from 'node:test';
import assert from 'node:assert/strict';
import { createBot, botStep } from '../src/core/bot.js';
import { makeRng } from '../src/core/rng.js';

function fixture(seed, skill, id = 2) {
  const bot = createBot(seed, skill);
  const line = {
    id, spawnedRunMs: 0, tangled: true, splitIndex: 2, glitchIdx: [0, 3], tangledFirstAt: null,
    tokens: [{ kind: 'glitch', fixed: false }, { kind: 'pattern' },
      { kind: 'pattern' }, { kind: 'glitch', fixed: false }],
  };
  const game = { lines: [line], runMs: 0 };
  const taps = [];
  function step(at) {
    game.runMs = at;
    if (line.tangledFirstAt !== null && at - line.tangledFirstAt > 1200) {
      for (const idx of line.glitchIdx) line.tokens[idx].fixed = false;
      line.tangledFirstAt = null;
    }
    return botStep(bot, game, (_game, lineId, idx) => {
      assert.equal(lineId, line.id);
      taps.push({ at, idx, alreadyFixed: !!line.tokens[idx].fixed });
      if (line.tokens[idx].kind !== 'glitch' || line.tokens[idx].fixed) return;
      line.tokens[idx].fixed = true;
      if (line.tangledFirstAt === null) line.tangledFirstAt = at;
      else line.cleared = true;
    });
  }
  return { bot, line, game, taps, step };
}

test('both chosen halves are planned within the window, deterministically', () => {
  function run(seed) {
    const f = fixture(seed, 0, 1);
    for (let at = 0; at <= 5000 && !f.line.cleared; at += 20) f.step(at);
    assert.equal(f.line.cleared, true, `seed ${seed}`);
    const fixes = f.taps.filter(({ idx }) => f.line.glitchIdx.includes(idx));
    assert.equal(fixes.length, 2, `seed ${seed}`);
    assert.ok(fixes[1].at - fixes[0].at <= 1200, `seed ${seed}`);
    return f.taps;
  }
  for (let seed = 0; seed < 100; seed++) assert.deepEqual(run(seed), run(seed));
});

test('a consumed fix is retried after a missed window', () => {
  const f = fixture(10, 1);
  f.step(120);
  assert.equal(f.taps.length, 1);
  f.step(1321);
  for (let at = 1341; at <= 2000 && !f.line.cleared; at += 20) f.step(at);
  assert.equal(f.line.cleared, true);
  assert.deepEqual(f.taps.map(({ idx }) => idx), [0, 3, 0]);
});

test('fixes can be retried after more than one missed window', () => {
  const f = fixture(10, 1);
  f.step(120);
  f.step(1321);
  f.step(2522);
  f.step(2542);
  assert.equal(f.line.cleared, true);
  assert.deepEqual(f.taps.map(({ idx }) => idx), [0, 3, 0, 3]);
});

test('a reset during selection does not lose the previous fix', () => {
  const f = fixture(10, 1);
  const taps = [];
  function step(at) {
    f.game.runMs = at;
    botStep(f.bot, f.game, (_game, _lineId, idx) => {
      if (f.line.tangledFirstAt !== null && at - f.line.tangledFirstAt > 1200) {
        for (const i of f.line.glitchIdx) f.line.tokens[i].fixed = false;
        f.line.tangledFirstAt = null;
      }
      taps.push(idx);
      f.line.tokens[idx].fixed = true;
      if (f.line.tangledFirstAt === null) f.line.tangledFirstAt = at;
      else f.line.cleared = true;
    });
  }
  step(120);
  step(1321);
  step(1341);
  assert.equal(f.line.cleared, true);
  assert.deepEqual(taps, [0, 3, 0]);
});

test('a half already fixed by another player is not tapped and can be retried after reset', () => {
  const f = fixture(10, 1);
  f.line.tokens[0].fixed = true;
  f.line.tangledFirstAt = 0;
  f.step(0);
  f.step(1201);
  for (let at = 1221; at <= 2000 && !f.line.cleared; at += 20) f.step(at);
  assert.equal(f.line.cleared, true);
  assert.deepEqual(f.taps.map(({ idx }) => idx), [3, 0]);
  assert.ok(f.taps.every(({ alreadyFixed }) => !alreadyFixed));
});

test('a later external fix cancels its pending action and expedites the other half', () => {
  const f = fixture(1, 0, 1);
  f.step(0);
  f.line.tokens[0].fixed = true;
  f.line.tangledFirstAt = 100;
  for (let at = 100; at <= 1300 && !f.line.cleared; at += 20) f.step(at);
  assert.equal(f.line.cleared, true);
  assert.equal(f.taps.some(({ idx }) => idx === 0), false);
  assert.ok(f.taps.some(({ idx }) => idx === 3));
});

test('a bot does not retry a half it decided to miss', () => {
  let seed = 0;
  while (true) {
    const rng = makeRng(`${seed}:bot:2:0`);
    rng();
    if (rng() < 0.8) break;
    seed++;
  }
  const f = fixture(seed, 0);
  f.step(0);
  f.line.tokens[0].fixed = true;
  f.line.tangledFirstAt = 0;
  f.step(1);
  f.step(1201);
  for (let at = 1221; at <= 8000; at += 20) f.step(at);
  assert.equal(f.taps.some(({ idx }) => idx === 0), false);
});
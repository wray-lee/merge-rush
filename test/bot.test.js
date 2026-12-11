import test from 'node:test';
import assert from 'node:assert/strict';
import { createBot, botStep } from '../src/core/bot.js';
import { createGame, startRun, update, stats } from '../src/core/game.js';

function run(seed, skill, autopilot = false) {
  const game = createGame(seed);
  const bot = autopilot ? null : createBot(seed, skill);
  startRun(game);
  const events = [];
  for (let i = 0; i < 1000 && !['finished', 'crash'].includes(game.state); i++) {
    update(game, 100, { bot, autopilot });
    events.push(...game.events.map((event) => ({ ...event, at: game.runMs })));
    game.events.length = 0;
  }
  return { state: game.state, runMs: game.runMs, ...stats(game), taps: game.taps, events };
}

test('seed and skill reproduce the same actions and result', () => {
  assert.deepEqual(run(123, 0.5), run(123, 0.5));
  assert.notDeepEqual(run(123, 0.5), run(124, 0.5));
  assert.throws(() => createBot(1, -0.1), RangeError);
  assert.throws(() => createBot(1, 1.1), RangeError);
  assert.throws(() => createBot(1, NaN), RangeError);
});

test('higher skill fixes more glitches and perfect skill matches autopilot', () => {
  assert.ok(run(42, 0.8).fixes > run(42, 0.2).fixes);
  assert.deepEqual(run(42, 1), run(42, 1, true));
});

test('lower skill reacts later, misses more and makes more wrong taps', () => {
  function decisions(skill) {
    let fixes = 0, wrong = 0, delay = 0;
    for (let seed = 0; seed < 200; seed++) {
      const bot = createBot(seed, skill);
      const line = { id: 2, spawnedRunMs: 0, tokens: [{ kind: 'glitch' }, { kind: 'pattern' }] };
      const game = { lines: [line], runMs: 0 };
      for (let t = 0; t <= 4000; t += 20) {
        game.runMs = t;
        botStep(bot, game, (_game, _lineId, idx) => {
          if (idx === 0) { fixes++; delay += t; }
          else wrong++;
        });
      }
    }
    return { fixes, wrong, meanDelay: delay / fixes };
  }
  const low = decisions(0.2), high = decisions(0.8);
  assert.ok(high.fixes > low.fixes);
  assert.ok(high.wrong < low.wrong);
  assert.ok(high.meanDelay < low.meanDelay);
});

test('even a low-skill bot clears the paused tutorial line', () => {
  for (let seed = 0; seed < 20; seed++) {
    const game = createGame(seed), bot = createBot(seed, 0);
    startRun(game);
    for (let i = 0; i < 80; i++) update(game, 100, { bot });
    assert.equal(game.pausedFirst, false, `seed ${seed}`);
  }
});
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBot } from '../src/core/bot.js';
import { createGame, startRun, update } from '../src/core/game.js';
import { RUN_MS } from '../src/core/schedule.js';
import { STABILITY_SHIP_COST, STABILITY_WRONG_TAP } from '../src/core/scoring.js';

test('shipped glitches cost at least as much stability as wrong taps', () => {
  assert.ok(STABILITY_SHIP_COST >= STABILITY_WRONG_TAP);
});

function simulate(seed, skill, dt) {
  const game = createGame(seed), bot = createBot(seed, skill);
  const seen = new Set();
  let glitches = 0;
  startRun(game);
  for (let i = 0; i < Math.ceil((RUN_MS + 3000) / dt) + 1 && !['finished', 'crash'].includes(game.state); i++) {
    update(game, dt, { bot });
    for (const line of game.lines) {
      if (seen.has(line.id)) continue;
      seen.add(line.id);
      glitches += line.tokens.filter((token) => token.kind === 'glitch').length;
    }
    game.events.length = 0;
  }
  assert.ok(['finished', 'crash'].includes(game.state), `run did not end: ${seed}, ${skill}`);
  if (game.state === 'finished') assert.ok(game.runMs >= RUN_MS && game.runMs < RUN_MS + dt);
  return { survived: game.state === 'finished', stability: game.stability, fixes: game.fixes, glitches };
}

for (const dt of [100, 16]) test(`skill bot survival targets across 64 normal-speed runs (${dt} ms steps)`, (t) => {
  const results = new Map();
  const seeds = Array.from({ length: 64 }, (_, i) => i < 32 ? i : 1000 + i - 32);
  for (const skill of [0.2, 0.5, 1]) {
    const runs = seeds.map((seed) => simulate(seed, skill, dt));
    const survivors = runs.filter((run) => run.survived);
    const stability = survivors.map((run) => run.stability).sort((a, b) => a - b);
    const fixRate = runs.reduce((n, run) => n + run.fixes, 0) / runs.reduce((n, run) => n + run.glitches, 0);
    const medianStability = stability.length ? stability[Math.floor(stability.length / 2)] : null;
    t.diagnostic(`skill ${skill}: ${survivors.length}/${seeds.length} survived; median survivor stability ${medianStability}; fix rate ${(fixRate * 100).toFixed(1)}%`);
    results.set(skill, { survivors: survivors.length, medianStability, fixRate });
  }
  assert.ok(results.get(0.5).survivors >= seeds.length * 7 / 8, 'skill 0.5 should survive at least 7/8 of seeds');
  assert.ok(results.get(0.5).medianStability <= 35, 'skill 0.5 should typically finish with low stability');
  assert.ok(results.get(0.5).fixRate >= 0.5 && results.get(0.5).fixRate <= 0.7, 'skill 0.5 should fix about 60% of glitches');
  assert.ok(results.get(0.2).survivors < seeds.length / 2, 'skill 0.2 should crash on most seeds');
  assert.equal(results.get(1).survivors, seeds.length, 'skill 1 should always survive');
});

function simulateCoop(seed, skill, dt) {
  const game = createGame(seed), bot = createBot(seed, skill);
  let merges = 0;
  startRun(game, { mode: 'coop' });
  for (let i = 0; i < Math.ceil((RUN_MS + 3000) / dt) + 1 && !['finished', 'crash'].includes(game.state); i++) {
    update(game, dt, { bot });
    merges += game.events.filter((event) => event.type === 'tangled').length;
    game.events.length = 0;
  }
  assert.ok(['finished', 'crash'].includes(game.state), `co-op run did not end: ${seed}, ${skill}, ${dt}`);
  if (game.state === 'finished') assert.ok(game.runMs >= RUN_MS && game.runMs < RUN_MS + dt);
  return { survived: game.state === 'finished', merges };
}

for (const dt of [100, 16]) test(`co-op skill bot survival targets across 64 normal-speed runs (${dt} ms steps)`, (t) => {
  const results = new Map();
  const seeds = Array.from({ length: 64 }, (_, i) => i < 32 ? i : 1000 + i - 32);
  for (const skill of [0.2, 0.5, 1]) {
    const runs = seeds.map((seed) => simulateCoop(seed, skill, dt));
    const survivors = runs.filter((run) => run.survived).length;
    const merges = runs.reduce((n, run) => n + run.merges, 0) / runs.length;
    t.diagnostic(`skill ${skill}: ${survivors}/${seeds.length} survived; ${merges.toFixed(2)} merges per run`);
    results.set(skill, { survivors, minMerges: Math.min(...runs.map((run) => run.merges)) });
  }
  assert.ok(results.get(0.5).survivors >= seeds.length * 7 / 8, 'co-op skill 0.5 should survive at least 7/8 of seeds');
  assert.ok(results.get(0.2).survivors < seeds.length / 2, 'co-op skill 0.2 should crash on most seeds');
  assert.equal(results.get(1).survivors, seeds.length, 'co-op skill 1 should always survive');
  assert.ok(results.get(1).minMerges >= 4, 'co-op skill 1 should complete at least 4 merges in every run');
});
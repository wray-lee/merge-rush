import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/core/game.js';
import { createBot } from '../src/core/bot.js';
import { PHASES, SHIP_Y } from '../src/core/schedule.js';

function coop(seed = 42) {
  const game = core.createGame(seed);
  core.startRun(game, { mode: 'coop', demo: true });
  return game;
}

function findTangled(game) {
  for (let i = 0; i < 600; i++) {
    core.update(game, 100);
    const tangled = game.lines.find((line) => line.tangled && !line.cleared);
    if (tangled) return tangled;
    for (const line of game.lines) {
      for (const idx of line.glitchIdx) core.selectToken(game, line.id, idx);
    }
  }
  assert.fail('no tangled line spawned');
}

test('co-op spawn intervals are longer without changing solo intervals', () => {
  for (const phase of PHASES) {
    for (const mode of ['solo', 'coop']) {
      const game = core.createGame(42);
      core.startRun(game, { mode, demo: true });
      game.runMs = phase.start * 1000;
      game.nextTangled = Infinity;
      core.update(game, 1, { speedScale: 0 });
      const interval = phase.spawnInterval * (mode === 'coop' ? 1.4 : 1);
      assert.equal(game.nextSpawn[0], game.runMs + interval, `${phase.name}, ${mode}`);
      if (mode === 'coop') assert.equal(game.nextSpawn[1], game.runMs + interval, phase.name);
    }
  }
});

test('mode selection supports countdown, reset, demo, and switching back to solo', () => {
  const game = core.createGame(5);
  core.startRun(game, { mode: 'coop' });
  assert.equal(game.state, 'countdown');
  assert.equal(core.resetRun(game).opts.mode, 'coop');
  core.startRun(game, { demo: true });
  assert.equal(game.state, 'play');
  assert.equal(game.opts.mode, 'coop');
  core.startRun(game, { mode: 'solo', demo: true });
  core.update(game, 1);
  assert.equal(game.opts.mode, 'solo');
  assert.deepEqual(game.lines.map((line) => line.lane), [0]);
});

test('co-op activates both lanes and keeps player cursors and letter input on their own side', () => {
  const game = coop();
  core.update(game, 1);
  assert.equal(game.opts.mode, 'coop');
  assert.deepEqual(game.lines.map((line) => line.lane), [0, 1]);
  assert.equal(game.lines[0].y, 300);
  assert.equal(game.lines[1].y, 300);
  for (let player = 0; player < 2; player++) {
    const line = game.lines.find((l) => l.lane === player);
    assert.equal(game.cursors[player].lineId, line.id);
    core.moveCursorForPlayer(game, player, 100, 1);
    assert.equal(game.cursors[player].lineId, line.id);
    assert.equal(game.cursors[player].idx, line.tokens.length - 1);
    core.moveCursorForPlayer(game, player, -100, -1);
    assert.equal(game.cursors[player].idx, 0);
  }
  const left = game.lines[0], right = game.lines[1];
  left.tokens[left.glitchIdx[0]].letter = 'Z';
  right.tokens[right.glitchIdx[0]].letter = 'Q';
  assert.equal(core.directLetterForPlayer(game, 0, 'Q').result, 'ignored');
  assert.equal(core.directLetterForPlayer(game, 1, 'Q').result, 'fix');
  game.cursors[0] = { lineId: left.id, idx: left.glitchIdx[0] };
  assert.equal(core.selectAtCursorForPlayer(game, 0).result, 'fix');
});

test('tangled halves require both players within the inclusive 1.2 second window for 750 points', () => {
  const game = coop(), line = findTangled(game);
  const [left, right] = line.glitchIdx;
  assert.ok(left < line.splitIndex && right >= line.splitIndex);
  const score = game.score;
  game.cursors[0] = { lineId: line.id, idx: right };
  assert.equal(core.selectAtCursorForPlayer(game, 0).result, 'ignored');
  assert.equal(core.selectToken(game, line.id, left).result, 'fix');
  assert.equal(line.cleared, false);
  assert.equal(game.score, score);
  core.update(game, 1200, { speedScale: 0 });
  assert.equal(core.selectToken(game, line.id, right).gained, 750);
  assert.equal(line.cleared, true);
  assert.equal(game.score - score, 750);
  assert.ok(game.events.some((event) => event.type === 'tangled' && event.gained === 750));
});

test('player controls keep tangled cursor and direct-letter selections within the correct half', () => {
  const game = coop(), line = findTangled(game);
  game.lines = [line];
  const [left, right] = line.glitchIdx;
  line.tokens[left].letter = 'Z';
  line.tokens[right].letter = 'Z';
  for (let player = 0; player < 2; player++) {
    game.cursors[player] = { lineId: line.id, idx: player ? right : left };
    core.moveCursorForPlayer(game, player, -100, 0);
    assert.equal(game.cursors[player].idx, player ? line.splitIndex : 0);
    core.moveCursorForPlayer(game, player, 100, 0);
    assert.equal(game.cursors[player].idx, player ? line.tokens.length - 1 : line.splitIndex - 1);
  }
  assert.equal(core.directLetterForPlayer(game, 1, 'Z').result, 'fix');
  assert.equal(line.tokens[left].fixed, false);
  assert.equal(line.tokens[right].fixed, true);
  assert.equal(core.directLetterForPlayer(game, 0, 'Z').gained, 750);
});

test('a tangled line occupies one capped slot and waits for an evictable line', () => {
  const game = coop();
  for (let i = 0; i < core.MAX_LINES / 2; i++) {
    game.nextSpawn = [0, 0];
    core.update(game, 1, { speedScale: 0 });
    game.lines.forEach((line) => { line.y = 500; });
  }
  assert.equal(game.lines.length, core.MAX_LINES);
  game.nextSpawn = [Infinity, Infinity];
  game.runMs = core.TANGLED_START_MS - 1;
  core.update(game, 1, { speedScale: 0 });
  assert.equal(game.lines.length, core.MAX_LINES);
  assert.ok(!game.lines.some((line) => line.tangled));
  const oldest = game.lines[0];
  core.selectToken(game, oldest.id, oldest.glitchIdx[0]);
  core.update(game, 1, { speedScale: 0 });
  assert.equal(game.lines.length, core.MAX_LINES);
  assert.ok(!game.lines.includes(oldest));
  assert.equal(game.lines.filter((line) => line.tangled).length, 1);
});

test('tangled spawning waits for both lanes and normal lines wait behind it', () => {
  const game = coop();
  core.update(game, 1);
  game.pausedFirst = false;
  game.nextSpawn = [Infinity, Infinity];
  const threshold = -90 + core.COOP_LINE_HEIGHT + core.COOP_LINE_GAP;
  game.lines[0].y = threshold;
  game.lines[1].y = threshold - 1;
  game.lines[1].cleared = true;
  game.runMs = core.TANGLED_START_MS - 1;
  core.update(game, 1, { speedScale: 0 });
  assert.ok(!game.lines.some((line) => line.tangled));
  assert.equal(game.nextTangled, core.TANGLED_START_MS);

  game.lines[1].y = threshold;
  game.nextSpawn = [0, 0];
  core.update(game, 1, { speedScale: 0 });
  const tangled = game.lines.find((line) => line.tangled);
  assert.ok(tangled);
  assert.equal(game.lines.length, 3);
  assert.ok(game.nextSpawn.every((next) => next > game.runMs));

  game.nextSpawn = [0, 0];
  core.update(game, 3000, { speedScale: 0 });
  assert.equal(game.lines.length, 3);
  tangled.y = threshold;
  core.update(game, 1, { speedScale: 0 });
  assert.equal(game.lines.length, 5);
});

test('a tangled spawn does not bring a later normal spawn forward', () => {
  const game = coop();
  game.runMs = core.TANGLED_START_MS - 1;
  game.nextSpawn = [0, core.TANGLED_START_MS + 5000];
  core.update(game, 1, { speedScale: 0 });
  assert.ok(game.lines.some((line) => line.tangled));
  assert.ok(game.nextSpawn[0] > game.runMs);
  assert.equal(game.nextSpawn[1], core.TANGLED_START_MS + 5000);
});

test('missed tangled window resets the half and costs stability without crashing', () => {
  const game = coop(), line = findTangled(game);
  const [left, right] = line.glitchIdx;
  core.selectToken(game, line.id, left);
  game.stability = 1;
  core.update(game, 1201, { speedScale: 0 });
  assert.equal(line.tokens[left].fixed, false);
  assert.equal(line.cleared, false);
  assert.ok(game.events.some((event) => event.type === 'tangled-miss' && event.lineId === line.id));
  assert.equal(game.state, 'play');
  assert.ok(game.stability > 0 && game.stability < 1);
  game.stability = 100;
  core.selectToken(game, line.id, right);
  core.update(game, 1201, { speedScale: 0 });
  assert.equal(line.tokens[right].fixed, false);
  assert.ok(game.stability < 100);
  assert.equal(game.state, 'play');
});

test('unresolved tangled line ships at the gate', () => {
  const game = coop(), line = findTangled(game);
  const shipped = game.shipped;
  const stability = game.stability;
  core.selectToken(game, line.id, line.glitchIdx[0]);
  line.y = SHIP_Y - 1;
  core.update(game, 2000);
  assert.ok(!game.lines.includes(line));
  assert.equal(game.shipped, shipped + 1);
  assert.equal(game.stability, stability - 2);
});

test('co-op autopilot completes a deterministic full run with several tangled lines', () => {
  function run(seed, bot = null) {
    const game = coop(seed), tangled = [];
    let maxLines = 0;
    while (game.state === 'play') {
      core.update(game, 100, bot ? { bot } : { autopilot: true });
      maxLines = Math.max(maxLines, game.lines.length);
      for (const line of game.lines) if (line.tangled && !tangled.includes(line.id)) tangled.push(line.id);
    }
    const tangledClears = game.events.filter((event) => event.type === 'tangled').length;
    return { state: game.state, runMs: game.runMs, stats: core.stats(game), tangled, tangledClears, maxLines };
  }
  const a = run(123);
  assert.deepEqual(a, run(123));
  assert.equal(a.state, 'finished');
  assert.equal(a.runMs, 90000);
  assert.ok(a.tangled.length >= 4);
  assert.ok(a.tangledClears >= 4);
  assert.ok(a.maxLines <= core.MAX_LINES);
  const skilled = run(321, createBot(321, 0.8));
  assert.deepEqual(skilled, run(321, createBot(321, 0.8)));
  assert.equal(skilled.state, 'finished');
  assert.ok(skilled.tangledClears > 0);
});

test('co-op lines in overlapping lanes remain vertically separated throughout a run', () => {
  for (const dt of [16, 100]) {
    for (const seed of [0, 1, 42, 123, 321, 1000]) {
      const game = coop(seed);
      while (game.state === 'play') {
        core.update(game, dt, { autopilot: true });
        for (let i = 0; i < game.lines.length; i++) {
          for (const other of game.lines.slice(i + 1)) {
            const line = game.lines[i];
            if (!line.tangled && !other.tangled && line.lane !== other.lane) continue;
            assert.ok(Math.abs(line.y - other.y) + 1e-8 >= core.COOP_LINE_HEIGHT + core.COOP_LINE_GAP,
              `seed ${seed}, dt ${dt}, time ${game.runMs}: lines ${line.id} and ${other.id} overlap`);
          }
        }
      }
      assert.equal(game.state, 'finished');
      assert.equal(game.runMs, 90000);
      const tangledClears = game.events.filter((event) => event.type === 'tangled').length;
      assert.ok(tangledClears >= 4, `seed ${seed}, dt ${dt}: only ${tangledClears} tangled refactors`);
    }
  }
});
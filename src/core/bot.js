// Deterministic decisions per glitch, independent of the game's pattern RNG.
import { makeRng, rint } from './rng.js';

export function createBot(seed, skill) {
  if (!Number.isFinite(skill) || skill < 0 || skill > 1) throw new RangeError('skill must be between 0 and 1');
  return { seed, skill, lines: new Map() };
}

export function botStep(bot, game, selectToken) {
  const active = new Set();
  for (const line of game.lines) {
    if (line.dead || line.cleared) continue;
    active.add(line.id);
    if (bot.lines.has(line.id)) continue;
    const actions = [];
    line.tokens.forEach((token, idx) => {
      if (token.kind !== 'glitch' || token.fixed) return;
      const rng = makeRng(`${bot.seed}:bot:${line.id}:${idx}`);
      const delay = 120 + (1 - bot.skill) * 2200 * (0.5 + rng());
      const missed = rng() < 0.8 * (1 - bot.skill) && line.id !== 1;
      const wrong = rng() < 0.25 * (1 - bot.skill);
      const clean = line.tokens.map((t, i) => t.kind === 'pattern' || t.kind === 'decoy' ? i : -1).filter((i) => i >= 0);
      if (wrong && clean.length) actions.push({ at: line.spawnedRunMs + delay, idx: clean[rint(rng, clean.length)] });
      if (!missed) actions.push({ at: line.spawnedRunMs + delay + (wrong ? 180 : 0), idx });
    });
    bot.lines.set(line.id, actions);
  }
  for (const id of bot.lines.keys()) if (!active.has(id)) bot.lines.delete(id);

  let next = null;
  for (const [lineId, actions] of bot.lines) {
    for (let i = 0; i < actions.length; i++) {
      const action = actions[i];
      if (action.at <= game.runMs && (!next || action.at < next.action.at)) next = { lineId, actions, i, action };
    }
  }
  if (!next) return null;
  next.actions.splice(next.i, 1);
  return selectToken(game, next.lineId, next.action.idx);
}
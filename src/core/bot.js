// Deterministic decisions per glitch, independent of the game's pattern RNG.
import { makeRng, rint } from './rng.js';

export function createBot(seed, skill) {
  if (!Number.isFinite(skill) || skill < 0 || skill > 1) throw new RangeError('skill must be between 0 and 1');
  return { seed, skill, lines: new Map() };
}

function planTangled(bot, line) {
  const actions = [];
  const decisions = new Map();
  line.tokens.forEach((token, idx) => {
    if (token.kind !== 'glitch') return;
    const rng = makeRng(`${bot.seed}:bot:${line.id}:${idx}`);
    const delay = 120 + (1 - bot.skill) * 2200 * (0.5 + rng());
    const missed = rng() < 0.8 * (1 - bot.skill) && line.id !== 1;
    const wrong = rng() < 0.25 * (1 - bot.skill);
    const clean = line.tokens.map((t, i) => t.kind === 'pattern' || t.kind === 'decoy' ? i : -1).filter((i) => i >= 0);
    decisions.set(idx, { chosen: !missed, fixed: !!token.fixed });
    if (wrong && clean.length && !token.fixed) actions.push({ at: line.spawnedRunMs + delay, idx: clean[rint(rng, clean.length)], owner: idx });
    if (!missed && !token.fixed) actions.push({ at: line.spawnedRunMs + delay + (wrong ? 180 : 0), idx, fix: true });
  });
  const fixes = actions.filter((action) => action.fix).sort((a, b) => a.at - b.at);
  // Leave room for frame delays and other queued actions within the 1200 ms window.
  if (fixes.length === 2 && fixes[1].at > fixes[0].at + 180) {
    const shift = fixes[1].at - fixes[0].at - 180;
    for (const action of actions) if (action === fixes[1] || action.owner === fixes[1].idx) action.at -= shift;
  }
  actions.decisions = decisions;
  return actions;
}

function syncTangled(actions, line, now) {
  for (const [idx, decision] of actions.decisions) {
    const fixed = !!line.tokens[idx].fixed;
    if (fixed) {
      for (let i = actions.length - 1; i >= 0; i--) {
        if ((actions[i].fix && actions[i].idx === idx) || actions[i].owner === idx) actions.splice(i, 1);
      }
    } else if (decision.fixed && decision.chosen && !actions.some((action) => action.fix && action.idx === idx)) {
      // A previously fixed half was reset; keep the original miss decision.
      actions.push({ at: now, idx, fix: true });
    }
    decision.fixed = fixed;
  }
  if (line.tangledFirstAt !== null) {
    for (const action of actions) {
      if (!action.fix || action.at <= line.tangledFirstAt + 600) continue;
      const shift = action.at - line.tangledFirstAt - 600;
      action.at -= shift;
      for (const wrong of actions) if (wrong.owner === action.idx) wrong.at -= shift;
    }
  }
}

export function botStep(bot, game, selectToken) {
  const active = new Set();
  for (const line of game.lines) {
    if (line.dead || line.cleared) continue;
    active.add(line.id);
    if (bot.lines.has(line.id)) {
      const actions = bot.lines.get(line.id);
      if (line.tangled && actions.decisions) syncTangled(actions, line, game.runMs);
      continue;
    }
    if (line.tangled) {
      const actions = planTangled(bot, line);
      syncTangled(actions, line, game.runMs);
      bot.lines.set(line.id, actions);
      continue;
    }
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
  const result = selectToken(game, next.lineId, next.action.idx);
  if (next.actions.decisions && next.action.fix) {
    const line = game.lines.find((candidate) => candidate.id === next.lineId);
    if (line) next.actions.decisions.get(next.action.idx).fixed = !!line.tokens[next.action.idx].fixed;
  }
  return result;
}
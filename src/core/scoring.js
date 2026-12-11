// Scoring rules (pure).
export const POINTS_FIX = 100;
export const POINTS_GOLDEN = 500;
export const STABILITY_MAX = 100;
export const STABILITY_SHIP_COST = 2;
export const STABILITY_WRONG_TAP = 1.5;

export function comboMultiplier(streak) {
  if (streak >= 20) return 5;
  if (streak >= 15) return 4;
  if (streak >= 10) return 3;
  if (streak >= 5) return 2;
  return 1;
}

export function applyFix(state, nowMs, spawnedAtMs) {
  const mult = comboMultiplier(state.streak);
  const gained = POINTS_FIX * mult;
  state.score += gained;
  state.streak += 1;
  state.bestStreak = Math.max(state.bestStreak, state.streak);
  state.fixes += 1;
  state.taps += 1;
  const dt = Math.max(0, nowMs - spawnedAtMs);
  if (state.fastestFixMs === null || dt < state.fastestFixMs) state.fastestFixMs = dt;
  return { gained, mult };
}

export function applyGolden(state) {
  state.score += POINTS_GOLDEN;
  state.streak += 1;
  state.bestStreak = Math.max(state.bestStreak, state.streak);
  state.refactors += 1;
  state.taps += 1;
  return { gained: POINTS_GOLDEN, mult: comboMultiplier(state.streak) };
}

export function applyWrongTap(state) {
  state.streak = 0;
  state.taps += 1;
  state.stability = clampStability(state.stability - STABILITY_WRONG_TAP);
  return { gained: 0, mult: 1 };
}

export function applyShipped(state) {
  state.streak = 0;
  state.shipped += 1;
  state.stability = clampStability(state.stability - STABILITY_SHIP_COST);
  return { crashed: state.stability <= 0 };
}

export function clampStability(v) {
  return Math.max(0, Math.min(STABILITY_MAX, v));
}

export function accuracy(state) {
  if (!state.taps) return 100;
  return Math.round((state.fixes / state.taps) * 100);
}

const RANKS = [
  [0, 'Junior Debugger'],
  [1500, 'Syntax Sleuth'],
  [4000, 'Bug Hunter'],
  [8000, 'Refactor Ranger'],
  [13000, 'Merge Captain'],
  [20000, 'Code Guardian'],
  [30000, 'Merge Legend'],
];

export function rankForScore(score) {
  let title = RANKS[0][1];
  for (const [min, name] of RANKS) if (score >= min) title = name;
  return title;
}

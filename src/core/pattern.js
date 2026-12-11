// Pattern + line generation (pure logic, seeded).
// A token is {shape, letter, kind} where kind is 'pattern' | 'glitch' | 'decoy' | 'golden'.
// The hidden pattern repeats two symbols (A A? no: A-B-A-B...) or A-A-B-B...
// so exactly one slot breaks it. Decoys never break the pattern: they replace
// a token with a look-alike (same shape, different colour/letter) that still
// matches the expected pattern symbol.
import { pick, rint } from './rng.js';

export const SHAPES = ['circle', 'triangle', 'square', 'diamond', 'cross', 'ring'];
export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'K', 'M', 'N', 'P', 'R', 'S', 'T', 'W'];
export const COLORS = ['#6ec1ff', '#7df0c8', '#ffffff', '#b7a6ff', '#ff9db1', '#8affd1'];
// shape, colour and letter all change on corruption, and render adds a
// squiggle + jitter offset, so the odd token never relies on colour alone.
const WRONG_SHAPE_POOL = SHAPES;

function randomPattern(rng, length) {
  const a = pick(rng, SHAPES);
  let b = pick(rng, SHAPES);
  if (b === a) b = SHAPES[(SHAPES.indexOf(a) + 3) % SHAPES.length];
  const letterA = pick(rng, LETTERS);
  let letterB = pick(rng, LETTERS);
  if (letterB === letterA) letterB = LETTERS[(LETTERS.indexOf(letterA) + 5) % LETTERS.length];
  const style = rng() < 0.5 ? 'ABAB' : 'AABB';
  const colorA = pick(rng, COLORS);
  let colorB = pick(rng, COLORS);
  if (colorB === colorA) colorB = pick(rng, COLORS);
  const seq = [];
  for (let i = 0; i < length; i++) {
    const first = style === 'ABAB' ? i % 2 === 0 : Math.floor(i / 2) % 2 === 0;
    seq.push(first
      ? { shape: a, letter: letterA, color: colorA }
      : { shape: b, letter: letterB, color: colorB });
  }
  return seq;
}

function corrupt(rng, tok) {
  let shape = pick(rng, WRONG_SHAPE_POOL);
  if (shape === tok.shape) shape = WRONG_SHAPE_POOL[(SHAPES.indexOf(shape) + 2) % SHAPES.length];
  let color = pick(rng, COLORS);
  if (color === tok.color) color = COLORS[(COLORS.indexOf(color) + 2) % COLORS.length];
  return { shape, letter: tok.letter, color, kind: 'glitch' };
}

function decoyOf(rng, tok) {
  // Same shape + letter as the pattern expects, different colour only.
  // Near miss, but provably still matches the pattern shape.
  let color = pick(rng, COLORS);
  if (color === tok.color) color = COLORS[(COLORS.indexOf(color) + 1) % COLORS.length];
  return { shape: tok.shape, letter: tok.letter, color, kind: 'decoy' };
}

function goldenToken() {
  return { shape: 'diamond', letter: '*', color: '#ffd94d', kind: 'golden' };
}

// Build one line. opts: {length, doubleChance, decoyChance, goldenChance, first}
// Returns {tokens, glitchIdx[], goldenIdx (-1 if none), pattern}.
export function makeLine(rng, { length = 5, doubleChance = 0, decoyChance = 0, goldenChance = 0, first = false } = {}) {
  const pattern = randomPattern(rng, length);
  const tokens = pattern.map((t) => ({ ...t, kind: 'pattern' }));
  const isDouble = !first && rng() < doubleChance;
  const glitchCount = isDouble ? 2 : 1;

  // Pick distinct glitch slots, preferring interior slots so the break shows.
  const slots = new Set();
  let guard = 0;
  while (slots.size < glitchCount && guard++ < 50) {
    const i = first ? rint(rng, length) : 1 + rint(rng, Math.max(1, length - 2));
    slots.add(i);
  }
  for (const i of slots) tokens[i] = corrupt(rng, tokens[i]);

  if (!first && rng() < decoyChance) {
    // A decoy sits on a non-glitch slot and keeps its pattern shape.
    const free = tokens.map((t, i) => (t.kind === 'pattern' ? i : -1)).filter((i) => i >= 0);
    if (free.length > 1) { const di = pick(rng, free); tokens[di] = decoyOf(rng, tokens[di]); }
  }

  let goldenIdx = -1;
  if (!first && rng() < goldenChance) {
    const free = tokens.map((t, i) => (t.kind === 'pattern' ? i : -1)).filter((i) => i >= 0);
    if (free.length) { goldenIdx = pick(rng, free); tokens[goldenIdx] = goldenToken(); }
  }

  return { tokens, glitchIdx: [...slots], goldenIdx, pattern };
}

// Seeded RNG (mulberry32). Every random choice in the game flows through
// one of these so a run is fully reproducible from its seed (?seed=N).
export function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return seed >>> 0;
  const s = String(seed ?? 0);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function makeRng(seed) {
  let a = hashSeed(seed) | 0;
  return function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const rint = (rng, n) => Math.floor(rng() * n);
export const pick = (rng, arr) => arr[rint(rng, arr.length)];

// Run timeline. Times are seconds into the 90 s run; speeds are field
// units/sec on a 0..1000 tall play field, spawn intervals are ms per lane.
export const RUN_MS = 90000;
export const FIELD_H = 1000;
export const SHIP_Y = 940;

export const PHASES = [
  { name: 'warmup', label: 'WARM-UP', start: 0, end: 20, lanes: 1, speed: 105, spawnInterval: 3400, lenMin: 5, lenMax: 5, doubleChance: 0, decoyChance: 0, goldenChance: 0 },
  { name: 'escalation', label: 'ESCALATION', start: 20, end: 50, lanes: 2, speed: 150, spawnInterval: 2600, lenMin: 6, lenMax: 7, doubleChance: 0, decoyChance: 0.45, goldenChance: 0 },
  { name: 'crunch', label: 'RELEASE CRUNCH', start: 50, end: 80, lanes: 2, speed: 210, spawnInterval: 2200, lenMin: 6, lenMax: 7, doubleChance: 0.35, decoyChance: 0.45, goldenChance: 0.18 },
  { name: 'finalrush', label: 'FINAL RUSH', start: 80, end: 90, lanes: 2, speed: 285, spawnInterval: 1800, lenMin: 6, lenMax: 7, doubleChance: 0.5, decoyChance: 0.45, goldenChance: 0.22 },
];

export function phaseAt(tSec) {
  for (const p of PHASES) if (tSec >= p.start && tSec < p.end) return p;
  return PHASES[PHASES.length - 1];
}

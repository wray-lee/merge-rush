// Hit-testing: pointer client coords -> logical 1280x720 play field.
// Shares render's geometry so what you see is what you tap.
import { phaseAt } from './core/schedule.js';
import { tokenRect, tagCellRect, LW, LH, COOP_FIELD_TOP, COOP_FIELD_BOTTOM } from './render.js';
import { PRESET_TAGS } from './core/leaderboard.js';

export function lanesFor(game) {
  return game.opts?.mode === 'coop' ? 2 : phaseAt(game.runMs / 1000).lanes;
}

// Co-op keyboard controls return the zero-based player and an action, or null.
export function keyToPlayerAction(key) {
  switch (key) {
    case 'a': case 'A': return { player: 0, action: 'move', dx: -1, dy: 0 };
    case 'd': case 'D': return { player: 0, action: 'move', dx: 1, dy: 0 };
    case 'w': case 'W': return { player: 0, action: 'move', dx: 0, dy: -1 };
    case 's': case 'S': return { player: 0, action: 'move', dx: 0, dy: 1 };
    case ' ': return { player: 0, action: 'select' };
    case 'ArrowLeft': return { player: 1, action: 'move', dx: -1, dy: 0 };
    case 'ArrowRight': return { player: 1, action: 'move', dx: 1, dy: 0 };
    case 'ArrowUp': return { player: 1, action: 'move', dx: 0, dy: -1 };
    case 'ArrowDown': return { player: 1, action: 'move', dx: 0, dy: 1 };
    case 'Enter': case 'NumpadEnter': case '/': return { player: 1, action: 'select' };
    default: return null;
  }
}

export function toLogical(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const px = ((clientX - rect.left) * canvas.width) / rect.width;
  const py = ((clientY - rect.top) * canvas.height) / rect.height;
  const s = Math.min(canvas.width / LW, canvas.height / LH);
  const ox = (canvas.width - LW * s) / 2;
  const oy = (canvas.height - LH * s) / 2;
  return { x: (px - ox) / s, y: (py - oy) / s };
}

export function toClient(canvas, lx, ly) {
  const rect = canvas.getBoundingClientRect();
  const s = Math.min(canvas.width / LW, canvas.height / LH);
  const ox = (canvas.width - LW * s) / 2;
  const oy = (canvas.height - LH * s) / 2;
  return {
    x: rect.left + ((ox + lx * s) * rect.width) / canvas.width,
    y: rect.top + ((oy + ly * s) * rect.height) / canvas.height,
  };
}

const inside = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

export function hitToken(game, lx, ly) {
  const lanes = lanesFor(game);
  const coop = game.opts?.mode === 'coop';
  if (coop && (lx < 8 || lx > LW - 8 || ly < COOP_FIELD_TOP || ly > COOP_FIELD_BOTTOM)) return null;
  let best = null;
  for (const line of game.lines) {
    if (line.dead || line.cleared) continue;
    line.tokens.forEach((tok, idx) => {
      const r = tok._rect ?? tokenRect(line, idx, lanes, coop);
      if (inside(r, lx, ly)) {
        best = { lineId: line.id, idx };
        if (coop) best.player = line.tangled ? (idx < line.splitIndex ? 0 : 1) : line.lane;
      }
    });
  }
  return best;
}

export function hitTag(lx, ly) {
  for (let i = 0; i < PRESET_TAGS.length; i++) {
    if (inside(tagCellRect(i), lx, ly)) return i;
  }
  return -1;
}

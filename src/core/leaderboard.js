// Local leaderboard helpers (pure). Storage lives in the shell.
export const PRESET_TAGS = ['SKY', 'ACE', 'NOVA', 'BYTE', 'ECHO', 'FLUX', 'JET', 'NINE', 'ORBIT', 'PIXEL', 'RUSH', 'LOOP'];
export const BOARD_KEY = 'mergerush.board.v1';
export const MAX_ENTRIES = 10;

function modeOf(entry) {
  return entry.mode ?? 'solo';
}

function topEntries(board) {
  const counts = new Map();
  return board
    .filter((e) => e && PRESET_TAGS.includes(e.tag) && Number.isFinite(e.score))
    .sort((a, b) => b.score - a.score)
    .filter((e) => {
      const mode = modeOf(e);
      const count = counts.get(mode) ?? 0;
      counts.set(mode, count + 1);
      return count < MAX_ENTRIES;
    });
}

export function addEntry(board, entry) {
  return topEntries([...(board ?? []), entry]);
}

export function parseBoard(raw) {
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return topEntries(v);
  } catch {
    return [];
  }
}

export function serializeBoard(board) {
  const entries = board ?? [];
  return JSON.stringify(Array.isArray(entries)
    ? entries.map((e) => e && typeof e === 'object' && !Array.isArray(e) && e.mode == null ? { ...e, mode: 'solo' } : e)
    : entries);
}

// Daily #1: entries carry a day stamp (yyyy-mm-dd, local). The attract
// screen shows today's best, falling back to the all-time #1 for that mode.
export function dailyTop(board, todayStamp, mode = 'solo') {
  if (!board?.length) return null;
  const modeEntries = board.filter((e) => modeOf(e) === mode);
  const todays = modeEntries.filter((e) => e.day === todayStamp);
  return (todays[0] ?? modeEntries[0] ?? null);
}

export function dayStamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

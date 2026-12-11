// Local leaderboard helpers (pure). Storage lives in the shell.
export const PRESET_TAGS = ['SKY', 'ACE', 'NOVA', 'BYTE', 'ECHO', 'FLUX', 'JET', 'NINE', 'ORBIT', 'PIXEL', 'RUSH', 'LOOP'];
export const BOARD_KEY = 'mergerush.board.v1';
export const MAX_ENTRIES = 10;

export function addEntry(board, entry) {
  const next = [...(board ?? []), entry]
    .filter((e) => e && PRESET_TAGS.includes(e.tag) && Number.isFinite(e.score))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_ENTRIES);
  return next;
}

export function parseBoard(raw) {
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v
      .filter((e) => e && PRESET_TAGS.includes(e.tag) && Number.isFinite(e.score))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

export function serializeBoard(board) {
  return JSON.stringify(board ?? []);
}

// Daily #1: entries carry a day stamp (yyyy-mm-dd, local). The attract
// screen shows today's best, falling back to the all-time #1.
export function dailyTop(board, todayStamp) {
  if (!board?.length) return null;
  const todays = board.filter((e) => e.day === todayStamp);
  return (todays[0] ?? board[0]);
}

export function dayStamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

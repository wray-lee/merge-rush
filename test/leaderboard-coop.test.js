import test from 'node:test';
import assert from 'node:assert/strict';
import { addEntry, dailyTop, MAX_ENTRIES, parseBoard, serializeBoard } from '../src/core/leaderboard.js';

const today = '2026-12-12';
const yesterday = '2026-12-11';

test('daily top separates modes and treats legacy entries as solo', () => {
  const legacy = { tag: 'SKY', score: 800, day: today };
  const coop = { tag: 'ACE', score: 700, day: today, mode: 'coop' };
  const solo = { tag: 'NOVA', score: 600, day: today, mode: 'solo' };
  const board = [legacy, coop, solo];

  assert.equal(dailyTop(board, today), legacy);
  assert.equal(dailyTop(board, today, 'solo'), legacy);
  assert.equal(dailyTop(board, today, 'coop'), coop);
  assert.equal(dailyTop([coop], today), null);
  assert.equal(dailyTop([legacy, solo], today, 'coop'), null);
  assert.equal(dailyTop([], today, 'coop'), null);
  assert.equal(dailyTop(null, today, 'coop'), null);
});

test('daily top falls back only to the same mode when today has no scores', () => {
  const solo = { tag: 'SKY', score: 1000, day: today, mode: 'solo' };
  const coop = { tag: 'ACE', score: 900, day: yesterday, mode: 'coop' };
  const lowerCoopToday = { tag: 'NOVA', score: 100, day: today, mode: 'coop' };

  assert.equal(dailyTop([solo, coop], today, 'coop'), coop);
  assert.equal(dailyTop([solo, coop, lowerCoopToday], today, 'coop'), lowerCoopToday);
  assert.equal(dailyTop([solo], yesterday, 'coop'), null);
  assert.equal(dailyTop([coop, solo], yesterday), solo);
});

test('storage writes a mode without changing inserted entry identity', () => {
  const entry = { tag: 'SKY', score: 100, day: today };
  const coop = { tag: 'ACE', score: 50, day: today, mode: 'coop' };
  const board = addEntry(addEntry([], entry), coop);
  assert.equal(board[0], entry);
  assert.equal(board[1], coop);
  const stored = JSON.parse(serializeBoard(board));
  assert.equal(stored[0].mode, 'solo');
  assert.equal(stored[1].mode, 'coop');
  assert.equal(entry.mode, undefined);
  const loaded = parseBoard(JSON.stringify(stored));
  assert.equal(dailyTop(loaded, today).score, 100);
  assert.equal(dailyTop(loaded, today, 'coop').score, 50);
  assert.equal(dailyTop(parseBoard(JSON.stringify([entry])), today).score, 100);
});

test('top 10 capacity is independent per mode for additions and parsing', () => {
  let board = [];
  for (let i = 0; i < MAX_ENTRIES + 2; i++) {
    board = addEntry(board, { tag: 'SKY', score: 1000 + i, day: today });
    board = addEntry(board, { tag: 'ACE', score: i, day: today, mode: 'coop' });
  }
  assert.equal(board.length, MAX_ENTRIES * 2);
  assert.equal(board.filter((e) => (e.mode ?? 'solo') === 'solo').length, MAX_ENTRIES);
  assert.equal(board.filter((e) => e.mode === 'coop').length, MAX_ENTRIES);
  assert.equal(dailyTop(board, today, 'coop').score, MAX_ENTRIES + 1);
  assert.deepEqual(board.map((e) => e.score), [...board].map((e) => e.score).sort((a, b) => b - a));
  const explicitSolo = { tag: 'NOVA', score: 2000, day: today, mode: 'solo' };
  board = addEntry(board, explicitSolo);
  assert.equal(board.length, MAX_ENTRIES * 2);
  assert.equal(dailyTop(board, today), explicitSolo);
  assert.equal(parseBoard(serializeBoard(board)).length, MAX_ENTRIES * 2);

  const raw = [];
  for (let i = 0; i < MAX_ENTRIES + 2; i++) {
    raw.push({ tag: 'SKY', score: 1000 + i, day: today });
    raw.push({ tag: 'ACE', score: i, day: today, mode: 'coop' });
  }
  raw.push({ tag: 'INVALID', score: 9999, mode: 'coop' });
  const parsed = parseBoard(JSON.stringify(raw));
  assert.equal(parsed.length, MAX_ENTRIES * 2);
  assert.equal(dailyTop(parsed, today, 'coop').score, MAX_ENTRIES + 1);
  assert.deepEqual(parseBoard('not json'), []);
});
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_KEY } from '../src/core/leaderboard.js';
import { createBot } from '../src/core/bot.js';
import { createGame, startRun, update } from '../src/core/game.js';
import { STABILITY_SHIP_COST } from '../src/core/scoring.js';

let instance = 0;

async function demoShell(search = '?seed=1', waitForDemo = true) {
  let now = 100, nextFrame, pads = [];
  const listeners = new Map(), texts = [], intervals = [];
  const on = (map, type, fn) => map.set(type, [...(map.get(type) ?? []), fn]);
  const emit = (map, type, event = {}) => {
    event.preventDefault ??= () => { event.defaultPrevented = true; };
    for (const fn of map.get(type) ?? []) fn(event);
    return event;
  };
  const element = () => {
    const handlers = new Map();
    return {
      addEventListener: (type, fn) => on(handlers, type, fn),
      dispatch: (type, event) => emit(handlers, type, event),
      click() { this.dispatch('click'); },
      setAttribute(name, value) { this[name] = value; },
      focus() {},
    };
  };
  const canvas = element(), mute = element(), fullscreen = element();
  const ctx = new Proxy({ canvas, fillText(value) { texts.push(value); } }, {
    get(target, prop) { return prop in target ? target[prop] : () => {}; },
  });
  canvas.getContext = () => ctx;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1280, height: 720 });
  const hint = element();
  hint.textContent = 'Tap the odd token · Arrows/WASD + Space · or press its letter';
  const elements = { game: canvas, btnMute: mute, btnFs: fullscreen, mirror: element(), health: element(), hint };
  const document = {
    getElementById: (id) => elements[id],
    fullscreenElement: null,
    documentElement: { requestFullscreen() { document.fullscreenElement = this; return Promise.resolve(); } },
    exitFullscreen() { document.fullscreenElement = null; return Promise.resolve(); },
  };
  const storage = new Map([[BOARD_KEY, JSON.stringify([{ tag: 'SKY', score: 100 }])]]);
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: { devicePixelRatio: 1, addEventListener: (type, fn) => on(listeners, type, fn) } },
    document: { configurable: true, value: document },
    location: { configurable: true, value: { search } },
    navigator: { configurable: true, value: { getGamepads: () => pads } },
    performance: { configurable: true, value: { now: () => now } },
    localStorage: { configurable: true, value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    } },
    addEventListener: { configurable: true, value: (type, fn) => on(listeners, type, fn) },
    requestAnimationFrame: { configurable: true, value: (fn) => { nextFrame = fn; } },
  });
  const nativeSetInterval = globalThis.setInterval;
  globalThis.setInterval = (fn, delay) => { intervals.push({ fn, delay, next: now + delay }); };
  try { await import(`../src/main.js?test=${instance++}`); }
  finally { globalThis.setInterval = nativeSetInterval; }
  const frame = () => {
    now += 100; texts.length = 0;
    for (const timer of intervals) if (now >= timer.next) { timer.next += timer.delay; timer.fn(); }
    nextFrame(now);
  };
  if (waitForDemo) {
    for (let i = 0; i < 200; i++) frame();
    assert.equal(window.__game().demo, true);
  }
  return {
    canvas, mute, fullscreen, hint, document, storage, texts, frame,
    key: (key, type = 'keydown') => emit(listeners, type, { key }),
    setPads: (value) => { pads = value; },
    game: () => window.__game(),
  };
}

test('mute keys work during the demo without starting a human run', async () => {
  const shell = await demoShell();
  shell.key('m');
  assert.equal(shell.mute.textContent, 'Sound: Off');
  assert.equal(shell.mute['aria-pressed'], 'true');
  assert.equal(shell.game().demo, true);
  shell.key('M');
  assert.equal(shell.mute.textContent, 'Sound: On');
  assert.equal(shell.game().demo, true);
});

test('escape opens the operator reset during the demo without starting a human run', async () => {
  const shell = await demoShell();
  shell.key('Escape');
  assert.equal(shell.game().demo, true);
  for (let i = 0; i < 32; i++) shell.frame();
  assert.ok(shell.texts.includes('RESET LEADERBOARD?'));
  shell.key('Escape', 'keyup');
  shell.key('Enter');
  assert.equal(shell.storage.has(BOARD_KEY), false);
  assert.equal(shell.game().demo, true);
});

test('sound and fullscreen buttons operate without interrupting the demo', async () => {
  const shell = await demoShell();
  shell.mute.click();
  assert.equal(shell.mute.textContent, 'Sound: Off');
  assert.equal(shell.game().demo, true);
  shell.fullscreen.click();
  assert.equal(shell.document.fullscreenElement, shell.document.documentElement);
  assert.equal(shell.game().demo, true);
  shell.fullscreen.click();
  assert.equal(shell.document.fullscreenElement, null);
  assert.equal(shell.game().demo, true);
});

test('other keys, canvas taps and gamepad input start a human run during the demo', async () => {
  for (const input of ['key', 'tap', 'button', 'axis']) {
    const shell = await demoShell();
    if (input === 'key') shell.key('ArrowLeft');
    if (input === 'tap') shell.canvas.dispatch('pointerdown', { clientX: 100, clientY: 100 });
    if (input === 'button') shell.setPads([{ index: 0, buttons: [{ pressed: true }], axes: [0, 0] }]);
    if (input === 'axis') shell.setPads([{ index: 0, buttons: [], axes: [0.8, 0] }]);
    if (input === 'button' || input === 'axis') shell.frame();
    assert.equal(shell.game().state, 'countdown', input);
    assert.equal(shell.game().demo, false, input);
  }
});

test('2 key and second gamepad A select co-op; other input uses the booth default', async () => {
  for (const [search, input, mode] of [
    ['?seed=1', '2', 'coop'],
    ['?seed=1', 'second-pad', 'coop'],
    ['?seed=1', 'x', 'solo'],
    ['?seed=1&mode=coop', 'x', 'coop'],
  ]) {
    const shell = await demoShell(search, false);
    if (input === 'second-pad') {
      shell.setPads([null, { index: 1, buttons: [{ pressed: true }], axes: [0, 0] }]);
      shell.frame();
    } else shell.key(input);
    assert.equal(shell.game().state, 'countdown');
    assert.equal(shell.game().mode, mode, `${search}: ${input}`);
  }
});

test('attract tap zones explicitly choose solo or co-op regardless of the default', async () => {
  for (const [search, x, mode] of [
    ['?seed=1', 880, 'coop'],
    ['?seed=1&mode=coop', 400, 'solo'],
    ['?seed=1&mode=coop', 100, 'coop'],
  ]) {
    const shell = await demoShell(search, false);
    shell.canvas.dispatch('pointerdown', { clientX: x, clientY: 640 });
    assert.equal(shell.game().state, 'countdown');
    assert.equal(shell.game().mode, mode);
  }
});

test('footer follows mode changes and preserves the mirror message', async () => {
  const solo = 'Tap the odd token · Arrows/WASD + Space · or press its letter';
  const coop = 'P1: WASD + Space · P2: Arrows + Enter · or tap';
  const shell = await demoShell('?seed=1', false);
  assert.equal(shell.hint.textContent, solo);
  shell.key('2');
  assert.equal(shell.hint.textContent, coop);
  for (let i = 0; i < 1400 && (i === 0 || shell.game().state !== 'attract'); i++) {
    if (i % 40 === 0) shell.key('x');
    shell.frame();
  }
  assert.equal(shell.game().state, 'attract');
  assert.equal(shell.hint.textContent, solo);

  const configured = await demoShell('?seed=1&mode=coop', false);
  assert.equal(configured.hint.textContent, coop);
  configured.canvas.dispatch('pointerdown', { clientX: 400, clientY: 640 });
  assert.equal(configured.hint.textContent, solo);

  const mirror = await demoShell('?leaderboard=1&mode=coop', false);
  mirror.frame();
  assert.equal(mirror.hint.textContent, 'Mirror leaderboard — updates live via storage events.');
});

test('after a co-op run the next human run uses the configured default', async () => {
  for (const [search, expected] of [['?seed=1', 'solo'], ['?seed=1&mode=coop', 'coop']]) {
    const shell = await demoShell(search, false);
    shell.key('2');
    for (let i = 0; i < 1400 && (i === 0 || shell.game().state !== 'attract'); i++) {
      if (i % 40 === 0) shell.key('x');
      shell.frame();
    }
    assert.equal(shell.game().state, 'attract');
    shell.key('x');
    assert.equal(shell.game().mode, expected);
  }
});

test('co-op keyboard and both gamepads move and select independently', async () => {
  const shell = await demoShell('?seed=1', false);
  shell.key('2');
  for (let i = 0; i < 32; i++) shell.frame();
  assert.equal(shell.game().state, 'play');
  assert.deepEqual(shell.game().cursors.map((cursor) => cursor.idx), [0, 0]);
  shell.key('d'); shell.key('ArrowRight');
  assert.deepEqual(shell.game().cursors.map((cursor) => cursor.idx), [1, 1]);
  const pad = (index, button) => ({ index, buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === button })), axes: [0, 0] });
  shell.setPads([pad(0, 15), pad(1, 15)]); shell.frame();
  assert.deepEqual(shell.game().cursors.map((cursor) => cursor.idx), [2, 2]);
  shell.setPads([pad(0, -1), pad(1, -1)]); shell.frame();
  const taps = shell.game().taps;
  shell.setPads([pad(0, 0), pad(1, 0)]); shell.frame();
  assert.equal(shell.game().taps, taps + 2);
  shell.key('a'); shell.key('ArrowLeft');
  shell.key(' '); shell.key('/');
  assert.equal(shell.game().taps, taps + 4);
});

test('bot URL starts and plays a normal-speed run without idle abort', async () => {
  for (const skill of [0, 0.5, 1]) {
    const shell = await demoShell(`?seed=1&bot=${skill}`, false);
    const game = createGame(1), bot = createBot(1, skill);
    startRun(game);
    for (let i = 0; i < 150; i++) { shell.frame(); update(game, 100, { bot }); }
    assert.equal(shell.game().state, 'play');
    assert.equal(shell.game().demo, false);
    assert.ok(shell.game().fixes > 0);
    assert.ok(shell.game().runMs >= 11000);
    for (const field of ['runMs', 'fixes', 'shipped', 'stability']) assert.equal(shell.game()[field], game[field], `${skill}: ${field}`);
  }
});

test('invalid bot URL leaves the normal demo behavior intact', async () => {
  await demoShell('?seed=1&bot=invalid');
});

test('co-op bot and soak complete merge conflicts and save to the co-op board', async () => {
  for (const search of ['?seed=1&mode=coop&bot=1', '?seed=1&mode=coop&soak=1']) {
    const shell = await demoShell(search, false);
    let merged = false;
    for (let i = 0; i < 1200 && !shell.storage.get(BOARD_KEY).includes('"mode":"coop"'); i++) {
      shell.frame();
      if (shell.texts.includes('MERGED! +750')) merged = true;
    }
    assert.ok(merged, search);
    const entries = JSON.parse(shell.storage.get(BOARD_KEY));
    assert.ok(entries.some((entry) => entry.mode === 'coop' && entry.score > 0), search);
  }
});

test('attract demos alternate solo and co-op and allow human takeover', async () => {
  const shell = await demoShell();
  assert.equal(shell.game().mode, 'solo');
  for (let i = 0; i < 1600 && !(shell.game().demo && shell.game().mode === 'coop'); i++) shell.frame();
  assert.equal(shell.game().mode, 'coop');
  assert.equal(shell.game().demo, true);
  assert.equal(shell.hint.textContent, 'P1: WASD + Space · P2: Arrows + Enter · or tap');
  shell.key('x');
  assert.equal(shell.game().mode, 'solo');
  assert.equal(shell.game().state, 'countdown');
  assert.equal(shell.hint.textContent, 'Tap the odd token · Arrows/WASD + Space · or press its letter');
});

test('shipped bug popup shows the actual stability cost', async () => {
  const shell = await demoShell('?seed=1&bot=0', false);
  let shown = false;
  for (let i = 0; i < 300 && !shown; i++) {
    shell.frame();
    shown = shell.texts.includes(`BUG SHIPPED -${STABILITY_SHIP_COST}%`);
  }
  assert.ok(shown);
});
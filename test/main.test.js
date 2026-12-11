import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_KEY } from '../src/core/leaderboard.js';
import { createBot } from '../src/core/bot.js';
import { createGame, startRun, update } from '../src/core/game.js';
import { STABILITY_SHIP_COST } from '../src/core/scoring.js';

let instance = 0;

async function demoShell(search = '?seed=1', waitForDemo = true) {
  let now = 100, nextFrame, pads = [];
  const listeners = new Map(), texts = [];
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
  const elements = { game: canvas, btnMute: mute, btnFs: fullscreen, mirror: element(), health: element() };
  const document = {
    getElementById: (id) => elements[id],
    fullscreenElement: null,
    documentElement: { requestFullscreen() { document.fullscreenElement = this; return Promise.resolve(); } },
    exitFullscreen() { document.fullscreenElement = null; return Promise.resolve(); },
  };
  const storage = new Map([[BOARD_KEY, JSON.stringify([{ tag: 'SKY', score: 100 }])]]);
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: { devicePixelRatio: 1 } },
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
  await import(`../src/main.js?test=${instance++}`);
  const frame = () => { now += 100; texts.length = 0; nextFrame(now); };
  if (waitForDemo) {
    for (let i = 0; i < 200; i++) frame();
    assert.equal(window.__game().demo, true);
  }
  return {
    canvas, mute, fullscreen, document, storage, texts, frame,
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

test('shipped bug popup shows the actual stability cost', async () => {
  const shell = await demoShell('?seed=1&bot=0', false);
  let shown = false;
  for (let i = 0; i < 300 && !shown; i++) {
    shell.frame();
    shown = shell.texts.includes(`BUG SHIPPED -${STABILITY_SHIP_COST}%`);
  }
  assert.ok(shown);
});
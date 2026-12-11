# MERGE RUSH: Glitch Hunt

A 90-second booth mini game for the Cloud9 x JetBrains hackathon (Category 3: Event Mini Game).

Two players race a runaway build timer, spotting pattern-breaking glitches in a fake code editor at esports speed. It looks like debugging, but non-programmers only see spot-the-difference shape hunting with a combo meter.

## Run it

No build step, no dependencies, no network calls at runtime.

```sh
# any static server works, e.g.
npx serve .
# or
npm run serve   # http://localhost:8765
```

Vanilla JS + Canvas 2D. ES modules only.

## How to play (solo, M0)

- Code lines scroll down toward the **SHIP IT** gate. Each line is a short repeating pattern of shape tokens with a letter label.
- Exactly one token per line is corrupted (wrong shape, red squiggle, jitter). Tap it — or move the cursor with arrows/WASD and press Space/Enter, or press the token's letter directly — before it ships.
- A shipped bug costs 2% build stability; hitting 0 crashes the run. Wrong taps break your combo and cost 1.5% stability.
- Combo multiplier rises every 5 clean fixes (x1 → x5). Golden **REFACTOR** tokens clear their whole line for 500 points.
- 90-second run: warm-up (1 lane, tutorial first line) → escalation (2 lanes, decoys) → release crunch (faster, double glitches, golden tokens) → final rush.

## Booth features

- **Attract mode**: after 20 s idle on the title, an autopilot plays a demo behind a banner; the leaderboard rotates in. Any input interrupts it.
- **Idle abort**: 8 s without input mid-run aborts with no score saved. Score screen times out after 15 s back to title.
- **Tag pick**: after a run, pick one of 12 preset tags (no free text). Auto-saves after 12 s with the highlighted tag.
- **Leaderboard**: top 10 in `localStorage`, daily #1 shown on attract. Hold **Esc 3 s** on the title (plus confirm) to reset the board.
- **`?leaderboard=1`** opens a mirror view that live-updates via `storage` events.
- **`?soak=1`** runs autopilot forever with an on-screen health readout (fps, object counts, heap).
- **`?seed=N`** makes a run fully deterministic (used by tests).
- **`?bot=0.5`** starts a normal-speed skill-bot run; values from 0 to 1 control its skill. Combine with `?seed=N` for a repeatable run.
- Fullscreen and mute toggles (mute: `M` key too).

## Controls

- Pointer (mouse/touch): tap tokens directly. Tokens are ≥56 px at 1080p.
- Keyboard: arrows/WASD cursor + Space/Enter; or the letter printed on the token for a direct hit.
- Gamepad: D-pad / left stick + A (Cross) select, B (Circle) back/abort — polled each frame; disconnect falls back to keyboard.

## Layout

```
index.html
style.css
src/
  main.js          booth shell: loop, input wiring, storage, idle timers
  render.js        Canvas 2D drawing, HUD, screens (code-drawn vector art only)
  input.js         pointer hit-testing shared geometry
  audio.js         WebAudio synth blips (no audio files)
  storage.js       localStorage leaderboard persistence
  core/            pure, node-testable logic (no DOM)
    rng.js         seeded RNG (mulberry32)
    bot.js         seeded skill-based bot
    pattern.js     pattern + line generation (glitches, decoys, golden)
    scoring.js     combo, points, stability, ranks
    schedule.js    90s phase timeline / spawn schedule
    game.js        state machine + run simulation, one resetRun()
    leaderboard.js pure board helpers (preset tags, top-10, daily top)
test/
  core.test.js     node --test unit tests
```

State machine: `attract → countdown → play → finished|crash → tagpick → leaderboard → attract`. One `resetRun()` reinitialises a run from the seed on run end, abort and mode select, so every player starts from an identical game.

## Tests

```sh
npm test   # node --test over src/core
```

Covers: exactly-one-glitch (or two on double-glitch lines), decoys never breaking the pattern, combo/stability/shipped-bug maths, `resetRun()` idempotence under a fixed seed, and the spawn schedule vs phases.

## Status

M0: solo core loop. Co-op (split field, dual-tap merge conflict) is a later milestone; `opts.mode` already threads through `resetRun()` as its hook.

Prototype built with an AI coding agent, Claude Code.

## License

MIT

# MERGE RUSH: Glitch Hunt

A 90-second booth mini game for the Cloud9 x JetBrains hackathon (Category 3: Event Mini Game).

**Play in the browser:** https://blog.wray7.top/merge-rush/ (keyboard, mouse, touch or gamepad; press 2 on the title screen for co-op)

**Demo video (2:16):** https://youtu.be/evxwJXnL2y8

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

## How to play

- Code lines scroll down toward the **SHIP IT** gate. Each line is a short repeating pattern of shape tokens with a letter label.
- Exactly one token per line is corrupted (wrong shape, red squiggle, jitter). Tap it — or move the cursor with arrows/WASD and press Space/Enter, or press the token's letter directly — before it ships.
- A shipped bug costs 2% build stability; hitting 0 crashes the run. Wrong taps break your combo and cost 1.5% stability.
- Combo multiplier rises every 5 clean fixes (x1 → x5). Golden **REFACTOR** tokens clear their whole line for 500 points.
- 90-second run: warm-up (1 lane, tutorial first line) → escalation (2 lanes, decoys) → release crunch (faster, double glitches, golden tokens) → final rush.
- Choose **2P CO-OP** on the title screen, press **2**, or press A on the second gamepad. Both lanes start immediately; each player fixes their half of a merge conflict within 1.2 seconds for 750 points.

## Booth features

- **Attract mode**: after 20 s idle on the title, an autopilot alternates solo and co-op demos behind a banner; the leaderboards rotate in. Any input interrupts it.
- **Idle abort**: 8 s without input mid-run aborts with no score saved. Score screen times out after 15 s back to title.
- **Tag pick**: after a run, pick one of 12 preset tags (no free text). Auto-saves after 12 s with the highlighted tag.
- **Leaderboard**: separate solo and co-op top 10s in `localStorage`, daily #1 shown on attract. Hold **Esc 3 s** on the title (plus confirm) to reset both boards.
- **`?leaderboard=1`** opens a mirror view that live-updates via `storage` events.
- **`?soak=1`** runs autopilot forever with an on-screen health readout (fps, object counts, heap).
- **`?mode=coop`** defaults new runs to co-op; combine with `?soak=1` or `?bot=0.5` for co-op autopilot.
- **`?seed=N`** makes a run fully deterministic (used by tests).
- **`?bot=0.5`** starts a normal-speed skill-bot run; values from 0 to 1 control its skill. Combine with `?seed=N` for a repeatable run.
- Fullscreen and mute toggles (mute: `M` key too).

## Controls

- Pointer (mouse/touch): tap tokens directly. Tokens are ≥56 px at 1080p.
- Keyboard: arrows/WASD cursor + Space/Enter; or the letter printed on the token for a direct hit.
- Gamepad: D-pad / left stick + A (Cross) select, B (Circle) back/abort — polled each frame; disconnect falls back to keyboard.
- Co-op keyboard: P1 uses WASD + Space, P2 uses arrows + Enter or `/`. Gamepad 0 controls P1 and gamepad 1 controls P2; keyboard and pointer remain available.

## Layout

```
.github/workflows/test.yml  Node test workflow
.gitignore
.junie/AGENTS.md           project guidelines
LICENSE
README.md
index.html                 game page
package.json               npm scripts and metadata
style.css                  page styling
scripts/
  serve.mjs        local static server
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
  balance.test.js          solo and co-op bot balance targets
  bot.test.js              solo skill bot
  contrast.test.js         WCAG contrast and minimum sizes
  coop-bot.test.js         co-op bot decisions
  coop.test.js             co-op game rules
  core.test.js             core game rules
  input-coop.test.js       co-op input mapping
  leaderboard-coop.test.js leaderboard modes and persistence
  main.test.js             browser shell and demo behaviour
  render.test.js           rendering smoke tests
  serve.test.js            local server path safety and content types
  subpath.test.js          sub-path-safe browser URLs
```

State machine: `attract → countdown → play → finished|crash → tagpick → leaderboard → attract`. One `resetRun()` reinitialises a run from the seed on run end, abort and mode select, so every player starts from an identical game.

## Tests

```sh
npm test   # node --test
```

Covers core rules (patterns, scoring, stability, reset and scheduling), deterministic bot behaviour and solo/co-op balance targets, co-op rules and input mapping, render smoke tests, browser shell behaviour, and solo/co-op leaderboard modes. It also checks WCAG AA contrast for every text and token colour, minimum token and text sizes, sub-path-safe URLs and the local server's path handling and content types.

## Status

Solo and co-op booth play, split leaderboards, alternating attract demos, and tests for balance and readability.

## How it was built

Built with **JetBrains Junie** (Junie CLI, headless). Claude Code built the first prototype. After that, Claude Code wrote a task brief for each milestone and reviewed the result, and Junie made every code change. Junie's commits carry a `Co-authored-by: Junie` trailer, and the briefs are in [`docs/junie-tasks/`](docs/junie-tasks/). The full story is in [AI_SHOWCASE.md](AI_SHOWCASE.md).

## License

MIT

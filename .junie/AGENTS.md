# MERGE RUSH: guidelines for Junie

These rules apply to every task in this repository.

## Project
- MERGE RUSH: Glitch Hunt is a 90-second booth mini game: plain HTML, CSS and ES-module JavaScript on Canvas 2D.
- There is no build step and there are no runtime dependencies. Do not add dependencies.
- Pure game logic lives in `src/core/`: no DOM, deterministic for a seed, unit-tested with `node --test`.
- `src/main.js`, `src/render.js`, `src/input.js` and `src/audio.js` form the browser shell.

## Working rules
- Run `node --test` before finishing. Every test must pass.
- Put new logic in `src/core/` when it can be tested there, and add a test for it.
- Solo play is the default path. A change for co-op or for the booth must not change solo behaviour unless the task says so.
- `test/balance.test.js` encodes the difficulty targets. Do not weaken its assertions to make a change pass.
- Make small commits with clear messages, one per task item. Keep the commit identity configured in the repo. Do not push.
- Keep the README accurate when behaviour, controls or URL parameters change.

## Booth constraints
- Text and touch targets must be readable from a distance: tokens are at least 56 px at 1080p, and every text has WCAG AA contrast.
- Never tell the two players apart by colour alone; use shape and a label as well.
- The game must run offline from a static folder. Make no network calls at runtime and do not load assets from a CDN.

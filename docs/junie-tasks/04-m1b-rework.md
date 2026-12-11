Review rework for commit 166089d (balance) in MERGE RUSH. One commit. Do not change the commit identity, add dependencies, or push.

Finding: after the tuning, a shipped glitch costs 1.5 stability but a wrong tap costs 3 (STABILITY_WRONG_TAP). Tapping a clean token now hurts twice as much as letting a bug ship, so hesitating is the best strategy, and the game is called Glitch Hunt: shipped bugs should be the main threat. Measured: with the wrong-tap cost lowered to 1 and nothing else changed, skill 0.2 survives 55/64, so most of the current low-skill crashes come from wrong taps, not from shipped glitches.

Change: retune so a shipped glitch costs at least as much stability as a wrong tap, while test/balance.test.js keeps passing with its current targets (skill 0.5 survives >= 7/8 with median survivor stability <= 35 and fix rate 50-70%; skill 0.2 crashes on most seeds; skill 1.0 always survives). Use the smallest set of constant changes; a modest stability regen on a 5-streak is allowed if constants alone cannot hit the targets. Also add one assertion to the balance test that STABILITY_SHIP_COST >= STABILITY_WRONG_TAP.

Run `node --test`; all tests must pass. Finish with the constants changed (old -> new), the survival table, and the commit hash.

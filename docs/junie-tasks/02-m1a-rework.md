Review rework for the last four commits in this repo (MERGE RUSH). Fix these two findings, one commit each. Do not change the commit identity, add dependencies, or push.

1. Cleared lines now count toward MAX_LINES, and spawnLine() skips the spawn when the cap is reached. In dense phases, lingering fixed lines therefore starve new spawns, and the test "kept fixed lines are bounded by the line cap" passes with the game permanently out of new lines. Change: when the cap is reached, remove the oldest cleared line to make room; skip the spawn only when every line is still live (uncleared). Update that test so it also proves spawning continues at the cap (for example, line ids keep growing past MAX_LINES while lines.length stays <= MAX_LINES).

2. Operator keys during the attract demo. Now any key during the demo starts a run before Escape (operator reset) and M (mute) are handled, and clicking the Sound or Fullscreen buttons during the demo also starts a run. Keep Escape and M working as operator keys during the demo (they must not start a run), and remove the run start from the Sound and Fullscreen button handlers. Every other key, tap or gamepad input during the demo still starts a human run.

Run `node --test` at the end; all tests must pass. Finish with a short summary per item with the commit hash.

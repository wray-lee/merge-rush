Review rework for the co-op rendering in MERGE RUSH (commits 6a91bd4..98508d5), from headless screenshots at 1280x800. One or two commits. Do not change the commit identity, add dependencies, or push. Solo rendering must stay as it is unless a fix below applies to both modes.

1. Lines draw over the lane headers. New lines enter at the top of the field and are drawn on top of "P1 • WASD + SPACE" / "P2 • ARROWS + ENTER", so the headers become unreadable for the first second of every line, and the tangled line's "MERGE CONFLICT • BOTH PLAYERS" label is hidden while it enters. Fix: reserve a fixed header band at the top of each lane and clip the scrolling field (ctx.save/clip/restore) below that band, so lines slide in from under the band. The headers and the HUD are drawn after the clip is removed.

2. Labels collide. The "✓ FIXED" label of a line at the top of the right lane is drawn over the "P2" header, and the tangled line's label sits above the line where the header band is. Draw the "✓ FIXED" label and the "MERGE CONFLICT" label inside the line's own box area (or immediately left of the first token), so they never overlap the header band or the neighbouring lane.

3. The page footer under the canvas always says "Tap the odd token · Arrows/WASD + Space · or press its letter". During a co-op run, Arrows belong to P2, so that hint is wrong. Update the footer text from main.js on mode change: co-op shows "P1: WASD + Space · P2: Arrows + Enter · or tap", solo keeps the current text.

4. Check that the widest line (the maximum tokens of any phase) fits inside its lane in co-op with at least 8 px margin on both sides at the 1280x720 logical size; shrink token width in co-op only if it does not. Add a unit test for this fit.

Run `node --test`; all tests must pass. Finish with a short summary per item and the commit hashes.

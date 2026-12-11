Second review rework for co-op in MERGE RUSH (after 73ca086), from fresh headless screenshots at 1280x800. One commit. Do not change the commit identity, add dependencies, or push.

The header fixes work. One real problem remains, plus one small one:

1. The tangled (MERGE CONFLICT) line overlaps normal lines. spawnTangled() puts the line at y=-90 without checking where the newest lane lines are, so it lands on top of a line that spawned at nearly the same time: the boxes, labels ("MERGE CONFLICT • BOTH PLAYERS", "P1", "P2") and tokens overlap the line below. This hurts readability exactly at the crowd moment. Fix in core: only spawn the tangled line when the newest line in each lane has moved at least one full line height plus a gap below the spawn point (postpone it otherwise), and after spawning it, push both lanes' nextSpawn so the next normal lines also keep that gap behind it. Add a core test: across a full co-op run at several seeds, no two live lines whose lanes overlap (a tangled line overlaps both lanes) are ever closer vertically than one line height. Keep the number of tangled refactors per 90 s run at 4 or more.

2. Score popups for fixes near the top of the field ("+400 x4") drift up into the HUD row and overlap "STREAK". Keep popups below the HUD/header band (clamp their y or fade them out before they reach it).

Run `node --test`; all tests must pass, including the balance tests. Finish with a short summary and the commit hash.

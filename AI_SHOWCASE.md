# AI workflow story: building MERGE RUSH with Junie

MERGE RUSH: Glitch Hunt is a 90-second booth mini game. It was built by two AI coding agents with separate jobs, connected by written task briefs and a review loop:

- **Junie** (JetBrains AI Coding Agent, Junie CLI 26.12.1, headless mode) implemented every code change after the first prototype.
- **Claude Code** (Anthropic's coding agent) built the first prototype. After that it wrote each task brief for Junie, reviewed Junie's commits, ran browser checks, and sent problems back to Junie as rework tasks.

Every Junie commit carries a `Co-authored-by: Junie <junie@jetbrains.com>` trailer, so `git log` shows which agent wrote what. The task briefs are in [`docs/junie-tasks/`](docs/junie-tasks/), and the project rules Junie reads are in [`.junie/AGENTS.md`](.junie/AGENTS.md). One lesson here: in headless mode, Junie only loads `.junie/` from a trusted project. The M3 run skipped the file because the folder was not trusted yet. From M3b on, the runs pass `--trust-project`, and Junie opened the guidelines before working.

## The loop

1. **Brief.** One Markdown brief per milestone. A brief states the problem, the target that can be measured, the tests to add, and the files and behaviour that must not change.
2. **Run.** Junie runs headless from the command line, with no IDE window: `junie --task "<brief>" -p <repo>`. It reads the code, edits it, runs `node --test`, and commits each item separately.
3. **Review.** Claude Code reads the diff, reruns the tests, and checks the game in headless Edge: scripted input, screenshots, and 3-minute soak runs that record frame rate and object counts.
4. **Rework.** Each problem the review finds goes back to Junie as a new brief, with the measurement that shows it.

Each Junie run took between 2 and 9 minutes. Milestones M1 (booth fixes and balance) and M2 (co-op) took about 70 minutes of wall-clock time, review included. Through M3 (publish readiness and a booth readability pass), Junie made 25 commits, and the test suite grew from 13 to 93 tests.

## What Junie built

| Milestone | Junie's work | Tests after |
|---|---|---|
| M1a | Any input now interrupts the attract demo, fixed lines stay visible until they ship, the HUD no longer overlaps the demo banner, and the leaderboard columns are separated | 21 |
| M1b | A deterministic skill bot (`?bot=0..1`) with a reaction delay, misses and wrong taps, and balance tuned against it over 64 seeds | 36 |
| M2a | Co-op rules: a cursor per player, a merge conflict that both players must fix within 1.2 s, and separate solo and co-op leaderboards | 55 |
| M2b | Co-op input (WASD and Space for P1, arrows and Enter for P2, a gamepad per player), rendering, a mode select on the title screen, and attract demos that alternate between modes | 72 |
| M2c | Co-op balance: the co-op spawn interval made 1.4× longer, with solo left unchanged | 85 |
| M3 | Publish readiness: a test that every asset URL is relative (for GitHub Pages sub-paths), a dev server that refuses paths outside the project, and CI | 90 |
| M3b | Booth readability: WCAG contrast tests for every text and background pair the renderer uses, which found and fixed low-contrast score popups, plus minimum-size tests for tokens and text | 93 |

## What review caught

Junie's first pass was usually close, and all its tests passed. The review loop still found problems that the tests did not cover:

- **A cap that blocked spawning.** Fixed lines now stayed on screen, but they still counted toward the 12-line object cap, so in dense phases new lines stopped spawning. Junie's fix removes the oldest fixed line when the cap is reached. A test now checks that spawning continues at the cap.
- **Operator keys swallowed.** In the attract demo, any key started a run, including Escape (hold it to reset the board) and M (mute). Junie moved the operator keys ahead of the demo takeover.
- **A balance fix that rewarded hesitation.** The first tuning made a wrong tap cost twice as much as a shipped bug, so not tapping was the safest play. A trial with a lower wrong-tap cost showed that most crashes in low-skill runs came from wrong taps. Junie retuned the costs: a shipped bug now costs 2 % and a wrong tap 1.5 %. A test now enforces that a shipped bug always costs at least as much as a wrong tap.
- **Overlap visible only in screenshots.** Co-op screenshots showed new lines drawn over the lane headers, and the merge conflict line landing on top of other lines. Junie clipped the playfield and made the merge conflict wait for free space in both lanes. A test now checks the spacing across whole runs.
- **Co-op harder than solo.** Bot sweeps showed a mid-skill bot finishing 69 % of co-op runs but every solo run. Junie lengthened the co-op spawn interval. The co-op targets are now in the balance tests.

## Numbers that guard the game

`test/balance.test.js` runs the skill bot over 64 seeds, at both 100 ms and 16 ms steps, and asserts these targets:

| Bot skill | Solo runs finished | Co-op runs finished |
|---|---|---|
| 0.2 (near idle) | 0 of 64 | a few |
| 0.5 (average first-timer) | 63–64 of 64 | 63–64 of 64 |
| 1.0 | 64 of 64 | 64 of 64, about 5 merges per run |

The headless soak at `?bot=0.5` ran 3 minutes at about 80 fps with 0 page errors. Object counts stayed under the cap, and the heap stayed at about 2–3 MB.

## Tips for other teams

- Give the agent a target it can measure ("the bot at skill 0.5 finishes at least 7 of 8 seeds"), not a feeling ("make it easier"). Then ask it to turn that target into a test.
- Write down what must not change ("solo balance stays exactly as it is"). Junie respected these lines every time.
- Look at screenshots as well as test results. The two layout bugs above passed every unit test.
- Keep briefs and project rules in the repo. `.junie/AGENTS.md` meant each brief only had to describe the new work. In headless runs, pass `--trust-project`, or Junie skips that folder.

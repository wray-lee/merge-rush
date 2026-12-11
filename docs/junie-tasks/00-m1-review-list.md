# MERGE RUSH M1 fix list (from my M0 gate + eval frames, 2026-12-12 01:35)

Build M1 with a JetBrains tool for real (Junie CLI / WebStorm+Air), and record which tool did which item.

P0
1. A tap or key press during the attract DEMO run does nothing. The demo is state play/countdown with demo=true. onAnyInput only handles state 'attract', and startHuman() returns early when state === 'play'. The banner "PRESS ANY BUTTON OR TAP TO PLAY" therefore lies until the demo ends. Fix: any input while game.demo === true -> resetRun + human run. Add a core/state test and a golden-path step that taps 25 s after load.
2. Balance: the eval capture found that a player fixing about 60% of glitches crashes at about 40 s. That is 8% stability per shipped bug against about 80 glitches. A booth first-timer must usually reach the end. Target: a 50% fix rate survives with low stability; only near-idle play crashes. Options: 4-5% per shipped bug, a slower warm-up, stability regen on 5-streaks. Tune with the bot below.
3. Fixed lines vanish at once, so the field looks empty (eval_t40/t70). Spectators cannot see progress. Fixed lines should keep scrolling, marked green "fixed", until SHIP IT. Cap the objects.

P1
4. The attract banner (render.js:274-277, y=67) overlaps the HUD "x5 COMBO" text. Move it or hide the combo HUD in demo.
5. The leaderboard header has RANK and TAG crowded ("RANKTAG"). Fix the column widths.
6. Add ?bot=<skill 0..1> to the autopilot: reaction delay, miss rate, wrong taps, all from the same core logic. Use it for balance tuning and for a realistic soak. The current soak is vacuous: a perfect bot keeps lines at 0. Run the 30-min soak at bot=0.5 with assertions on object caps and fps.

Then: co-op mode (split lanes, shared stability, the tangled-merge dual tap within 1.2 s), a non-programmer readability check on dense frames, and the video.

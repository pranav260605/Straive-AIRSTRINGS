# AIRSTRINGS — QA Checklist

Legend: **A** = covered by automated test (Vitest) · **S** = smoke-tested in headless Chromium during the build (see README "Verification status") · **M** = manual test required, **not performed** by the author.

| # | Scenario | How to check | Status |
|---|---|---|---|
| 1 | Webcam permission granted | Start camera → allow | S (Chromium fake camera: stream started, model-load step reached) · M with real camera |
| 2 | Webcam permission denied | Block camera → Start camera | A (error classification) · M (UI banner) |
| 3 | No webcam present | Machine without camera → Start camera | A (error classification) · M |
| 4 | One hand detected | One hand in view | A (engine stays inactive, status text) · M with real tracking |
| 5 | Two hands detected | Show both hands, spread | A (creation threshold, hold time) · M with real tracking |
| 6 | Temporary hand loss | Hide a hand for < 0.3 s, then > 0.3 s | A (associator hold/drop, no plucks from stale hands) · M |
| 7 | Low lighting | Dim room | M (tracking quality depends on model/camera) |
| 8 | Audio initialisation | First click/keypress unlocks audio | S (AudioContext `running` after click) · M (Safari/iOS) |
| 9 | Multiple simultaneous notes | Strum all strings | A (8 plucks per strum) · S (8 voices active in demo) · M (listen) |
| 10 | Mouse fallback | Drag handles, sweep strings | S (7 plucks from a scripted mouse sweep) · A (pointer logic) |
| 11 | Keyboard fallback | A S D F G H J K | S (3 key presses → 3 plucks) · A (key guide) |
| 12 | Demo mode | Try Demo Mode, wait 60 s | S (instrument created, ~105 plucks, no sound before creation, no console errors) · A (director) |
| 13 | Mobile layout | 390×844 viewport | S (no horizontal overflow, controls reachable) · M (real phone) |
| 14 | GitHub Pages sub-path | Serve `dist` under `/some-repo-name/` | S (all assets + WASM loaded; only the absent model returned 404) · M on real Pages |
| 15 | Camera cleanup | Stop camera / close tab → camera light off | S (tracks released after failed model load) · M (check indicator light after Stop) |
| 16 | Sound quality / latency | Listen with headphones | M |
| 17 | Pitch bend | Pinch-and-pull a string | A (events) · M (feel) |
| 18 | Calibration | Tracking → Calibrate plucking | A (threshold derivation) · M |
| 19 | Performance mode | Performance button, Esc to exit | M |
| 20 | Settings persistence | Change settings, reload | A |
| 21 | Real MediaPipe tracking accuracy | Real hands, several lighting conditions | **M — not performed** |
| 22 | Cross-browser | Chrome, Edge, Firefox, Safari | **M — not performed** |
| 23 | Sway/Wave mode toggle | Controls → Play mode → Sway/Wave | S (mode switches, drone starts, no console errors) · A (SwayEngine unit tests) |
| 24 | Sway/Wave keyboard + mouse pluck | A–K keys, mouse drag + sweep in Sway mode | S (keyboard: 3/3 plucks; mouse drag+sweep: pluck fired) · A |
| 25 | Mode switch releases cleanly | Switch Sway → Strings mid-play | S (drone stops, voices reset to 0, no leftover visuals, strings keyboard still works) |
| 26 | Sway/Wave with real hand tracking | Real hands, both modes | **M — not performed** |

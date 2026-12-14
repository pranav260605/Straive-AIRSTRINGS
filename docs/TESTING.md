# Testing the orchestra

## Unit / component tests (fast)
```bash
npm run check        # lint + typecheck + 153 Vitest tests + production build
```

## Real-browser, two-player end-to-end (optional, ~90 s)
Runs the REAL pipeline — fake webcam → trackers → engines → Web Audio → WebRTC (PeerJS) — in headless Chrome
with two isolated browser contexts. Only MediaPipe is replaced by `tests/e2e/mockVision.ts`, which returns
hand landmarks you script with `window.__fakeHands = [{x, y, pinch?}]` (screen fractions). It is never part of the
shipped build.

```bash
npm i --no-save peer                       # local PeerJS signalling server (any folder works)
npx peerjs --port 9000 --host 0.0.0.0 --path /      # terminal 1
npx vite build --config vite.e2e.config.ts           # builds dist-e2e (points PeerJS at localhost:9000)
npx http-server dist-e2e -p 8080   # or: python3 -m http.server 8080 --directory dist-e2e   (terminal 2)
python3 tests/e2e/run.py                              # needs: pip install playwright; a Chrome install
```
`run.py` prints PASS/FAIL per check and writes screenshots to `tests/e2e/shots/`.

## Manual checklist for the real thing (two laptops)
See `docs/QA-CHECKLIST.md`, plus: Player 2 left hand sweeps all seven zones in order; right hand height changes
loudness; one pinch = one new sound; both hear each other; both pictures appear; stop one camera → the other
screen falls back to the status card (no black panel); Presentation Mode (P); share the tab with audio in Meet and
listen from a third device.

# Straive Gesture Orchestra — Air Guitar + Gesture Synthesizer

Two people, two browsers, one live performance, played with hands only.

- **Player 1 — Air Guitar:** the original AIRSTRINGS spatial guitar. Its engine, gestures and audio are
  untouched (`InstrumentController`, `GestureEngine`, Karplus-Strong `AudioEngine`).
- **Player 2 — Gesture Synthesizer:** a holographic, theremin-style synth (replaces the old drums).
- Each performer sees **both** people on one screen: live picture + instrument visuals for each.
- The two instruments are mixed live, peer-to-peer (WebRTC). Share the performance **tab** (with tab audio)
  in Google Meet and the audience hears and sees the whole thing — no audience connections.

## 1. How the synthesizer is played (learnable in seconds)

| Hand | Does | Detail |
|---|---|---|
| **Left hand** (left half of the picture) | Picks the chord / note | Seven glowing zones, labelled `C Dm Em F G Am Bsus4`. Slide the hand to move between them. Pitch changes only at zone borders with hysteresis, so it never jitters or jumps randomly. |
| **Right hand** (right half) | Volume + brightness | Higher = louder and brighter, lower = softer and darker. |
| **Right-hand pinch** (thumb + index) | Next sound | Cycles the five presets. One pinch = one change (1.1 s cooldown; holding a pinch never repeats). |

No camera? Click and drag on the stage (x = zone, y = volume), hold keys **1–7**, press **N** for the next sound.

### Presets (default: Warm Ambient Pad)
1. **Warm Ambient Pad** — two detuned saws + sub triangle, slow attack, long release, big reverb.
2. **Dreamy Electric Piano** — sine + bell partials, quick attack, soft sustain, echo.
3. **Deep Synth Bass** — saw + square + sine, one low root note that glides between notes.
4. **Cinematic Atmosphere** — wide open fifths, 2 s attack, 3 s release, huge reverb, slow drift.
5. **Soft Electronic Lead** — single scale notes with portamento and gentle vibrato.

Engine (`src/synth/synthEngine.ts`): per-voice ADSR (starts from silence, ramps up, releases on an
exponential tail — no clicks), smoothed filter/volume (`setTargetAtTime` everywhere), shared convolution
reverb (generated, no sample files) + feedback delay, compressor, 14-voice limit with fade-out stealing.
Held notes are never retriggered, so there are no unwanted repeated notes.

## 2. Why the two instruments sound good together

- **One shared key.** The guitar's default scale is C pentatonic (C D E G A). Those five notes sit inside
  *both* C major and its relative A minor, which hold the same seven notes. The synth can only play chords
  built from that set, so **every synth chord tone and every guitar note are in key**. The shared-key toggle
  (`C major` / `A minor`, synced between players) changes the synth's chord set and mood, never the notes.
- **The one harsh chord is removed.** The diminished chord (`B-D-F`) is voiced as an open `Bsus4`
  (B-E-B), whose notes are all in key.
- **Roles:** the guitar plays melody; the synth supplies harmony, bass or atmosphere. No rigid backing track —
  both improvise freely.
- Shared BPM, shared count-in, shared timer, independent volume sliders (*My volume* / *Their volume*) and a
  *Mute my instrument* button. (An automatic chord progression was optional in the brief and is **not** built.)

## 3. Both performers on one screen — how the video really travels

```
PLAYER 1 (guitar)                                              PLAYER 2 (synth)
 webcam → MediaPipe → InstrumentController                      webcam → MediaPipe → SynthController
          paints camera + glowing strings on its pane canvas             paints camera + zones + waves on its pane canvas
                 │ (canvas.captureStream, 640×400 @ 20 fps)                      │
         VideoBroadcaster → video track ─┐                          ┌─ video track ← VideoBroadcaster
         instrument output → audio track ┴─ ONE MediaStream ───────┴─ ONE MediaStream
                                   PeerJS media call (WebRTC, direct)
```

- **One camera, one capture.** The camera is owned by the instrument controller. We broadcast the pane
  *canvas* it already draws (camera + instrument graphics), so there is no second `getUserMedia` and no
  second tracking pipeline. The other player sees exactly what you see, including your strings / note zones.
- **One call.** The audio track and the video track go in the same PeerJS media call. The video track exists
  from the moment the room opens (it is a canvas capture), so nothing has to be renegotiated when the camera
  starts later.
- **No microphone** is ever opened. The mix contains only the instrument.
- **Receiving side:** the incoming stream is split. Audio tracks → one hidden `<audio>` element (idempotent,
  PeerJS reports a stream once per track). Video track → the remote tile's `<video>`. The remote stream is
  never routed into the outgoing mix, so there is no feedback loop and no duplicate playback.

### The layout follows what is actually arriving
A connected PeerJS session does **not** mean video is flowing. The room measures it:

| Condition | Layout |
|---|---|
| Frames from the other player are advancing **and** they report their camera on (`media-state`, sent every 1.5 s) | **Split screen**: Player 1 left, Player 2 right, identical 16:10 stages |
| Anything else (no camera yet, camera denied, no frames, other player gone) | **Local-camera layout**: your own live picture takes the main stage; the other player is a compact status card (connection, sound live/not, camera on/off, plain-English reason). The remote `<video>` is parked off-layout — **never a black panel, never a fake feed.** |

Switching never remounts your pane, so your camera and sound do not restart. It flips back to split by itself
when their video returns.

## 4. Presentation Mode (for Google Meet)
Press **P** (or *Presentation mode*; **Esc** exits). It hides settings, sliders, hints, and controls, enlarges
the combined spectrum, keeps both performer tiles with `PLAYER n — INSTRUMENT` labels, keeps BPM/time/key, and
shows a dismissible banner: **"Share this browser tab with audio enabled in Google Meet."**

**Presenter = one of the two performers** (their tab plays both instruments: own + remote). A third person
cannot present it — the room is strictly two players.
1. Both performers join the room, press **Start camera + sound**.
2. In Google Meet: *Present* → *A tab* → choose the orchestra tab → tick **Also share tab audio**.
3. Press **P**.
4. **Use headphones and mute your Meet microphone** (or the presenter's mic will pick up the speakers and echo).

## 5. Deployment / configuration
Static site, GitHub Pages, no paid services, no secrets. See `docs/DEPLOYMENT.md`.
The only deployment-time options are optional and **public** (they are compiled into the page; never put secrets in them):

| Variable | Purpose |
|---|---|
| *(none set)* | Uses PeerJS's free public broker `0.peerjs.com` (handshake only) + Google/Twilio STUN. |
| `VITE_PEER_HOST`, `VITE_PEER_PORT`, `VITE_PEER_PATH`, `VITE_PEER_SECURE` | Your own PeerJS server (`npx peerjs --port 9000`) |
| `VITE_TURN_URL`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL` | A TURN relay for strict corporate firewalls (STUN alone fails on some networks) |

## 6. What was tested, honestly

**Automated, run in this build:** `npm run lint`, `npm run typecheck`, `npm run test` (**153 tests**),
`npm run build` — all pass.

**Real-browser end-to-end** (`docs/TESTING.md`; headless Chrome, two isolated browser contexts, a local PeerJS
server, a fake webcam, and a *scripted stand-in for MediaPipe's output*): 26 checks, all passed —
create/join, role assignment, **real WebRTC audio both directions** (synth→guitar peak 0.08, guitar→synth 0.27),
**real video frames** in both split tiles, split layout on both screens, fallback to local camera + status card
when a camera stops (audio stays live), automatic return to split, presentation mode, refresh-and-rejoin of one
player, no stuck notes, zones in order without chatter, one preset change per pinch, every camera track ended on
leaving, zero console errors.

**NOT tested — please do on real machines before the talk:**
- **Real hand tracking.** The MediaPipe model could not be downloaded in the build sandbox, so the end-to-end
  run used scripted hand landmarks. All hand→sound logic is tested against those; the real model on a real
  person's hands is not. Check the zone widths and the pinch feel with your own hands (`handMapping.ts`).
- **How it sounds.** I can verify that every note is in key, envelopes are click-safe, and levels are bounded;
  I cannot listen. "Pleasant" is yours to judge — tune `presets.ts` (`gain`, `filter`, `reverb`).
- **The public PeerJS broker `0.peerjs.com`** and **NAT traversal across two real networks / corporate
  firewalls** (the e2e ran on one machine). If it fails on your network, add a TURN server (§5).
- **Google Meet** tab-audio capture. **Not tested.**
- Guitar plucking with real hands (the guitar code is unchanged; keyboard plucks, strings and the camera
  picture were verified, finger-flick plucking was not).
- Firefox / Safari (Chrome or Edge recommended; `captureStream` and `roundRect` need a current browser).

## 7. Known limitations
- Both stages are 16:10, so a 16:9 camera is cropped about 10% on the sides — keep your hands inside the picture.
- The picture the other player gets is the performance canvas (camera + graphics) at 640×400, 20 fps — chosen for
  reliable bandwidth, not cinema quality. It is not the raw webcam.
- The hand-role rule is spatial: with two hands, the left one on screen plays notes, the right one controls
  volume; with one hand, the half of the picture it is in decides. Crossing hands swaps roles.
- The key toggle offers C major / A minor only (to guarantee compatibility with the guitar's C-pentatonic
  strings, whose engine was deliberately left untouched).
- Count-in sync uses each computer's clock (loose "play together" feel, not studio sync).
- Strictly two players. PeerJS's public broker is a third-party dependency with no uptime guarantee.
- Drum code was removed from the app. A copy of the old files lives outside this project (in the delivery notes)
  and in your original ZIP, if you ever want it back.

## 8. Where things are
| Area | Files |
|---|---|
| Synth | `src/synth/` — `music.ts` (key/chords), `handMapping.ts` (hands→zones/level/pinch), `presets.ts`, `synthEngine.ts`, `synthController.ts`, `synthRenderer.ts` |
| Network | `src/network/` — `peerSession.ts` (rooms, roles, reconnect), `orchestraAudio.ts` (audio taps, remote playback, combined meter), `videoBroadcast.ts` (canvas → video track), `realPeerFactory.ts` (env config), `types.ts` |
| UI | `src/pages/orchestra/` — `PerformanceRoom.tsx` (layout logic), `PaneFrame.tsx`, `GuitarPane.tsx`, `SynthPane.tsx`, `RemoteTile.tsx`, `SharedBar.tsx`, `RoomLobby.tsx`, `OrchestraLanding.tsx` · styles `src/styles/orchestra.css` |

## 9. The dark right-hand panel (what it was, from the code)
Reading the old drum pane: the camera was drawn at 30% opacity over `#05070f`; the only picture of the player
was that dimmed canvas (the real `<video>` is the 2×2 px `.vid` element MediaPipe reads); the pads were drawn
with ~35%-alpha fills and only came alive once tracking was live; and `resize()` compared only the canvas
*width*, so a height-only change left a stretched canvas. I could not reproduce your exact screen, so treat this
as the diagnosis from the code. The synth pane draws a full-opacity camera with a light tint, seven labelled
zones, a loudness ladder, animated waves and readouts, and — before the camera starts — a coloured backdrop and
a start button, never an empty box. The orchestra's hidden tracking `<video>` now uses `.cam-source`
(`.vid` remains only for the untouched solo app).

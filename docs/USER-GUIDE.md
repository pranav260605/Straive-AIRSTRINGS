# AIRSTRINGS — User Guide

## Quick start
1. Open the app and press **Start Playing** (or **Try Demo Mode** if you have no webcam).
2. Press **Start camera** and allow access. The first start loads the on-device hand model (a few seconds).
3. Hold both palms toward the camera, arm's length away, in decent light. Skeleton points appear on your hands.
4. **Spread your hands apart** — strings appear between your palms.
5. **Flick a fingertip across a string.** Fast, deliberate crossings sound a note; slow drifting does not.

## Gestures
| Gesture | What it does |
|---|---|
| Spread both hands (≥ ~22 % of the screen width) | Creates the instrument |
| Move hands apart / together | Stretches / shrinks the string span |
| Move/tilt hands | Repositions and rotates the whole instrument |
| Fingertip crosses a string quickly | Plucks it (speed sets loudness) |
| Pinch thumb + index on a string and pull | Bends the pitch (up to ±2 semitones); release to snap-pluck |
| Bring hands together (< ~12 %) or lower them out of view | Releases the instrument — nothing new sounds |

## Sway / Wave mode (add-on)
A second playable mode, next to classic Strings. Switch with the **Play mode** toggle at the top of Controls.

Instead of parallel strings, Sway/Wave gives you a single glowing ribbon between your palms:
* **Sway** (move the hand-pair left/right) smoothly shifts the ribbon's brightness/voicing.
* **Wave** (move hands apart/together quickly) raises a tempo-like pulse.
* **Glide** (move the hand-pair up/down from where you started) bends the ribbon's drone pitch.
* **Touch/cross the ribbon** with a fingertip, the mouse or a finger on touch devices to pluck a note from the current mood's scale, same crossing-speed logic as string plucks (no accidental notes from slow drift).

Controls → **Sway** tab: four moods (Calm/Bright/Dark/Exotic, each a different scale and root note), sway/wave sensitivity, and a **Recenter** button if your sway/glide reference drifts. The same two drag-handles, and the same `A S D F G H J K` keys, work in this mode too — they pluck evenly spaced points along the ribbon instead of strings. Create/release works exactly like Strings mode (spread both hands to start, bring them together or hide them to stop); switching modes always releases whatever was ringing first.

## Without a camera
* **Mouse / touch:** drag the two round handles to move/stretch the strings; sweep across strings to pluck. Multi-touch works where the device supports it.
* **Keyboard:** `A S D F G H J K` = strings 1–8 (`L ; ' \` for strings 9–12). The on-screen key guide is clickable.
* **Demo Mode:** 60-second guided tour with **simulated** hands (clearly labelled). Pause / Restart / Exit are on the bar.

## Controls
* **Sound tab:** instrument (6 presets), master/string volume, mute, scale (Chromatic, Major, Minor, Pentatonic, Blues), strings (4/6/8/12), octave, tuning (±100 cents), decay, sustain, brightness, reverb, echo.
* **Tracking tab:** camera choice, tracking sensitivity, gesture sensitivity, **Calibrate plucking** (pluck normally for 8 s; the threshold is set from your own speed), mirror, preview, landmark visibility.
* **Visuals tab:** glow/particles on/off, performance quality (High / Balanced / Low), reset.
* **Performance:** fullscreen stage with minimal controls, large note display and a live spectrum. `Esc` exits.
* **Help:** reopens the 7-step tutorial.

## Tips
Face a light source, keep hands inside the frame, avoid busy backgrounds, and pluck with a clear wrist/finger flick. If notes are missed, raise gesture sensitivity or run calibration; if you get accidental notes, lower it.

## Privacy
Camera frames are analysed locally and never recorded, uploaded or stored. Stop the camera and the stream is released. Only preferences are saved to `localStorage`.

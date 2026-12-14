# AIRSTRINGS — Manager / Innovation Team Brief

## A. Introduction
AIRSTRINGS ("Play the Invisible") is a browser-based virtual musical instrument. With a normal laptop webcam you stretch glowing strings between your palms and play real, synthesized notes by flicking your fingers through the air. It is a creative-technology demonstrator, independent of any commercial air-guitar product.

## B. Business and innovation value
* Shows what *camera-only, zero-install, zero-hardware* gesture interfaces can do today.
* Reusable building blocks: browser hand tracking, a gesture-recognition layer, a real-time audio engine, a static-hosting pipeline.
* Strong showcase artefact for innovation days, onboarding and customer-experience discussions.

## C. Problem statement
Gesture and spatial interfaces usually need special hardware, native installs or cloud services, which slows experiments and raises privacy questions.

## D. Proposed solution
Run everything in the browser: MediaPipe hand tracking (WebAssembly), a custom gesture engine and Web Audio synthesis. Host as static files on GitHub Pages. No backend, accounts or API keys.

## E. How it works
1. Webcam frames → on-device hand landmark detection (21 points per hand, up to two hands).
2. Landmarks are smoothed and mapped to screen coordinates (mirror-aware).
3. Palm positions define the string span; fingertip motion across a string, above a speed threshold, triggers a pluck.
4. A Karplus-Strong string model (plus synth voices) renders the sound live.

## F. Architecture overview
See `docs/ARCHITECTURE.md`. Camera → tracker → associator/smoother → gesture engine → audio + canvas renderer, with a separate demo director, settings store and React UI.

## G. Technology stack
React, TypeScript, Vite, MediaPipe Tasks Vision (Hand Landmarker), Web Audio API, Canvas 2D, Vitest / React Testing Library, ESLint, GitHub Actions + GitHub Pages.

## H. Key features
Two-hand string creation and stretching · plucking and pitch bending · 6 instrument presets · 5 scales · 4/6/8/12 strings · reverb/echo/tuning · mouse, touch and keyboard fallback · 60-second guided Demo Mode · fullscreen Performance mode · privacy-first (all local).

## I. Demonstration sequence (≈5 min)
1. Open the site → **Try Demo Mode**. Point out the "DEMO MODE – simulated hands" label. Let it run the 7 stages (create → stretch → pluck → notes → instruments → finale).
2. **Exit demo**, press **Start camera**, allow access, show both hands, spread them, pluck.
3. Switch instrument and scale in the Sound tab; show **Performance** mode.
4. Show the keyboard fallback (A–K) and the Privacy section.

## J. Future opportunities
Chord/arpeggio modes and MIDI output; multiplayer or networked jams; learning mode with songs; custom gestures; installation/kiosk mode; evaluating accessibility use cases with real users.

## K. Current technical limitations
* Real-hand tracking depends on lighting, camera quality and background; fast motion can be missed on slow devices.
* Camera-mode hand tracking has **not** been validated with real hands in the automated environment where this was built — validate on your own laptop before presenting (see `QA-CHECKLIST.md`).
* Latency is bounded by camera frame rate (typically ~30 fps) plus audio output latency; it won't feel like a physical instrument.
* Pitch accuracy of the synthesis is good, but timbres are approximations, not sampled instruments.
* Mobile browsers vary; the front camera and fullscreen support differ. Mobile is best used with Demo/touch.
* Accessibility benefits are **hypotheses**, not proven; they need testing with users.

## L. Suggested next steps
1. Run the manual QA checklist on 2–3 target laptops.
2. Collect feedback from a small pilot group.
3. Decide on one extension (e.g. MIDI out or guided songs).
4. Host under the company GitHub organisation if approved.

---
## 2-minute presentation script
**(0:00)** "This is AIRSTRINGS — a virtual instrument you play with nothing but your hands and a laptop webcam. Let me show you." *[open Demo Mode]*

**(0:15)** "Those magenta hands are simulated for this demo — it's labelled on screen. When I switch to my camera, it will be my real hands. Watch the instrument appear: when the hands spread, glowing strings stretch between the palms."

**(0:35)** "Under the hood, a computer-vision model finds 21 points on each hand, entirely inside this browser tab. Nothing is uploaded, recorded or stored."

**(0:50)** "A gesture engine watches fingertip movement. A fast crossing of a string triggers a note; slow drifting or camera noise is ignored. That's real geometry and velocity thresholds, not a canned animation."

**(1:10)** "Each pluck is synthesized live with a physical-modelling algorithm, so it's real, polyphonic sound — acoustic, electric, harp, ambient and more." *[switch instrument]*

**(1:30)** "It's a static website: no servers, no keys, hosted on GitHub Pages, so anyone can try it with just a link. It also works with mouse, touch or keyboard."

**(1:45)** "We see potential in interactive entertainment, education and experimental music, and we'd like to test accessibility applications with real users. Next step: a small pilot. Thank you."

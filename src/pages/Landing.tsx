import { HeroStrings } from '../components/HeroStrings';
import { Logo } from '../components/Logo';

interface Props {
  onPlay: () => void;
  onDemo: () => void;
  onBack?: () => void;
}

const STEPS = [
  { t: 'Show both hands', d: 'Hold your palms up to the webcam. AIRSTRINGS finds up to two hands and 21 points on each.' },
  { t: 'Spread them apart', d: 'Glowing strings stretch between your palms. Move closer or farther and the instrument follows.' },
  { t: 'Pluck the air', d: 'Flick a fingertip across a string. Fast, deliberate crossings trigger a note — random camera noise does not.' },
  { t: 'Bend and play', d: 'Pinch a string and pull it to bend the pitch, then let go. Switch instruments any time.' },
];

const TECH = [
  ['MediaPipe Hand Landmarker', 'Runs locally in your browser (WebAssembly). 21 landmarks per hand, smoothed with a One Euro filter.'],
  ['Gesture engine', 'String-crossing geometry with speed thresholds, cooldowns, re-arm hysteresis and debouncing.'],
  ['Web Audio synthesis', 'Karplus-Strong plucked strings plus synth voices, polyphonic, with reverb, echo and a limiter.'],
  ['Static, serverless', 'React + TypeScript + Vite. No backend, no accounts, no API keys. Hosted on GitHub Pages.'],
];

export function Landing({ onPlay, onDemo, onBack }: Props) {
  return (
    <div className="landing">
      <header className="land-top">
        {onBack && (
          <button className="link back-link" onClick={onBack}>
            ← Straive Gesture Orchestra
          </button>
        )}
        <Logo />
        <a className="link" href="#how">How it works</a>
        <a className="link" href="#privacy">Privacy</a>
      </header>

      <section className="hero">
        <HeroStrings />
        <div className="hero-copy">
          <h1>
            AIRSTRINGS
            <span className="tagline">Play the Invisible.</span>
          </h1>
          <p>
            Stretch glowing strings between your palms and play real, synthesized music with nothing but your hands and a laptop webcam. No guitar, no plugins, no uploads.
          </p>
          <div className="cta-row">
            <button className="btn primary" onClick={onPlay}>Start Playing</button>
            <button className="btn ghost" onClick={onDemo}>Try Demo Mode</button>
          </div>
          <p className="fine">No webcam? Demo Mode plays itself, and the strings also respond to mouse, touch and the keyboard.</p>
        </div>
      </section>

      <section id="how" className="band">
        <h2>How it works</h2>
        <ol className="steps">
          {STEPS.map((s) => (
            <li key={s.t}>
              <h3>{s.t}</h3>
              <p>{s.d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="band alt">
        <h2>Technology</h2>
        <dl className="tech">
          {TECH.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="privacy" className="band privacy">
        <h2>Your camera stays yours</h2>
        <p>
          The camera is requested only so AIRSTRINGS can see where your hands are. Every frame is analysed on your device. Video is never recorded, uploaded or stored, and hand landmarks are never transmitted. Stop the camera at any time and the stream is released immediately. Only simple preferences (like volume) are kept in your browser.
        </p>
      </section>
      <footer className="foot">AIRSTRINGS · an original design, not affiliated with any commercial air-guitar product.</footer>
    </div>
  );
}

import { useEffect, useRef } from 'react';
import { useState } from 'react';

interface Props {
  onClose: () => void;
  onEnableCamera: () => void;
  onNextInstrument: () => void;
  cameraLive: boolean;
}

const STEPS = [
  { t: 'Welcome to AIRSTRINGS', d: 'Play invisible strings with your hands. You can use the webcam, or skip it and use Demo Mode, the mouse, touch or your keyboard.' },
  { t: 'Enable your webcam', d: 'Your camera is only used to see your hands. Video never leaves your device. Allow access when the browser asks.', action: 'camera' },
  { t: 'Show both hands to the camera', d: 'Hold both palms up, about an arm’s length from the screen, in a well-lit room. You should see skeleton points on your hands.' },
  { t: 'Spread your hands to create the instrument', d: 'Move your hands apart. Glowing strings stretch between your palms. Closer or farther changes the span.' },
  { t: 'Move your fingers across the strings', d: 'Flick a fingertip across a string, quickly and deliberately. Pinch a string and pull to bend the pitch.' },
  { t: 'Listen to the generated music', d: 'Every pluck is synthesized live in your browser. Strums trigger several strings at once. Raise the volume if you hear nothing.' },
  { t: 'Experiment with different sounds', d: 'Try another instrument, scale or number of strings in the Sound tab.', action: 'instrument' },
];

export function Tutorial({ onClose, onEnableCamera, onNextInstrument, cameraLive }: Props) {
  const [i, setI] = useState(0);
  const step = STEPS[i];
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="Tutorial">
      <div className="modal" ref={ref} tabIndex={-1}>
        <div className="progress" aria-label={`Step ${i + 1} of ${STEPS.length}`}>
          {STEPS.map((_, n) => (
            <span key={n} className={n === i ? 'cur' : n < i ? 'done' : ''} />
          ))}
        </div>
        <p className="muted">Step {i + 1} of {STEPS.length}</p>
        <h2>{step.t}</h2>
        <p>{step.d}</p>
        {step.action === 'camera' && (
          <button className="btn primary" onClick={onEnableCamera} disabled={cameraLive}>
            {cameraLive ? 'Camera is on ✓' : 'Enable webcam'}
          </button>
        )}
        {step.action === 'instrument' && (
          <button className="btn ghost" onClick={onNextInstrument}>Switch instrument</button>
        )}
        <div className="modal-actions">
          <button className="btn ghost" onClick={onClose}>{i === STEPS.length - 1 ? 'Close' : 'Skip tutorial'}</button>
          <span className="spacer" />
          <button className="btn ghost" disabled={i === 0} onClick={() => setI(i - 1)}>Back</button>
          {i < STEPS.length - 1 ? (
            <button className="btn primary" onClick={() => setI(i + 1)}>Next</button>
          ) : (
            <button className="btn primary" onClick={onClose}>Start playing</button>
          )}
        </div>
      </div>
    </div>
  );
}

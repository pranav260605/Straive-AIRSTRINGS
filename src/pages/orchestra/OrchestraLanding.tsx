import { useState } from 'react';
import { Logo } from '../../components/Logo';

interface Props {
  onCreate: () => void;
  onJoin: (code: string) => void;
  onLocalDemo: () => void;
}

export function OrchestraLanding({ onCreate, onJoin, onLocalDemo }: Props) {
  const [code, setCode] = useState('');
  return (
    <div className="orchestra-landing">
      <header className="land-top">
        <Logo withWord={false} />
        <span className="orchestra-brand">STRAIVE GESTURE ORCHESTRA</span>
        <button className="link" onClick={onLocalDemo}>Local demo (no second player)</button>
      </header>
      <section className="orchestra-hero">
        <h1>STRAIVE GESTURE ORCHESTRA</h1>
        <p className="orchestra-sub">Two people. Two instruments. No instruments at all — just your hands.</p>
        <div className="duo" aria-hidden="true">
          <div className="duo-card guitar"><b>PLAYER 1</b><span>AIR GUITAR</span><i>Pluck glowing strings in mid-air</i></div>
          <div className="duo-plus">+</div>
          <div className="duo-card synth"><b>PLAYER 2</b><span>GESTURE SYNTHESIZER</span><i>Sculpt chords and sound with a wave</i></div>
        </div>
        <div className="orchestra-cards">
          <div className="orchestra-card">
            <h2>Create performance room</h2>
            <p>You become <b>Player 1 — Air Guitar</b>. A room code appears for your synthesizer player to join.</p>
            <button className="btn primary" onClick={onCreate}>Create performance room</button>
          </div>
          <div className="orchestra-card">
            <h2>Join performance room</h2>
            <p>Enter the room code your guitarist shared. You join as <b>Player 2 — Gesture Synthesizer</b>.</p>
            <input
              className="room-code-input"
              placeholder="ROOM CODE"
              value={code}
              maxLength={8}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => e.key === 'Enter' && code.trim() && onJoin(code)}
            />
            <button className="btn primary" disabled={!code.trim()} onClick={() => onJoin(code)}>
              Join performance room
            </button>
          </div>
        </div>
        <p className="orchestra-fine">
          Played entirely with your hands in front of a webcam. No app installs, no accounts. A second player and a modern
          browser (Chrome or Edge recommended) are all you need.
        </p>
      </section>
    </div>
  );
}

import type { ReactNode } from 'react';

interface Props {
  player: 1 | 2;
  title: string;
  accent: 'guitar' | 'synth';
  /** small status chips shown on the right of the header */
  badges?: ReactNode;
  /** everything inside the 16:10 stage: canvas / video, overlays */
  children: ReactNode;
  controls?: ReactNode;
  hint?: ReactNode;
  /** presentation mode: hide controls and hints, keep the identity header */
  presenting?: boolean;
  className?: string;
}

/**
 * One performer's tile. Every tile — local or remote, guitar or synth — has the same 16:10 stage
 * (sized with container-query units so it always fits its slot without scrolling), so the picture
 * a player sends is exactly the shape the other side shows it in.
 */
export function PaneFrame({ player, title, accent, badges, children, controls, hint, presenting, className }: Props) {
  return (
    <div className={`pane ${accent}-pane${className ? ' ' + className : ''}`}>
      <div className="pane-head">
        <span className="player-tag">PLAYER {player}</span>
        <h3>{title}</h3>
        <span className="spacer" />
        {badges}
      </div>
      <div className="pane-stage-wrap">
        <div className="pane-stage">{children}</div>
      </div>
      {!presenting && controls && <div className="pane-controls">{controls}</div>}
      {!presenting && hint && <p className="pane-hint">{hint}</p>}
    </div>
  );
}

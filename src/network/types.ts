/** Player 1 is the air guitar, Player 2 is the gesture synthesizer. */
export type InstrumentRole = 'guitar' | 'synth';
export type RoomStatus = 'idle' | 'creating' | 'waiting' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';

export const ROLE_INFO: Record<InstrumentRole, { player: 1 | 2; short: string; title: string; upper: string }> = {
  guitar: { player: 1, short: 'Guitar', title: 'Air Guitar', upper: 'AIR GUITAR' },
  synth: { player: 2, short: 'Synthesizer', title: 'Gesture Synthesizer', upper: 'GESTURE SYNTHESIZER' },
};

export type RoomMessage =
  | { type: 'hello'; role: InstrumentRole }
  | { type: 'role-ack'; role: InstrumentRole }
  | { type: 'role-reject'; reason: string }
  | { type: 'transport'; action: 'count-in' | 'start' | 'stop'; bpm: number; startAt: number }
  | { type: 'bpm'; bpm: number }
  /** Shared key. The two modes (C major / A minor) hold the same seven notes, so the guitar's C pentatonic always fits. */
  | { type: 'key'; mode: 'major' | 'minor' }
  /** What the sender is actually capturing right now — receivers use it to decide the layout, not just that a call exists. */
  | { type: 'media-state'; camera: boolean; audio: boolean }
  | { type: 'leave' };

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PerformanceRoom } from '../src/pages/orchestra/PerformanceRoom';
import type { PeerSession, PeerSessionCallbacks } from '../src/network/peerSession';
import type { RoomStatus } from '../src/network/types';

class RO {
  observe() {}
  disconnect() {}
  unobserve() {}
}
(globalThis as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO;
HTMLCanvasElement.prototype.getContext = (() => new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true })) as never;
window.matchMedia ??= (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as never;
(globalThis as unknown as { requestAnimationFrame: (cb: FrameRequestCallback) => number }).requestAnimationFrame = () => 0;
(globalThis as unknown as { cancelAnimationFrame: (h: number) => void }).cancelAnimationFrame = () => {};

/** Minimal stand-in for the connected PeerSession handed over from the lobby. */
function fakeSession(status: RoomStatus = 'connected') {
  let cb: PeerSessionCallbacks | null = null;
  const sent: unknown[] = [];
  const session = {
    status,
    remoteRole: 'synth',
    setCallbacks: (c: PeerSessionCallbacks) => (cb = c),
    send: (m: unknown) => sent.push(m),
    attachLocalStream: vi.fn(),
  } as unknown as PeerSession;
  return { session, sent, cb: () => cb! };
}

const layout = (c: HTMLElement) => c.querySelector('.room-stage')?.getAttribute('data-layout');

describe('PerformanceRoom — two-player stage follows what is really arriving', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('labels both performers: Player 1 Air Guitar and Player 2 Gesture Synthesizer', () => {
    const { session } = fakeSession();
    render(<PerformanceRoom code="AB3CD" role="guitar" session={session} onLeave={vi.fn()} />);
    expect(screen.getAllByText('AIR GUITAR').length).toBeGreaterThan(0);
    expect(screen.getAllByText('GESTURE SYNTHESIZER').length).toBeGreaterThan(0);
    expect(screen.getByText('PLAYER 1')).toBeInTheDocument();
    expect(screen.getAllByText('PLAYER 2').length).toBeGreaterThan(0);
  });

  it('a connected peer alone is NOT enough for split-screen: falls back to the local stage + status card, never an empty panel', () => {
    const { session, cb } = fakeSession();
    const { container } = render(<PerformanceRoom code="AB3CD" role="guitar" session={session} onLeave={vi.fn()} />);
    expect(layout(container)).toBe('solo');
    expect(container.querySelector('.remote-card')).not.toBeNull();
    // the other player even claims their camera is on — but no frames are measured arriving
    act(() => cb().onMessage({ type: 'media-state', camera: true, audio: true }));
    expect(layout(container)).toBe('solo');
    expect(container.querySelector('.remote-card')).not.toBeNull();
  });

  it('shows the other performer as a status card with honest wording', () => {
    const { session } = fakeSession();
    render(<PerformanceRoom code="AB3CD" role="guitar" session={session} onLeave={vi.fn()} />);
    expect(screen.getByText(/Their camera is off, so your own camera has the main stage/)).toBeInTheDocument();
  });

  it('tells the other player what it is really capturing (media-state) and shares the key', () => {
    const { session, sent } = fakeSession();
    render(<PerformanceRoom code="AB3CD" role="synth" session={session} onLeave={vi.fn()} />);
    expect(sent).toContainEqual({ type: 'media-state', camera: false, audio: false });
    expect(sent).toContainEqual({ type: 'key', mode: 'major' });
  });

  it('shared key changes are sent to the other player', () => {
    const { session, sent } = fakeSession();
    render(<PerformanceRoom code="AB3CD" role="guitar" session={session} onLeave={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'A minor' }));
    expect(sent).toContainEqual({ type: 'key', mode: 'minor' });
  });

  it('Presentation Mode (button or P): shows the Google Meet reminder, hides controls, Esc exits', () => {
    const { session } = fakeSession();
    const { container } = render(<PerformanceRoom code="AB3CD" role="guitar" session={session} onLeave={vi.fn()} />);
    expect(screen.queryByText(/Share this browser tab with audio enabled in Google Meet/)).toBeNull();
    expect(container.querySelector('.shared-controls')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Presentation mode' }));
    expect(screen.getByText('Share this browser tab with audio enabled in Google Meet.')).toBeInTheDocument();
    expect(container.querySelector('.shared-controls')).toBeNull();
    expect(container.querySelector('.pane-controls')).toBeNull();
    expect(container.querySelector('.room')?.className).toContain('presenting');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('.room')?.className).not.toContain('presenting');
    fireEvent.keyDown(window, { key: 'p' });
    expect(container.querySelector('.room')?.className).toContain('presenting');
  });

  it('shows a clear message when the other player disconnects', () => {
    const { session, cb } = fakeSession();
    render(<PerformanceRoom code="AB3CD" role="guitar" session={session} onLeave={vi.fn()} />);
    act(() => cb().onStatus('disconnected'));
    expect(screen.getByText(/The other player disconnected/)).toBeInTheDocument();
  });

  it('surfaces a role conflict', () => {
    const { session, cb } = fakeSession();
    render(<PerformanceRoom code="AB3CD" role="guitar" session={session} onLeave={vi.fn()} />);
    act(() => cb().onRoleConflict());
    expect(screen.getByText(/Both players picked the same instrument/)).toBeInTheDocument();
  });
});

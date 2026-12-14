import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GuitarPane } from '../src/pages/orchestra/GuitarPane';
import { OrchestraLanding } from '../src/pages/orchestra/OrchestraLanding';
import { RoomLobby } from '../src/pages/orchestra/RoomLobby';
import { SynthPane } from '../src/pages/orchestra/SynthPane';

// jsdom stubs shared with tests/components.test.tsx's pattern (ResizeObserver, canvas 2D context, matchMedia)
class RO {
  observe() {}
  disconnect() {}
  unobserve() {}
}
(globalThis as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO;
HTMLCanvasElement.prototype.getContext = (() =>
  new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true })) as never;
window.matchMedia ??= (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as never;
(globalThis as unknown as { requestAnimationFrame: (cb: FrameRequestCallback) => number }).requestAnimationFrame ??= () => 0;
(globalThis as unknown as { cancelAnimationFrame: (h: number) => void }).cancelAnimationFrame ??= () => {};

describe('OrchestraLanding', () => {
  it('shows the brand, both actions, and the local-demo escape hatch', () => {
    const onCreate = vi.fn();
    const onJoin = vi.fn();
    const onLocalDemo = vi.fn();
    render(<OrchestraLanding onCreate={onCreate} onJoin={onJoin} onLocalDemo={onLocalDemo} />);
    expect(screen.getAllByText(/STRAIVE GESTURE ORCHESTRA/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Create performance room' }));
    expect(onCreate).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByText('Local demo (no second player)'));
    expect(onLocalDemo).toHaveBeenCalledOnce();
  });

  it('only allows joining once a room code is entered', () => {
    const onJoin = vi.fn();
    render(<OrchestraLanding onCreate={vi.fn()} onJoin={onJoin} onLocalDemo={vi.fn()} />);
    const joinBtn = screen.getByRole('button', { name: 'Join performance room' });
    expect(joinBtn).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText('ROOM CODE'), { target: { value: 'ab3cd' } });
    expect(joinBtn).not.toBeDisabled();
    fireEvent.click(joinBtn);
    expect(onJoin).toHaveBeenCalledWith('AB3CD');
  });
});

describe('RoomLobby', () => {
  it('create mode: starts the room once, shows a room code and the chosen role', () => {
    const onStart = vi.fn();
    render(<RoomLobby mode="create" status="waiting" statusDetail="" role="guitar" remoteRole={null} roleConflict={false} onStart={onStart} onLeave={vi.fn()} />);
    expect(onStart).toHaveBeenCalledOnce();
    expect(screen.getByText('Player 1 — Air Guitar', { exact: false })).toBeInTheDocument();
    expect(screen.getByText(/^[A-Z0-9]{5}$/)).toBeInTheDocument();
    expect(screen.getByText('Waiting for the other musician…')).toBeInTheDocument();
  });

  it('join mode: validates the typed code before allowing Join, and only starts once', () => {
    const onStart = vi.fn();
    render(<RoomLobby mode="join" initialCode="" status="idle" statusDetail="" role="synth" remoteRole={null} roleConflict={false} onStart={onStart} onLeave={vi.fn()} />);
    const input = screen.getByDisplayValue('');
    const joinBtn = screen.getByRole('button', { name: 'Join' });
    expect(joinBtn).toBeDisabled();
    fireEvent.change(input, { target: { value: 'zz' } }); // too short
    expect(joinBtn).toBeDisabled();
    fireEvent.change(input, { target: { value: 'ZZ423' } });
    expect(joinBtn).not.toBeDisabled();
    fireEvent.click(joinBtn);
    expect(onStart).toHaveBeenCalledWith('ZZ423');
    expect(onStart).toHaveBeenCalledOnce();
  });

  it('shows both players once connected, and surfaces a role conflict warning', () => {
    const { rerender } = render(
      <RoomLobby mode="create" status="connected" statusDetail="" role="guitar" remoteRole="synth" roleConflict={false} onStart={vi.fn()} onLeave={vi.fn()} />,
    );
    expect(screen.getByText(/PLAYER 1 — AIR GUITAR — CONNECTED \(you\)/)).toBeInTheDocument();
    expect(screen.getByText(/PLAYER 2 — GESTURE SYNTHESIZER — CONNECTED/)).toBeInTheDocument();

    rerender(<RoomLobby mode="create" status="connected" statusDetail="" role="guitar" remoteRole={null} roleConflict={true} onStart={vi.fn()} onLeave={vi.fn()} />);
    expect(screen.getByText(/already chose this role/)).toBeInTheDocument();
  });

  it('shows the error detail when the connection fails', () => {
    render(<RoomLobby mode="create" status="error" statusDetail="ICE failed" role="guitar" remoteRole={null} roleConflict={false} onStart={vi.fn()} onLeave={vi.fn()} />);
    expect(screen.getByText(/Connection error — ICE failed/)).toBeInTheDocument();
  });

  it('calls onLeave from the Leave button', () => {
    const onLeave = vi.fn();
    render(<RoomLobby mode="create" status="waiting" statusDetail="" role="guitar" remoteRole={null} roleConflict={false} onStart={vi.fn()} onLeave={onLeave} />);
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(onLeave).toHaveBeenCalledOnce();
  });
});

describe('GuitarPane / SynthPane — mount and controls render without crashing', () => {
  it('GuitarPane shows the player label and start controls, and unmounts cleanly', () => {
    const { unmount } = render(<GuitarPane onAudioReady={vi.fn()} muted={false} />);
    expect(screen.getByText('PLAYER 1')).toBeInTheDocument();
    expect(screen.getByText('AIR GUITAR')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Start camera + sound' }).length).toBeGreaterThan(0);
    expect(() => unmount()).not.toThrow();
  });

  it('SynthPane shows the player label, all five presets (Warm Ambient Pad by default), and unmounts cleanly', () => {
    const { unmount } = render(<SynthPane onAudioReady={vi.fn()} muted={false} keyMode="major" />);
    expect(screen.getByText('PLAYER 2')).toBeInTheDocument();
    expect(screen.getByText('GESTURE SYNTHESIZER')).toBeInTheDocument();
    for (const name of ['Warm Ambient Pad', 'Dreamy Electric Piano', 'Deep Synth Bass', 'Cinematic Atmosphere', 'Soft Electronic Lead']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    expect(() => unmount()).not.toThrow();
  });

  it('no drum wording remains anywhere in the orchestra interface', () => {
    const { container } = render(
      <>
        <OrchestraLanding onCreate={vi.fn()} onJoin={vi.fn()} onLocalDemo={vi.fn()} />
        <SynthPane onAudioReady={vi.fn()} muted={false} keyMode="major" />
      </>,
    );
    expect(container.textContent).not.toMatch(/drum/i);
  });
});

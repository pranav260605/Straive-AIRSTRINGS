import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ControlPanel } from '../src/components/ControlPanel';
import { KeyboardGuide } from '../src/components/KeyboardGuide';
import { Tutorial } from '../src/components/Tutorial';
import { DEFAULT_SETTINGS } from '../src/config/constants';
import { Landing } from '../src/pages/Landing';

// the hero canvas needs a 2D context + ResizeObserver; stub them for jsdom
class RO { observe() {} disconnect() {} unobserve() {} }
(globalThis as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO;
HTMLCanvasElement.prototype.getContext = (() => new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true })) as never;
window.matchMedia ??= (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as never;

describe('Landing', () => {
  it('shows branding, privacy info and working CTAs', () => {
    const play = vi.fn(), demo = vi.fn();
    render(<Landing onPlay={play} onDemo={demo} />);
    expect(screen.getAllByText(/Play the Invisible/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/never recorded, uploaded or stored/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start Playing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Try Demo Mode' }));
    expect(play).toHaveBeenCalledOnce();
    expect(demo).toHaveBeenCalledOnce();
  });
});

describe('ControlPanel', () => {
  const setup = () => {
    const update = vi.fn();
    render(<ControlPanel settings={DEFAULT_SETTINGS} update={update} reset={vi.fn()} devices={[]} calibrating={null} onCalibrate={vi.fn()} onRecenterSway={vi.fn()} />);
    return update;
  };
  it('switches instrument, mute, strings and scale', () => {
    const update = setup();
    fireEvent.click(screen.getByRole('radio', { name: 'Soft Harp' }));
    expect(update).toHaveBeenCalledWith({ instrument: 'harp' });
    fireEvent.click(screen.getByRole('button', { name: 'Mute' }));
    expect(update).toHaveBeenCalledWith({ muted: true });
    fireEvent.change(screen.getByLabelText('Strings'), { target: { value: '12' } });
    expect(update).toHaveBeenCalledWith({ stringCount: 12 });
    fireEvent.change(screen.getByLabelText('Scale'), { target: { value: 'blues' } });
    expect(update).toHaveBeenCalledWith({ scale: 'blues' });
  });
  it('offers all six presets and the tracking tab', () => {
    setup();
    expect(screen.getAllByRole('radio', { name: /Guitar|Harp|Synth|Pluck/ })).toHaveLength(6);
    fireEvent.click(screen.getByRole('tab', { name: 'Tracking' }));
    expect(screen.getByText('Calibrate plucking')).toBeInTheDocument();
  });
});

describe('KeyboardGuide', () => {
  it('shows keys A..K for 8 strings and plucks on click', () => {
    const onPluck = vi.fn();
    render(<KeyboardGuide count={8} notes={['C4','D4','E4','G4','A4','C5','D5','E5']} lastPluck={null} onPluck={onPluck} />);
    expect(screen.getAllByRole('button')).toHaveLength(8);
    fireEvent.click(screen.getByRole('button', { name: /String 1, key A/ }));
    expect(onPluck).toHaveBeenCalledWith(0);
  });
});

describe('Tutorial', () => {
  it('walks through 7 steps, can enable the camera and can be skipped', () => {
    const close = vi.fn(), cam = vi.fn();
    render(<Tutorial onClose={close} onEnableCamera={cam} onNextInstrument={vi.fn()} cameraLive={false} />);
    expect(screen.getByText('Welcome to AIRSTRINGS')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enable webcam' }));
    expect(cam).toHaveBeenCalled();
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Experiment with different sounds')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start playing' }));
    expect(close).toHaveBeenCalled();
  });
});

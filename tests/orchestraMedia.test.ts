import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OrchestraAudio } from '../src/network/orchestraAudio';
import { VideoBroadcaster } from '../src/network/videoBroadcast';
import { peerOptions } from '../src/network/realPeerFactory';

class FakeStream {
  static n = 0;
  id = 'stream-' + ++FakeStream.n;
  constructor(private tracks: FakeTrack[] = []) {}
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio');
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video');
  }
  getTracks() {
    return this.tracks;
  }
  addTrack(t: FakeTrack) {
    this.tracks.push(t);
  }
}
class FakeTrack {
  static n = 0;
  id = 't' + ++FakeTrack.n;
  readyState = 'live';
  constructor(public kind: 'audio' | 'video') {}
  stop() {
    this.readyState = 'ended';
  }
}

beforeEach(() => {
  (globalThis as unknown as { MediaStream: unknown }).MediaStream = FakeStream;
  HTMLMediaElement.prototype.play = () => Promise.resolve();
  HTMLMediaElement.prototype.pause = () => undefined;
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('OrchestraAudio — incoming (remote) stream', () => {
  const av = () => new FakeStream([new FakeTrack('audio'), new FakeTrack('video')]) as unknown as MediaStream;

  it('plays only the AUDIO of the remote stream, in exactly one hidden element', () => {
    const a = new OrchestraAudio();
    const s = av();
    a.playIncomingStream(s);
    const els = document.querySelectorAll('audio');
    expect(els.length).toBe(1);
    const played = els[0].srcObject as unknown as FakeStream;
    expect(played.getVideoTracks().length).toBe(0);
    expect(played.getAudioTracks().length).toBe(1);
  });

  it('PeerJS reports one stream per track — repeats of the same stream do not double the playback', () => {
    const a = new OrchestraAudio();
    const s = av();
    a.playIncomingStream(s);
    a.playIncomingStream(s);
    a.playIncomingStream(s);
    expect(document.querySelectorAll('audio').length).toBe(1);
  });

  it('a genuinely new stream replaces the old one (never two players)', () => {
    const a = new OrchestraAudio();
    a.playIncomingStream(av());
    a.playIncomingStream(av());
    expect(document.querySelectorAll('audio').length).toBe(1);
  });

  it('a video-only stream creates no audio element', () => {
    const a = new OrchestraAudio();
    a.playIncomingStream(new FakeStream([new FakeTrack('video')]) as unknown as MediaStream);
    expect(document.querySelectorAll('audio').length).toBe(0);
  });

  it('stopIncoming removes the element; volume applies to it', () => {
    const a = new OrchestraAudio();
    a.playIncomingStream(av());
    a.setRemoteVolume(0.3);
    expect((document.querySelector('audio') as HTMLAudioElement).volume).toBeCloseTo(0.3);
    a.stopIncoming();
    expect(document.querySelectorAll('audio').length).toBe(0);
  });

  it('flags autoplay-blocked playback so the room can ask for a click', async () => {
    HTMLMediaElement.prototype.play = () => Promise.reject(new Error('NotAllowedError'));
    const a = new OrchestraAudio();
    a.playIncomingStream(av());
    await Promise.resolve();
    await Promise.resolve();
    expect(a.blocked).toBe(true);
  });

  it('outgoing stream carries the instrument audio and the performance video in ONE stream, and no microphone', () => {
    const audioTrack = new FakeTrack('audio');
    const videoTrack = new FakeTrack('video');
    const ctx = {
      createMediaStreamDestination: () => ({ stream: new FakeStream([audioTrack]) }),
      createGain: () => ({ gain: { value: 1 }, connect: () => ({ connect: () => ({}) }) }),
      createAnalyser: () => ({ fftSize: 0, smoothingTimeConstant: 0, frequencyBinCount: 8, connect: () => ({ connect: () => ({}) }) }),
      destination: {},
    } as unknown as AudioContext;
    const out = { connect: vi.fn(), disconnect: vi.fn() } as unknown as AudioNode;
    const a = new OrchestraAudio();
    const stream = a.createOutgoingStream(ctx, out, videoTrack as unknown as MediaStreamTrack) as unknown as FakeStream;
    expect(stream.getAudioTracks()).toEqual([audioTrack]);
    expect(stream.getVideoTracks()).toEqual([videoTrack]);
  });
});

describe('VideoBroadcaster', () => {
  it('exposes a live video track captured from a canvas, and stops it on stop()', () => {
    const track = new FakeTrack('video');
    (HTMLCanvasElement.prototype as unknown as { captureStream: () => unknown }).captureStream = () => new FakeStream([track]);
    HTMLCanvasElement.prototype.getContext = (() => ({ fillRect() {}, drawImage() {}, fillStyle: '' })) as never;
    const b = new VideoBroadcaster(() => null);
    expect(b.track).toBe(track);
    expect(b.track).toBe(track); // created once
    b.stop();
    expect(track.readyState).toBe('ended');
  });

  it('degrades to "no video track" (audio-only call) when the browser cannot capture canvases', () => {
    delete (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream;
    const b = new VideoBroadcaster(() => null);
    expect(b.track).toBeNull();
    expect(() => b.stop()).not.toThrow();
  });
});

describe('peerOptions (deployment configuration)', () => {
  it('defaults to the free public broker: no host override, STUN only', () => {
    const o = peerOptions({});
    expect(o.host).toBeUndefined();
    const urls = ((o.config as RTCConfiguration).iceServers ?? []).map((s) => String(s.urls));
    expect(urls.every((u) => u.startsWith('stun:'))).toBe(true);
  });
  it('uses a self-hosted PeerJS server when VITE_PEER_HOST is set', () => {
    const o = peerOptions({ VITE_PEER_HOST: 'peers.example.com', VITE_PEER_PORT: '443', VITE_PEER_PATH: '/orchestra' });
    expect(o).toMatchObject({ host: 'peers.example.com', port: 443, path: '/orchestra', secure: true });
  });
  it('adds a TURN relay only when configured', () => {
    const o = peerOptions({ VITE_TURN_URL: 'turn:turn.example.com:3478', VITE_TURN_USERNAME: 'u', VITE_TURN_CREDENTIAL: 'c' });
    const servers = (o.config as RTCConfiguration).iceServers!;
    expect(servers.some((s) => s.urls === 'turn:turn.example.com:3478' && s.username === 'u' && s.credential === 'c')).toBe(true);
  });
});

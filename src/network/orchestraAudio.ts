/**
 * Browser-API glue between an instrument's local audio graph and the outgoing/incoming WebRTC
 * audio streams. Intentionally thin (like CameraManager) — the logic worth unit-testing lives in
 * PeerSession and transport.ts; this class only wires real Web Audio / HTMLMediaElement objects
 * together and is exercised by the manual browser checklist, not by Vitest.
 *
 * - Outgoing: taps the instrument's own output node into a MediaStreamAudioDestinationNode and
 *   exposes that as the stream handed to PeerSession. The instrument's existing connection to
 *   `ctx.destination` (for local monitoring) is untouched — this is an additional tap, not a reroute.
 * - Incoming: plays the remote player's stream through a hidden <audio> element appended to the
 *   page, so it is part of this tab's normal audio output (and therefore picked up by "share tab
 *   audio" in Google Meet) without ever being re-sent back out (no feedback loop — the remote
 *   stream is never connected to anything that feeds the outgoing stream).
 */
export class OrchestraAudio {
  private dest: MediaStreamAudioDestinationNode | null = null;
  private remoteEl: HTMLAudioElement | null = null;
  private remoteStreamId: string | null = null;
  private tapped: AudioNode | null = null;
  private ctx: AudioContext | null = null;
  // combined-performance meter: local instrument + remote instrument → analyser (never to the speakers)
  private meterIn: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private meterSink: GainNode | null = null;
  private remoteMeterSrc: MediaStreamAudioSourceNode | null = null;
  private meterData: Uint8Array<ArrayBuffer> | null = null;
  private remoteVolume = 1;
  /** Browser autoplay rules refused to start the remote audio; call `resumeIncoming()` from a click. */
  blocked = false;

  /**
   * Call once the instrument's own AudioContext is running. Returns the stream to send to the peer:
   * the instrument's audio track, plus (when given) the performance-video track, in ONE MediaStream
   * so a single PeerJS media call carries both. The microphone is never involved.
   */
  createOutgoingStream(ctx: AudioContext, instrumentOutput: AudioNode, videoTrack?: MediaStreamTrack | null): MediaStream {
    this.ctx = ctx;
    this.dest = ctx.createMediaStreamDestination();
    instrumentOutput.connect(this.dest);
    this.tapped = instrumentOutput;
    this.initMeter(ctx, instrumentOutput);
    const stream = new MediaStream(this.dest.stream.getAudioTracks());
    if (videoTrack) stream.addTrack(videoTrack);
    return stream;
  }

  private initMeter(ctx: AudioContext, localOut: AudioNode) {
    this.meterIn = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.82;
    this.meterSink = ctx.createGain();
    this.meterSink.gain.value = 0; // keeps the analyser "pulled" without adding a second copy to the speakers
    localOut.connect(this.meterIn);
    this.meterIn.connect(this.analyser);
    this.analyser.connect(this.meterSink).connect(ctx.destination);
    this.meterData = new Uint8Array(this.analyser.frequencyBinCount);
    if (this.remoteEl?.srcObject) this.connectRemoteMeter(this.remoteEl.srcObject as MediaStream);
  }

  private connectRemoteMeter(audioOnly: MediaStream) {
    if (!this.ctx || !this.meterIn) return;
    try {
      this.remoteMeterSrc?.disconnect();
      this.remoteMeterSrc = this.ctx.createMediaStreamSource(audioOnly);
      this.remoteMeterSrc.connect(this.meterIn);
    } catch {
      this.remoteMeterSrc = null; // the meter just shows the local instrument then
    }
  }

  /** Spectrum of BOTH instruments combined (0..255 per bin), or null before audio is running. */
  getSpectrum(): Uint8Array | null {
    if (!this.analyser || !this.meterData) return null;
    this.analyser.getByteFrequencyData(this.meterData);
    return this.meterData;
  }

  /**
   * Plays the other player's instrument locally (and, via the shared tab, to any Meet audience).
   * Only the AUDIO tracks go to the hidden <audio> element; the video track is for the stage and is
   * handled by the room. PeerJS reports the same MediaStream once per track, so this is idempotent.
   */
  playIncomingStream(stream: MediaStream): void {
    const audioTracks = stream.getAudioTracks();
    if (!audioTracks.length) return;
    const sig = stream.id + ':' + audioTracks.map((t) => t.id).join(',');
    if (this.remoteEl && this.remoteStreamId === sig) return;
    this.stopIncoming();
    const audioOnly = new MediaStream(audioTracks);
    const el = document.createElement('audio');
    el.autoplay = true;
    el.srcObject = audioOnly;
    el.volume = this.remoteVolume;
    el.style.display = 'none';
    document.body.appendChild(el);
    this.remoteEl = el;
    this.remoteStreamId = sig;
    this.blocked = false;
    void el.play().catch(() => {
      this.blocked = true; // retried by resumeIncoming() on the next user click
    });
    this.connectRemoteMeter(audioOnly);
  }

  /** Retry remote playback after a user gesture (autoplay policy). Returns true when audio is playing. */
  async resumeIncoming(): Promise<boolean> {
    try {
      if (this.ctx?.state === 'suspended') await this.ctx.resume();
      await this.remoteEl?.play();
      this.blocked = false;
    } catch {
      /* still blocked */
    }
    return !this.blocked;
  }

  setRemoteVolume(v: number) {
    this.remoteVolume = Math.min(1, Math.max(0, v));
    if (this.remoteEl) this.remoteEl.volume = this.remoteVolume;
  }

  stopIncoming() {
    try {
      this.remoteMeterSrc?.disconnect();
    } catch {
      /* already disconnected */
    }
    this.remoteMeterSrc = null;
    if (this.remoteEl) {
      this.remoteEl.pause();
      this.remoteEl.srcObject = null;
      this.remoteEl.remove();
      this.remoteEl = null;
    }
    this.remoteStreamId = null;
  }

  dispose() {
    this.stopIncoming();
    try {
      if (this.dest) this.tapped?.disconnect(this.dest);
      if (this.meterIn) this.tapped?.disconnect(this.meterIn);
      this.analyser?.disconnect();
      this.meterSink?.disconnect();
    } catch {
      /* already disconnected */
    }
    this.dest?.stream.getTracks().forEach((t) => t.stop());
    this.dest = null;
    this.tapped = null;
    this.meterIn = null;
    this.analyser = null;
    this.meterSink = null;
    this.ctx = null;
  }
}

/** A short, local-only metronome click (never sent over the network — each player runs their own,
 * kept in sync purely by both counting from the same shared `startAt` + `bpm`). */
export class Metronome {
  private ctx: AudioContext | null = null;
  private timer = 0;

  attach(ctx: AudioContext) {
    this.ctx = ctx;
  }

  /** Schedules clicks for every beat from `startAt` (ms, Date.now()-comparable) for `durationMs`. */
  scheduleFrom(startAtMs: number, bpm: number, durationMs: number, accentEvery = 4) {
    this.stop();
    const step = 60000 / bpm;
    const now = Date.now();
    let i = 0;
    const tick = () => {
      const target = startAtMs + i * step;
      if (target - Date.now() > durationMs + step) return;
      if (target >= now) this.click(i % accentEvery === 0);
      i++;
      if (i * step < durationMs + step) this.timer = window.setTimeout(tick, Math.max(0, target + step - Date.now()));
    };
    this.timer = window.setTimeout(tick, Math.max(0, startAtMs - now));
  }

  private click(accent: boolean) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = accent ? 1500 : 1000;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(accent ? 0.22 : 0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    osc.connect(gain).connect(ctx.destination); // local-only: NOT connected to the outgoing peer stream
    osc.start(t);
    osc.stop(t + 0.05);
  }

  stop() {
    window.clearTimeout(this.timer);
  }
}

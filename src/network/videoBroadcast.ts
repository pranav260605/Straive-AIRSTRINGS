/**
 * Turns a player's performance canvas (their camera picture + instrument visuals, already drawn
 * by the instrument controller) into a fixed-size WebRTC video track.
 *
 * Why a canvas capture instead of the raw webcam track:
 *  - The camera is owned by the instrument controller (MediaPipe reads from its <video>). Taking a
 *    second getUserMedia would open the camera twice; this reads the frames the controller already
 *    shows and never touches the camera device.
 *  - The track exists from the moment the room opens, so the single audio+video call can be made
 *    once with both tracks — no mid-call renegotiation when the camera starts later.
 *  - The other player sees what you see: camera plus your strings / note zones, at a bandwidth we
 *    control (default 640×400 @ 20 fps).
 * Frames never go anywhere except the direct peer-to-peer connection.
 */
export class VideoBroadcaster {
  private out: HTMLCanvasElement | null = null;
  private stream: MediaStream | null = null;
  private timer = 0;

  constructor(
    /** returns the live source canvas (null while its pane is not mounted) */
    private source: () => HTMLCanvasElement | null,
    private width = 640,
    private height = 400,
    private fps = 20,
  ) {}

  /** The video track to put in the outgoing stream (created on first use). Null if the browser cannot capture canvases. */
  get track(): MediaStreamTrack | null {
    this.ensure();
    return this.stream?.getVideoTracks()[0] ?? null;
  }

  private ensure() {
    if (this.stream || typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    c.width = this.width;
    c.height = this.height;
    if (typeof c.captureStream !== 'function') return;
    const g = c.getContext('2d');
    if (!g) return;
    this.out = c;
    this.stream = c.captureStream(this.fps);
    g.fillStyle = '#05070f';
    g.fillRect(0, 0, c.width, c.height);
    this.timer = window.setInterval(() => this.draw(), Math.round(1000 / this.fps));
  }

  private draw() {
    const src = this.source();
    const out = this.out;
    if (!src || !out || !src.width || !src.height) return;
    const g = out.getContext('2d');
    if (!g) return;
    try {
      // both are 16:10 stages, so this is a straight scale; "cover" keeps it correct if they ever differ slightly
      const s = Math.max(out.width / src.width, out.height / src.height);
      const dw = src.width * s;
      const dh = src.height * s;
      g.drawImage(src, (out.width - dw) / 2, (out.height - dh) / 2, dw, dh);
    } catch {
      /* canvas momentarily unavailable — skip this frame */
    }
  }

  stop() {
    window.clearInterval(this.timer);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.out = null;
  }
}

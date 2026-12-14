export type CameraErrorKind = 'denied' | 'no-camera' | 'in-use' | 'insecure' | 'unsupported' | 'unknown';

export class CameraError extends Error {
  constructor(
    public kind: CameraErrorKind,
    message: string,
  ) {
    super(message);
  }
}

export function classifyCameraError(e: unknown): CameraError {
  const name = (e as { name?: string })?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError')
    return new CameraError('denied', 'Camera permission was denied. Allow camera access in your browser’s site settings, then try again.');
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError')
    return new CameraError('no-camera', 'No camera was found. Connect a webcam, or use Demo Mode / mouse / keyboard.');
  if (name === 'NotReadableError' || name === 'TrackStartError')
    return new CameraError('in-use', 'The camera is busy (another app may be using it). Close it and try again.');
  return new CameraError('unknown', 'Could not start the camera: ' + ((e as Error)?.message ?? 'unknown error'));
}

/** Owns the MediaStream; guarantees tracks are released on stop. Frames never leave the browser. */
export class CameraManager {
  stream: MediaStream | null = null;

  async start(video: HTMLVideoElement, deviceId = ''): Promise<void> {
    if (!window.isSecureContext) throw new CameraError('insecure', 'Camera access needs HTTPS or localhost.');
    if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('unsupported', 'This browser does not support camera access.');
    this.stop(video);
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 30 }, ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' }) },
      });
    } catch (e) {
      if (deviceId && (e as { name?: string }).name === 'OverconstrainedError') return this.start(video, '');
      throw classifyCameraError(e);
    }
    video.srcObject = this.stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
  }

  stop(video?: HTMLVideoElement | null) {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (video) {
      video.pause();
      video.srcObject = null;
    }
  }

  async listDevices(): Promise<{ id: string; label: string }[]> {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      return all.filter((d) => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}` }));
    } catch {
      return [];
    }
  }
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { GuitarPane } from './GuitarPane';
import { RemoteTile } from './RemoteTile';
import { SharedBar } from './SharedBar';
import { SynthPane } from './SynthPane';
import { Metronome, OrchestraAudio } from '../../network/orchestraAudio';
import type { PeerSession } from '../../network/peerSession';
import { clampBpm, countInBeatNumber, COUNT_IN_BEATS, countInEndAt, DEFAULT_BPM, elapsedSincePerformanceStart, formatTimer } from '../../network/transport';
import { ROLE_INFO, type InstrumentRole, type RoomStatus } from '../../network/types';
import { VideoBroadcaster } from '../../network/videoBroadcast';
import type { KeyMode } from '../../synth/music';

interface Props {
  code: string;
  role: InstrumentRole;
  /** The PeerSession created in the lobby — already connected (data channel open). This component
   * takes over its callbacks and attaches local audio once this player's instrument is ready; the
   * session itself is never recreated here. */
  session: PeerSession;
  onLeave: () => void;
}

const STATUS_TEXT: Record<RoomStatus, string> = {
  idle: 'idle',
  creating: 'creating room…',
  waiting: 'waiting for the other player…',
  connecting: 'connecting…',
  connected: 'connected',
  reconnecting: 'reconnecting…',
  disconnected: 'disconnected',
  error: 'connection problem',
};

/**
 * The shared performance room. Owns the single PeerSession for this two-player room, the
 * OrchestraAudio taps that turn each local instrument's output into the outgoing WebRTC audio (and
 * play the incoming one), the VideoBroadcaster that sends this player's performance picture, and
 * the lightweight BPM / count-in / timer transport.
 *
 * LAYOUT FOLLOWS REALITY. A successful PeerJS connection does not mean video is flowing, so the
 * stage is `split` (both performers side by side) only while frames from the other player are
 * measurably arriving AND they report their camera is on. Otherwise it is `solo`: this player's
 * own live camera takes the main stage and the other player is a compact status card. Both
 * layouts keep the same local pane mounted, so switching never restarts the camera.
 */
export function PerformanceRoom({ code, role, session, onLeave }: Props) {
  const sessionRef = useRef<PeerSession>(session);
  const audioRef = useRef(new OrchestraAudio());
  const metronomeRef = useRef(new Metronome());
  const localCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const broadcasterRef = useRef<VideoBroadcaster | null>(null);
  const localCameraRef = useRef(false);
  const localAudioRef = useRef(false);

  const [status, setStatus] = useState<RoomStatus>('idle');
  const [statusDetail, setStatusDetail] = useState('');
  const [remoteRole, setRemoteRole] = useState<InstrumentRole | null>(null);
  const [roleConflict, setRoleConflict] = useState(false);
  const [bpm, setBpm] = useState(DEFAULT_BPM);
  const [muted, setMuted] = useState(false);
  const [keyMode, setKeyMode] = useState<KeyMode>('major');
  const [myVolume, setMyVolume] = useState(role === 'guitar' ? 0.75 : 0.8);
  const [remoteVolume, setRemoteVolume] = useState(1);
  const [localAudioReady, setLocalAudioReady] = useState(false);
  const [remoteAudioArrived, setRemoteAudioArrived] = useState(false);
  const [remoteVideo, setRemoteVideo] = useState<MediaStream | null>(null);
  const [remoteFlowing, setRemoteFlowing] = useState(false);
  const [remoteMedia, setRemoteMedia] = useState<{ camera: boolean; audio: boolean; at: number } | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [bannerOpen, setBannerOpen] = useState(true);
  const [transport, setTransport] = useState<{ startAt: number | null }>({ startAt: null });
  const [now, setNow] = useState(() => Date.now());

  const otherRole: InstrumentRole = remoteRole ?? (role === 'guitar' ? 'synth' : 'guitar');

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, []);

  const remoteVideoIdRef = useRef('');
  const adoptRemote = useCallback((stream: MediaStream) => {
    audioRef.current.playIncomingStream(stream);
    const v = stream.getVideoTracks().filter((t) => t.readyState === 'live');
    const sig = v.map((t) => t.id).join(',');
    if (sig !== remoteVideoIdRef.current) {
      remoteVideoIdRef.current = sig;
      setRemoteVideo(v.length ? new MediaStream(v) : null);
    }
    if (stream.getAudioTracks().length) setRemoteAudioArrived(true);
    window.setTimeout(() => setAudioBlocked(audioRef.current.blocked), 400);
  }, []);

  const clearRemote = useCallback(() => {
    audioRef.current.stopIncoming();
    remoteVideoIdRef.current = '';
    setRemoteVideo(null);
    setRemoteFlowing(false);
    setRemoteAudioArrived(false);
    setRemoteMedia(null);
  }, []);

  useEffect(() => {
    // Takes over the already-connected session's callbacks from the lobby (status/message events
    // keep flowing through the same connection — it is never recreated here).
    sessionRef.current.setCallbacks({
      onStatus: (s, detail) => {
        setStatus(s);
        setStatusDetail(detail ?? '');
        if (s === 'disconnected' || s === 'idle') clearRemote();
      },
      onRemoteStream: (stream) => {
        adoptRemote(stream);
        // PeerJS reports one stream per track — pick up a video track that arrives after the audio one
        stream.addEventListener('addtrack', () => adoptRemote(stream));
      },
      onMessage: (msg) => {
        if (msg.type === 'bpm') setBpm(msg.bpm);
        if (msg.type === 'transport') {
          setBpm(msg.bpm);
          if (msg.action === 'count-in' || msg.action === 'start') setTransport({ startAt: msg.startAt });
          if (msg.action === 'stop') setTransport({ startAt: null });
        }
        if (msg.type === 'key') setKeyMode(msg.mode);
        if (msg.type === 'media-state') setRemoteMedia({ camera: msg.camera, audio: msg.audio, at: Date.now() });
        if (msg.type === 'role-ack' || msg.type === 'hello') {
          setRemoteRole(msg.role);
          setRoleConflict(false);
        }
        if (msg.type === 'leave') clearRemote();
      },
      onRoleConflict: () => setRoleConflict(true),
    });
    setStatus(sessionRef.current.status);
    setRemoteRole(sessionRef.current.remoteRole);
    const audio = audioRef.current;
    const metronome = metronomeRef.current;
    return () => {
      audio.dispose();
      metronome.stop();
      broadcasterRef.current?.stop();
      broadcasterRef.current = null;
    };
  }, [adoptRemote, clearRemote]);

  /** Tell the other player what we are really capturing — their layout depends on it. */
  const pushMedia = useCallback(() => {
    sessionRef.current.send({ type: 'media-state', camera: localCameraRef.current, audio: localAudioRef.current });
  }, []);
  useEffect(() => {
    const id = window.setInterval(pushMedia, 1500);
    return () => window.clearInterval(id);
  }, [pushMedia]);
  useEffect(() => {
    if (status === 'connected') {
      pushMedia();
      sessionRef.current.send({ type: 'key', mode: keyMode });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  /** A pane calls this once its own instrument's AudioContext is running — we tap it for the
   * outgoing stream (audio + performance video in one MediaStream) and attach it to the open room. */
  const handleAudioReady = useCallback(
    (ctx: AudioContext, output: AudioNode) => {
      metronomeRef.current.attach(ctx);
      broadcasterRef.current ??= new VideoBroadcaster(() => localCanvasRef.current);
      const stream = audioRef.current.createOutgoingStream(ctx, output, broadcasterRef.current.track);
      sessionRef.current.attachLocalStream(stream);
      localAudioRef.current = true;
      setLocalAudioReady(true);
      pushMedia();
    },
    [pushMedia],
  );
  const handleCanvas = useCallback((c: HTMLCanvasElement | null) => {
    localCanvasRef.current = c;
  }, []);
  const handleCameraLive = useCallback(
    (live: boolean) => {
      localCameraRef.current = live;
      pushMedia();
    },
    [pushMedia],
  );

  // Remote audio can be refused by autoplay rules — any click then unlocks it.
  useEffect(() => {
    if (!audioBlocked) return;
    const retry = () => void audioRef.current.resumeIncoming().then((ok) => setAudioBlocked(!ok));
    window.addEventListener('pointerdown', retry);
    return () => window.removeEventListener('pointerdown', retry);
  }, [audioBlocked]);

  const startPerformance = () => {
    const startAt = countInEndAt(Date.now(), bpm);
    setTransport({ startAt });
    sessionRef.current?.send({ type: 'transport', action: 'count-in', bpm, startAt });
    metronomeRef.current.scheduleFrom(startAt - (60000 / bpm) * COUNT_IN_BEATS, bpm, 1000 * 60 * 10);
  };
  const stopPerformance = () => {
    setTransport({ startAt: null });
    sessionRef.current?.send({ type: 'transport', action: 'stop', bpm, startAt: 0 });
    metronomeRef.current.stop();
  };
  const changeBpm = (v: number) => {
    const b = clampBpm(v);
    setBpm(b);
    sessionRef.current?.send({ type: 'bpm', bpm: b });
  };
  const changeKey = (m: KeyMode) => {
    setKeyMode(m);
    sessionRef.current?.send({ type: 'key', mode: m });
  };
  const changeRemoteVolume = (v: number) => {
    setRemoteVolume(v);
    audioRef.current.setRemoteVolume(v);
  };

  // Presentation mode: P toggles, Esc leaves it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (e.key === 'Escape') setPresenting(false);
      if ((e.key === 'p' || e.key === 'P') && !e.ctrlKey && !e.metaKey && !e.altKey) setPresenting((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (presenting) setBannerOpen(true);
  }, [presenting]);

  const beat = transport.startAt ? countInBeatNumber(now, transport.startAt, bpm) : 0;
  const counting = transport.startAt !== null && beat <= COUNT_IN_BEATS;
  const playing = transport.startAt !== null && beat > COUNT_IN_BEATS;
  const elapsed = transport.startAt && playing ? elapsedSincePerformanceStart(now, transport.startAt) : 0;

  const connected = status === 'connected';
  const remoteCameraOn = connected && !!remoteMedia?.camera && now - remoteMedia.at < 6000;
  const remoteSoundOn = connected && remoteAudioArrived;
  const split = connected && remoteFlowing && remoteCameraOn;
  const layout: 'split' | 'solo' = split ? 'split' : 'solo';

  const getSpectrum = useCallback(() => audioRef.current.getSpectrum(), []);
  const localInfo = ROLE_INFO[role];
  const remoteInfo = ROLE_INFO[otherRole];
  const me = { label: `P${localInfo.player} ${localInfo.short}`, accent: role, connected: true, sound: localAudioReady, camera: localCameraRef.current, you: true };
  const them = { label: `P${remoteInfo.player} ${remoteInfo.short}`, accent: otherRole, connected, sound: remoteSoundOn, camera: remoteCameraOn };
  const players = localInfo.player === 1 ? [me, them] : [them, me];

  const audioStatus = !localAudioReady ? 'Press "Start camera + sound" to join the mix' : remoteSoundOn ? 'Both instruments live' : connected ? 'Your instrument live — waiting for theirs' : 'Your instrument live';

  return (
    <div className={'room' + (presenting ? ' presenting' : '')} data-layout={layout}>
      <header className="room-top">
        <span className="orchestra-brand small">STRAIVE GESTURE ORCHESTRA</span>
        {!presenting && <span className="pill">Room {code}</span>}
        <span className={'pill status-' + status} title={statusDetail}>
          {STATUS_TEXT[status]}
          {status === 'error' && statusDetail ? `: ${statusDetail}` : ''}
        </span>
        {!presenting && remoteRole && <span className="pill">Other player: {ROLE_INFO[remoteRole].title}</span>}
        <span className="spacer" />
        {presenting ? (
          <button className="btn small ghost presenting-exit" onClick={() => setPresenting(false)} title="Esc or P">Exit presentation</button>
        ) : (
          <>
            <button className="btn small" onClick={() => setPresenting(true)} title="Hide settings, enlarge the stage (P)">Presentation mode</button>
            <button className="btn small ghost" onClick={onLeave}>Leave room</button>
          </>
        )}
      </header>

      {presenting && bannerOpen && (
        <div className="share-banner" role="status">
          <b>Share this browser tab with audio enabled in Google Meet.</b>
          <span>Present → A tab → pick this tab → tick “Also share tab audio”.</span>
          <button aria-label="Dismiss reminder" onClick={() => setBannerOpen(false)}>×</button>
        </div>
      )}
      {roleConflict && <div className="room-warning top">Both players picked the same instrument — ask one of you to rejoin as the other role.</div>}
      {!presenting && status === 'disconnected' && <div className="room-warning top">The other player disconnected. Waiting for them to rejoin — this page reconnects by itself.</div>}
      {audioBlocked && (
        <div className="room-warning top" role="alert">
          Your browser is holding back the other player's sound. <b>Click anywhere on this page</b> to hear them.
        </div>
      )}
      {!presenting && !remoteAudioArrived && connected && <div className="room-warning top soft">Connected — waiting for the other player to press “Start camera + sound”.</div>}

      <main className="room-stage" data-layout={layout}>
        <section className={'slot slot-local player-' + localInfo.player}>
          {role === 'guitar' ? (
            <GuitarPane onAudioReady={handleAudioReady} muted={muted} volume={myVolume} onCanvas={handleCanvas} onCameraLive={handleCameraLive} presenting={presenting} />
          ) : (
            <SynthPane onAudioReady={handleAudioReady} muted={muted} volume={myVolume} keyMode={keyMode} onCanvas={handleCanvas} onCameraLive={handleCameraLive} presenting={presenting} />
          )}
        </section>
        <section className={'slot slot-remote player-' + remoteInfo.player}>
          <RemoteTile
            role={otherRole}
            stream={remoteVideo}
            mode={split ? 'video' : 'card'}
            status={status}
            remoteCamera={remoteCameraOn}
            remoteAudio={!!remoteMedia?.audio}
            audioArrived={remoteSoundOn}
            onFlowing={setRemoteFlowing}
            presenting={presenting}
          />
        </section>
        {counting && <div className="count-in">{COUNT_IN_BEATS - beat + 1 > 0 ? COUNT_IN_BEATS - beat + 1 : 'PLAY!'}</div>}
      </main>

      <SharedBar
        getSpectrum={getSpectrum}
        bpm={bpm}
        onBpm={changeBpm}
        timerText={playing ? formatTimer(elapsed) : counting ? 'count-in' : '—:—'}
        canStart={connected}
        running={playing || counting}
        onStart={startPerformance}
        onStop={stopPerformance}
        keyMode={keyMode}
        onKey={changeKey}
        muted={muted}
        onMute={() => setMuted((m) => !m)}
        myVolume={myVolume}
        onMyVolume={setMyVolume}
        remoteVolume={remoteVolume}
        onRemoteVolume={changeRemoteVolume}
        players={players}
        presenting={presenting}
        audioStatus={audioStatus}
      />
    </div>
  );
}

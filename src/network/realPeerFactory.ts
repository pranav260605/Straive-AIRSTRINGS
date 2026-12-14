import { Peer, type PeerOptions } from 'peerjs';
import type { PeerFactory } from './peerSession';

/**
 * Optional build-time configuration (all public values — never put secrets in VITE_* variables;
 * they are compiled into the page). With NONE of them set the app uses PeerJS's free public cloud
 * broker (0.peerjs.com) purely for the handshake, exactly as before.
 *
 *   VITE_PEER_HOST / VITE_PEER_PORT / VITE_PEER_PATH / VITE_PEER_SECURE   self-hosted PeerJS server
 *   VITE_TURN_URL / VITE_TURN_USERNAME / VITE_TURN_CREDENTIAL             TURN relay for strict corporate networks
 */
type Env = Record<string, string | undefined>;

export function peerOptions(env: Env = (import.meta as unknown as { env: Env }).env): PeerOptions {
  const opts: PeerOptions = { debug: 1 };
  if (env.VITE_PEER_HOST) {
    opts.host = env.VITE_PEER_HOST;
    if (env.VITE_PEER_PORT) opts.port = Number(env.VITE_PEER_PORT);
    if (env.VITE_PEER_PATH) opts.path = env.VITE_PEER_PATH;
    opts.secure = env.VITE_PEER_SECURE ? env.VITE_PEER_SECURE === 'true' : opts.port === 443;
  }
  const iceServers: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }];
  if (env.VITE_TURN_URL) iceServers.push({ urls: env.VITE_TURN_URL, username: env.VITE_TURN_USERNAME, credential: env.VITE_TURN_CREDENTIAL });
  opts.config = { iceServers, sdpSemantics: 'unified-plan' } as RTCConfiguration;
  return opts;
}

/** Builds a real PeerJS `Peer`. Audio, video and data travel directly between the two browsers
 * (WebRTC); the broker only introduces them. PeerJS's `Peer` already implements every member
 * `PeerSession` needs, so no wrapping is required — this file exists only to isolate the
 * "new Peer(...)" call so tests never import it. */
export const realPeerFactory: PeerFactory = (id) => (id ? new Peer(id, peerOptions()) : new Peer(peerOptions())) as unknown as ReturnType<PeerFactory>;

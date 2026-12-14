// Deliberately excludes visually ambiguous characters (0/O, 1/I/L) for a code meant to be read aloud or typed quickly.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const PEER_PREFIX = 'straive-orchestra-';

export function generateRoomCode(length = 5): string {
  let out = '';
  for (let i = 0; i < length; i++) out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return out;
}

/** Upper-cases and strips anything that isn't a room-code character, so pasted links/codes with
 * stray spaces, dashes or a leading '#' still work. */
export function normalizeRoomCode(input: string): string {
  return input
    .toUpperCase()
    .split('')
    .filter((c) => ALPHABET.includes(c))
    .join('');
}

export function isValidRoomCode(code: string): boolean {
  const n = normalizeRoomCode(code);
  return n.length >= 4 && n.length <= 8 && n === code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** The PeerJS peer id the room's host registers under. Deterministic from the code so a guest can
 * reach the host without any backend of our own — PeerJS's public broker is used only to exchange
 * this id and the initial WebRTC handshake; audio/data then flow directly peer-to-peer. */
export function peerIdForRoom(code: string): string {
  return PEER_PREFIX + normalizeRoomCode(code);
}

export function invitationUrl(code: string, origin = typeof location !== 'undefined' ? location.href.split('#')[0] : ''): string {
  return `${origin}#room=${normalizeRoomCode(code)}`;
}

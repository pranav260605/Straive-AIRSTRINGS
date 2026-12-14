import { describe, expect, it } from 'vitest';
import { generateRoomCode, invitationUrl, isValidRoomCode, normalizeRoomCode, peerIdForRoom } from '../src/network/roomCode';

describe('room code generation', () => {
  it('generates codes of the requested length from an unambiguous alphabet', () => {
    for (let i = 0; i < 50; i++) {
      const code = generateRoomCode();
      expect(code).toHaveLength(5);
      expect(code).not.toMatch(/[0O1IL]/);
      expect(code).toMatch(/^[A-Z0-9]+$/);
    }
  });
  it('supports a custom length', () => {
    expect(generateRoomCode(8)).toHaveLength(8);
  });
});

describe('normalization and validation', () => {
  it('normalizes case, dashes, spaces and a leading hash', () => {
    expect(normalizeRoomCode('ab3-cd')).toBe('AB3CD');
    expect(normalizeRoomCode(' ab3 cd ')).toBe('AB3CD');
    expect(normalizeRoomCode('#ab3cd')).toBe('AB3CD');
  });
  it('strips ambiguous characters that never appear in a generated code', () => {
    expect(normalizeRoomCode('A0O1IL9')).toBe('A9');
  });
  it('accepts well-formed codes and rejects malformed ones', () => {
    expect(isValidRoomCode('AB3CD')).toBe(true);
    expect(isValidRoomCode('ab3cd')).toBe(true);
    expect(isValidRoomCode('AB')).toBe(false); // too short
    expect(isValidRoomCode('')).toBe(false);
    expect(isValidRoomCode('ABCDEFGHI')).toBe(false); // too long
  });
  it('round-trips every generated code through validation', () => {
    for (let i = 0; i < 20; i++) expect(isValidRoomCode(generateRoomCode())).toBe(true);
  });
});

describe('peer id and invitation link', () => {
  it('derives a deterministic, prefixed peer id from the room code', () => {
    expect(peerIdForRoom('ab3cd')).toBe('straive-orchestra-AB3CD');
    expect(peerIdForRoom('AB3CD')).toBe(peerIdForRoom('ab3-cd'));
  });
  it('builds an invitation link carrying the normalized code as a hash fragment', () => {
    const url = invitationUrl('ab3cd', 'https://example.com/orchestra/');
    expect(url).toBe('https://example.com/orchestra/#room=AB3CD');
  });
});

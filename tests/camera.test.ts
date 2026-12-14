import { describe, expect, it } from 'vitest';
import { classifyCameraError } from '../src/tracking/camera';

describe('camera error handling', () => {
  it('classifies permission denied, no camera and busy camera', () => {
    expect(classifyCameraError({ name: 'NotAllowedError' }).kind).toBe('denied');
    expect(classifyCameraError({ name: 'NotFoundError' }).kind).toBe('no-camera');
    expect(classifyCameraError({ name: 'NotReadableError' }).kind).toBe('in-use');
    expect(classifyCameraError(new Error('boom')).kind).toBe('unknown');
  });
});

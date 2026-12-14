// Downloads the official MediaPipe Hand Landmarker model into public/models so it ships with the app.
// Needs internet access once (build time). Never run at runtime in users' browsers.
import { createWriteStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const URL_ = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'public', 'models');
const file = join(dir, 'hand_landmarker.task');
mkdirSync(dir, { recursive: true });
if (existsSync(file) && statSync(file).size > 1_000_000) {
  console.log('[airstrings] model already present:', file);
  process.exit(0);
}
try {
  const res = await fetch(URL_);
  if (!res.ok || !res.body) throw new Error('HTTP ' + res.status);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(file));
  console.log('[airstrings] model downloaded:', file, statSync(file).size, 'bytes');
} catch (e) {
  console.error('[airstrings] could not download model:', e.message);
  console.error('Download it manually from:\n  ' + URL_ + '\nand save it as public/models/hand_landmarker.task');
  process.exit(process.env.REQUIRE_MODEL ? 1 : 0);
}

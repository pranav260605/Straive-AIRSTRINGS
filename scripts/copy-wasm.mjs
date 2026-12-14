// Copies the MediaPipe WASM runtime from node_modules into public/wasm so the app
// serves it from its own origin (no third-party CDN needed for the runtime).
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const dest = join(root, 'public', 'wasm');
if (!existsSync(src)) {
  console.error('MediaPipe wasm folder not found. Run `npm ci` first.');
  process.exit(1);
}
mkdirSync(dest, { recursive: true });
cpSync(src, dest, { recursive: true });
console.log('[airstrings] MediaPipe WASM copied to public/wasm');

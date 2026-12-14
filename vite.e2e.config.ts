import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// TEST-ONLY build: swaps MediaPipe for a scriptable mock and points PeerJS at a local server, so the real
// WebRTC + audio + canvas pipeline can be driven end-to-end in headless Chrome. See docs/TESTING.md.
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: { alias: { '@mediapipe/tasks-vision': fileURLToPath(new URL('./tests/e2e/mockVision.ts', import.meta.url)) } },
  define: {
    'import.meta.env.VITE_PEER_HOST': JSON.stringify('localhost'),
    'import.meta.env.VITE_PEER_PORT': JSON.stringify('9000'),
    'import.meta.env.VITE_PEER_PATH': JSON.stringify('/'),
    'import.meta.env.VITE_PEER_SECURE': JSON.stringify('false'),
  },
  build: { target: 'es2022', outDir: 'dist-e2e', emptyOutDir: true, chunkSizeWarningLimit: 900 },
});

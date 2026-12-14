# Deploying AIRSTRINGS to GitHub Pages

> This document describes how to deploy. Nothing has been deployed on your behalf.

1. **Create a repository** on GitHub (any name; public or private depending on your plan). Do not add a README/licence (the project has them).
2. **Push the project** (from the extracted folder):
   ```bash
   git init -b main
   git add .
   git commit -m "AIRSTRINGS"
   git remote add origin https://github.com/USERNAME/REPOSITORY.git
   git push -u origin main
   ```
   (Or upload the files through the GitHub web UI.) `package-lock.json` must be included — CI uses `npm ci`.
3. **Base path:** nothing to configure. `vite.config.ts` uses a relative base (`./`), so the site works under `/REPOSITORY/`. If you prefer an absolute path, set `VITE_BASE=/REPOSITORY/` in the build step.
4. Open the repository **Settings → Pages**.
5. Under **Build and deployment → Source**, choose **GitHub Actions**.
6. The workflow `.github/workflows/deploy.yml` runs on every push to `main` (or run it manually from the **Actions** tab).
7. Wait for the **Deploy AIRSTRINGS to GitHub Pages** run to finish (lint → typecheck → tests → model download → build → deploy).
8. Open `https://USERNAME.github.io/REPOSITORY/`.

Webcam access needs a secure context. GitHub Pages serves HTTPS, and `http://localhost` also qualifies.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Blank page / 404 for scripts | Confirm Pages source is **GitHub Actions** and the run succeeded. Don't open `dist/index.html` from the file system — serve it (`npm run preview`). |
| "Hand-tracking model could not be loaded" | The model file is missing. Run `npm run fetch-model` locally (internet needed once) and rebuild, or check that the CI step "Download hand-tracking model" succeeded. The app falls back to the public Google URL; corporate networks may block it. |
| WASM 404 | `npm run prepare-assets` copies `node_modules/@mediapipe/tasks-vision/wasm` to `public/wasm`; it runs automatically before `dev` and `build`. |
| Camera permission denied | Click the camera/lock icon in the address bar → allow → press **Try again**. |
| No sound | Browsers require a click or key press first. Click the stage or press a string key; check the Mute button and system volume. |
| CI fails on `npm ci` | Make sure `package-lock.json` is committed. |
| Workflow can't deploy | Settings → Actions → General → Workflow permissions must allow the Pages deployment; the workflow already requests `pages: write` and `id-token: write`. |

## Straive Gesture Orchestra extras
- CI runs `npm run fetch-models` (hand model only — the face model used by the old drum kit is gone) before building.
- No secrets or backend are required. Optional **public** build variables (own PeerJS server, TURN relay) are
  listed in `.env.example` and `docs/ORCHESTRA.md` §5. In GitHub Actions set them as repository *Variables* and
  pass them to the build step with `env:` (they are baked into the page, so never use Secrets for them).
- For two players on different corporate networks, a TURN relay is the usual fix if the connection stays at
  "Connecting…". The public PeerJS broker has no uptime guarantee — do a dry run shortly before the talk.

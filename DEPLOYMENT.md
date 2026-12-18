# Deployment — Cloudflare Pages

FUNTRO is a static site (no build step) + one Pages Function for the global
leaderboard, hosted on **Cloudflare Pages**.
Production URLs: https://playfuntro.pages.dev/ and https://funtro.pages.dev/
(both projects deploy from `main`, verified live 18 Dec 2026).

## Settings
- Framework preset: None
- Build command: (empty)
- Build output directory: `/` (repository root)
- Production branch: `main`

## Leaderboard setup (one-time, free tier)
The leaderboard API lives in `functions/api/leaderboard.js` and needs a KV
namespace bound as **`LEADERBOARD`**. Without the binding the site still
works — the board just shows a "warming up" message.

1. Cloudflare dashboard → **Storage & Databases → KV** → Create namespace,
   name it `funtro-leaderboard`.
2. For **each** Pages project (`playfuntro` and `funtro`):
   **Settings → Bindings → Add → KV namespace**
   - Variable name: `LEADERBOARD`
   - KV namespace: `funtro-leaderboard`
   - Add it for **Production** (and Preview if offered).
3. Redeploy (Deployments → ⋯ → Retry deployment, or push any commit).
4. Verify: `GET https://playfuntro.pages.dev/api/leaderboard?game=tap`
   returns `{"game":"tap","entries":[...]}`.

Free-tier notes: KV free plan allows 100k reads/day and 1k writes/day.
Each score submission uses ~2 writes (board + cooldown key), so ~500
submissions/day fit comfortably. One key per game (`lb:<game>`), top 50
entries, best score per player name. Anti-spam: per-game score ceilings,
name validation, 15-second per-IP cooldown per game.

## Routing
`_redirects` rewrites `/games/*` to `/index.html` (200) so the shareable
game routes work. `_headers` sets baseline security headers. Challenge share
pages live in `/challenge/<slug>.html` with per-game OG images
(`og-<game>.png`).

## Deploying
Both Pages projects are connected to the GitHub repo; pushes to `main`
deploy automatically. After deploying, verify: `/`, all eight `/games/*`
routes, a challenge link (`/challenge/tap-trap.html?score=10`), the
leaderboard API above, PWA install, and offline reload.

GitHub Actions (`.github/workflows/quality.yml`) runs syntax checks and the
unit tests on pushes and pull requests to `main`. It does not deploy.

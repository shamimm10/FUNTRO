# Deployment — Cloudflare Pages

FUNTRO is a static site (no build step) hosted on **Cloudflare Pages**.
Production URL (intended): https://playfuntro.pages.dev/

> Status note (18 Dec 2026): both playfuntro.pages.dev and funtro.pages.dev
> returned 404 when checked. The code in this repo is deployable; the
> Cloudflare project configuration/deployment needs owner attention before
> advertising any URL as live.

## Settings
- Framework preset: None
- Build command: (empty)
- Build output directory: `/` (repository root)
- Production branch: `main`

## Routing
`_redirects` rewrites `/games/*` to `/index.html` (200) so the shareable
game routes work. `_headers` sets baseline security headers.

## Deploying
Preferred: connect the GitHub repo to the Cloudflare Pages project so pushes
to `main` deploy automatically. Alternatively use Direct Upload of the static
files (index.html, styles.css, app.js, sw.js, manifest.webmanifest, icons,
_headers, _redirects) and create a production deployment.

After deploying, verify: `/`, all four `/games/*` routes, a challenge link
(`/?game=tap&score=10`), PWA install, and offline reload.

GitHub Actions (`.github/workflows/quality.yml`) runs syntax checks and the
unit tests on pushes and pull requests to `main`. It does not deploy.

# FUNTRO — Tiny Games, Big Fun

FUNTRO is a mobile-first, static mini-game hub.

**Live site:** https://playfuntro.pages.dev/

## Games
- **Tap Trap** — timed tapping challenge with trap penalties.
- **Reaction Rush** — test your reaction time.
- **Emoji Decode** — decode emoji clues.
- **Quick Quiz** — five general-knowledge questions.

Each game has its own shareable route:
- https://playfuntro.pages.dev/games/tap-trap
- https://playfuntro.pages.dev/games/reaction-rush
- https://playfuntro.pages.dev/games/emoji-decode
- https://playfuntro.pages.dev/games/quick-quiz

## Technology and privacy
- Static HTML, CSS and JavaScript; no backend, account or database.
- Scores and play counts are stored only in the current browser using localStorage.
- No analytics or advertising scripts are included.
- The PWA manifest and service worker support installation and basic offline caching.
- No sound effects are implemented.

## Local testing
Open `index.html` directly for basic UI testing. To test service workers and installability, serve the folder over localhost or HTTPS.

## Deployment
The production site is hosted on Cloudflare Pages at `playfuntro.pages.dev`. The GitHub repository is the source of truth, but the Cloudflare project currently uses Direct Upload deployment rather than automatic GitHub builds. After changing files on `main`, upload the updated static assets and create a new production deployment in Cloudflare Pages.

GitHub Actions runs static quality checks on pushes and pull requests to `main`.

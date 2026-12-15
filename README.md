# FUNTRO — Tiny Games, Big Fun

A mobile-first, static mini-game hub. No backend, account, database, or paid service is required.

## Games
- **Tap Trap** — tap challenge with a timer and trap penalties.
- **Reaction Rush** — measure reaction time.
- **Emoji Decode** — decode emoji clues.
- **Quick Quiz** — five general-knowledge questions.

## Run locally
Open `index.html` in a browser. For service-worker/PWA testing, serve this folder over localhost or HTTPS.

## Deploy with GitHub Pages
1. Open **Settings → Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select **main** and **/(root)**, then Save.
4. Wait for the Pages deployment to finish.

A workflow in `.github/workflows/pages.yml` also provides an automated Pages build/deploy path if Pages is configured to use GitHub Actions.

## Notes
- Scores and play counts are stored in the current browser using localStorage.
- The project is client-side only. Scores are not synced between devices.
- No analytics or advertising scripts are included.
- Sound toggle is a UI placeholder; sound effects are not implemented yet.

## Privacy
No user account or server-side data collection is implemented. Browser-local scores can be cleared by clearing this site's browser data.

# Changelog

## 1.0.0 — initial public source preview

- Publish the existing local desktop project, including 20 game rooms,
  interactive tables, SQLite persistence, and the match-simulation journal.
- Make `npm start` load the production build; development mode uses an
  explicit `--dev` argument.
- Use relative Vite asset paths so local production files load correctly.
- Update Electron and build/test dependencies and refresh the lockfile.
- Add a real Electron startup check with a temporary database and fictional
  provider data.
- Add public setup instructions, CI, an empty configuration example, and
  licensing while preserving the bundled font notices.

Verification: 168 tests passed, TypeScript/Vite build passed, and the built
Electron app loaded its 20-room lobby and fresh local balance without Vite.

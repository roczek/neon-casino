# Neon Casino

[![CI](https://github.com/roczek/neon-casino/actions/workflows/ci.yml/badge.svg)](https://github.com/roczek/neon-casino/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A desktop side project built with **Electron, React, TypeScript, Express, and
SQLite**. It combines a neon game lobby with interactive tables, animated arcade
rooms, and a persistent play journal. The interface is primarily in Polish and
uses the product name **CASINO**; the original npm package name is `neon-royale`.

All play uses fictional, local Coins with no monetary value.

## Features

- **20 game rooms** across slots, table games, and arcade games.
- **Interactive Blackjack:** hit, stand, double, split, and dealer resolution.
- **Roulette:** selectable numbers and table boundaries with multi-bet validation.
- **Mines:** persistent hidden rounds, individual reveals, and cash-out.
- **Animated Plinko:** configurable boards, bounded batches, pause/resume, and history.
- **Player profile and SQLite journal:** balances, results, statistics, daily bonus,
  and demo reset.
- **Match simulation journal:** searchable fixtures, market filters, and saved
  accumulator estimates. A fictional feed works without an API key; optional
  The Odds API data is fetched by the local server.
- **Local fonts and original vector artwork**, keyboard-accessible controls,
  and reduced-motion support.

## Run locally

Requires **Node.js 22.12+** and npm. Node.js 24 LTS is used in CI.

```sh
git clone https://github.com/roczek/neon-casino.git
cd neon-casino
npm ci
npm run build
npm start
```

`npm start` loads the built application from `dist/` and starts its local API.
For development with hot reload:

```sh
npm run dev
```

The local API listens on `127.0.0.1:4317`; development Vite uses port `5173`.
The app creates `neon-royale.sqlite` locally to store demo progress.

### Optional match data

The default experience needs no credentials. To use The Odds API, copy
`.env.example` to `.env`, add your server-only `ODDS_API_KEY`, and restart.
Provider requests consume its quota. The UI distinguishes live provider data,
fictional fallback data, and estimated same-match combinations.

## Verify

```sh
npm test
npm run build
npm run smoke
```

The **168-test suite** covers game rules, balances, persistence, replay handling,
market normalization, and UI models. The Electron smoke check opens the built
app with a temporary database and fictional odds feed, then verifies that its
renderer and local API work together.

The smoke check is run on Windows in CI. Tests and the frontend build also run
on Linux. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Project structure

| Path | Purpose |
| --- | --- |
| `src/` | React rooms, components, styles, and UI models |
| `electron/main.cjs` | Desktop startup |
| `electron/server.cjs` | Local Express API and SQLite persistence |
| `electron/engine.cjs`, `interactive.cjs`, `mines.cjs` | Game rules and round state |
| `electron/sportsbook.cjs` | Match-feed adapter and quote validation |
| `scripts/` | Desktop smoke-check tooling |

[Detailed feature notes](USAGE.md) · [Engine notes](electron/ENGINE.md)

## License

Project code is MIT licensed. Bundled fonts retain their separate
[SIL Open Font License and copyright notices](public/FONT-LICENSES.txt).

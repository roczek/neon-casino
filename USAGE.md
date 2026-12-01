# CASINO — detailed feature notes

These notes describe the local project imported into Neon Casino. For current
setup commands and the public project overview, see [README.md](README.md).

Desktopowa aplikacja Electron + React/TypeScript typu **SOCIAL CASINO / DEMO**. Używa wyłącznie fikcyjnych Coins przechowywanych lokalnie w SQLite.

## Uruchomienie

```bash
npm install
npm run dev
```

Build produkcyjny frontendu:

```bash
npm run build
npm start
```

Testy:

```bash
npm test
```

## Game rooms

The demo contains 20 playable rooms with separate server-side rules:

- **Slots:** Neon Fruits, Mystic Temple, Ocean Treasures, Cyber Cards, Starlight 7s, Lunar Luxe, Pixel Pirates, Synthwave Jackpot
- **Tables:** Blackjack, Roulette, Baccarat, Dragon Tiger, Sic Bo, Poker Duel
- **Arcade:** Skyline Multiplier, Prism Plinko, Mines, Hi-Lo, Fortune Wheel, Double Flip

The round engine returns structured result details for each room. Roulette returns the wheel number and color, Blackjack returns both hands and scores, Mines returns selected cells and mine layout, and Crash returns the generated crash point and target.

The local API exposes:

```text
GET  /api/games          game catalog
POST /api/games/:id/play play a virtual round
GET  /api/history        recent Coins ledger
GET  /api/rounds         recent full round results
```

## Release QA

Before packaging, verify:

1. Every room appears in the lobby and its category filter.
2. Every room accepts a valid stake and persists the resulting balance/history.
3. Invalid stakes and invalid game options do not change the balance.
4. Roulette, Baccarat, Dragon Tiger, Sic Bo, Crash, Mines, Hi-Lo, and Coinflip options are validated server-side.
5. Reset removes demo history and restores the starting balance.
6. No payment, withdrawal, deposit, crypto, or real-money wagering code is present.

The application is intentionally a local social-casino simulation. Coins are fictional, non-transferable, and have no monetary value.

## CASINO / Match Department

The sportsbook is a **virtual-Coins accumulator calculator and saved-simulation
journal**, not a bookmaker or an automated match-settlement system. Saving a
simulation does not debit Coins, place a wager with a provider, or create a
casino win. Potential returns include the fictional stake and are not winnings.
Saved simulations persist in the existing SQLite file and are removed by the
confirmed demo reset.

The default live target is **The Odds API v4**. The local Node/Electron server
reads `ODDS_API_KEY` from its environment or the project `.env` (Node's built-in
`process.loadEnvFile`). Never prefix it with `VITE_`: Vite variables are public.
Do not commit `.env`, print keys, or paste them into the browser.

```dotenv
# Server-only configuration; add your key locally, never in source control.
ODDS_API_KEY=
ODDS_API_SPORTS=soccer_spain_la_liga
ODDS_API_REGIONS=eu,us
ODDS_API_CACHE_MS=60000
ODDS_API_STALE_MS=300000
```

Restart `npm run dev` after changing server environment settings.
Up to four comma-separated sport keys are supported. Use real in-season keys
from The Odds API `/v4/sports` directory; tennis keys vary by tournament.

- Bulk fixtures/odds: `https://api.the-odds-api.com/v4/sports/{sport}/odds`
  with `markets=h2h,totals,spreads`, `oddsFormat=decimal` and `dateFormat=iso`.
- Extended markets on demand:
  `/v4/sports/{sport}/events/{eventId}/odds`. Clicking **Pobierz dodatkowe rynki**
  requests available alternate totals (including 1.5 goals), BTTS, draw-no-bet,
  double chance, handicaps, score, corners/cards and player markets. Optional
  `ODDS_API_EVENT_MARKETS` overrides this request list.
- Authentication is sent in the server-side `x-api-key` header, not browser
  URLs. Provider payloads and error bodies are never logged or forwarded.
- Official endpoint documentation:
  <https://the-odds-api.com/liveapi/guides/v4/>.
  Market keys: <https://the-odds-api.com/sports-odds-data/betting-markets.html>.
- Requests consume the provider's quota. Bulk requests cost per market/region;
  extended-market requests can cost more. The 60-second server cache and
  concurrent-request deduplication limit accidental repeated bulk requests.
- **No key:** an explicitly labeled fictional DEMO feed is used.
  **Key invalid, quota exhausted or network failure:** a banner shows the
  sanitized provider status (such as `HTTP_401` or `HTTP_429`) and explicitly
  switches to fictional DEMO data. It never presents this as live data or
  invents a live match result.
- The UI shows provider/source, fetch timestamp, bookmaker and market update
  time. Unsupported/missing markets remain absent. Expired, suspended, invalid
  or missing-timestamp odds cannot be selected. An elapsed kickoff alone is
  labeled **status niepotwierdzony**, not treated as a verified live score.
- Availability depends on sport, bookmaker, region and subscription.
  Soccer player props are primarily available from US bookmakers; `us` is
  included by default. Team clean-sheet and European handicap capabilities exist
  in the provider-neutral model but are not synthesized if the provider omits
  them. No odds are calculated from unrelated markets.

Local API:

```text
GET  /api/sportsbook/events       source, timestamp, normalized fixtures/odds
GET  /api/sportsbook/events/:id   fetch additional supplied markets
POST /api/sportsbook/quote        validate current selections and AKO math
POST /api/sportsbook/slips        persist a validated simulation (no debit)
GET  /api/sportsbook/slips        recent saved simulations
```

Quotes accept `{ stake, selections: [{ id, eventId, price }] }`. The server
validates every supplied selection against known fresh odds. Changed prices,
unknown selections and suspended markets are rejected. Multiple different
selections from one match are supported, and may be mixed with selections from
other matches. Exact duplicates (including the same logical outcome from
different bookmakers), recognized mutually exclusive outcomes, and incompatible
over/under ranges are rejected. Limits: **1–12 total selections**, 10–1000 Coins,
combined decimal odds at most 1,000,000. Returns are rounded down to whole Coins.

### Same-match pricing and compact sportsbook

The Odds API supplies prices for **individual legs**, not a priced correlated
same-game combination. Same-match quotes therefore retain the original individual
prices and explicitly return:

```json
{
  "quoteSource": "demo-estimate",
  "sameMatchGroups": [{"eventId": "fixture-id", "count": 2}],
  "pricing": {
    "method": "estimated_same_match_product",
    "estimated": true,
    "providerCalculated": false,
    "correlationAdjusted": false,
    "explanation": "Estymata demo: iloczyn kursów pojedynczych typów..."
  }
}
```

The existing `source` field still identifies the individual-leg feed (`live` or
`demo`); it must not be interpreted as provider approval of combined odds.
`combinedOdds` and `potentialReturn` remain backward-compatible fields, but for
same-match combinations are clearly labeled virtual **estimates** in the UI and
saved simulation journal. The server does not infer a genuine correlation-adjusted
price or claim exhaustive cross-market compatibility checking. Ordinary
multi-match quotes use `pricing.method = independent_legs_product`.

The sportsbook uses compact fixture rows, match search, sport/league/source
filters, and seven keyboard-accessible market tabs: Popularne, Wynik, Gole,
Gracze, Rogi, Kartki, Specjalne. Related market lines are collapsible. Automatic
source selection uses the first available source **within the selected tab**,
not a best-price algorithm or a synthetic combination. Additional markets are
fetched explicitly to avoid consuming quota on every tab change.

The slip groups all selections by fixture; clicking an already-selected outcome
removes only that leg. Individual legs, whole match groups, or the entire slip
can be removed. The desktop slip is sticky and collapsible; the mobile slip is
a collapsible bottom drawer. Source and fetch timestamp remain visible. The
`Na żywo` filter requires a confirmed provider status; elapsed kickoff alone is
shown as unconfirmed under `Wszystkie`, never invented as live match data.

## Stakes, roulette table, display references

- All rounds retain the compatible **10–1000 Coins** server limit. Larger presets
  (250 / 500 / 1000), amount input, ±50, half, max and clear are available.
  Max respects the available local balance; an empty/invalid stake cannot play.
- Roulette has actual boundary targets: click between adjacent numbers for a
  split, at the four-number crossing for a corner, or on a trio edge for a
  street. Chips are shown once at their exact target. Keyboard-accessible
  filters, add/remove mode and Delete/Backspace on a focused target support
  increasing/removing bets without a separate ledger. The compact summary
  keeps the chip value, total, half, clear, spin and result visible.
- Roulette also accepts `options.betMap`, e.g.
  `{ "split:1,2": 100, "corner:1,2,4,5": 50, "red": 250 }`.
  Each key and geometry is validated server-side; total must equal `stake`.
  The old `options.choice` and `options.bets` formats remain supported.
- Prism Plinko now uses 12/16 server-randomized bounces and 13/17 symmetric
  payout areas. Auto mode is primary, with bounded batches, pause/resume/stop,
  manual drops, queue/history and aggregate returns. At most three balls animate
  at once. Numbered payout tiles wrap safely on small screens. The legacy API
  still defaults to eight rows when `rows` is omitted.
- Mines now starts a persistent hidden round, accepts individual safe reveals,
  and supports Cash Out. Mine hits lose; the last safe cell auto-settles.
  Layouts remain private until settlement; version checks prevent replays/races.
  The old one-click endpoint remains available. See `electron/ENGINE.md`.
- The selected display currency is the primary unit across balances, stakes,
  results, profile totals, history and sportsbook: Coins, USD, EUR, BTC or ETH.
  Non-Coins views are **fictional demo estimates**. Rates are internal,
  immutable references in `src/currency.ts`, not editable settings. Old saved
  custom rates are ignored. Only currency preference is stored locally.
  They are not market rates or exchange values. Inputs convert to whole virtual
  Coins; API payloads and SQLite accounting remain Coins. No transfers or redemption.
- The visual system uses original inline vector illustrations, responsive
  editorial room collections, a condensed display scale and tabular numeric
  controls. Motion respects reduced-motion preferences.

### Local typography and identity

The user-facing product name is **CASINO** (document title, Electron app/window,
header, tables and footer). The technical npm/folder name stays unchanged for
tooling compatibility.

Game-room typography uses bundled **Barlow Condensed** for the arcade/display
scale, **DM Mono** for tabular stake/return values, and **DM Sans** for readable
controls and operational labels. These fonts load locally, including offline;
room typography does not depend on a Google Fonts request. Font copyright
notices and the SIL Open Font License are shipped in `public/FONT-LICENSES.txt`
and copied into the production build.

## Ważne

To nie jest platforma hazardowa ani finansowa. Coins nie mają wartości pieniężnej. Aplikacja nie obsługuje płatności, depozytów, wypłat, kryptowalut ani wymiany środków. Wyniki są symulacją, a losowanie odbywa się po stronie lokalnego serwera przez bezpieczny generator Node.js. Reset konta usuwa wyłącznie lokalne dane demonstracyjne.

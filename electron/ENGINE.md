# Virtual Coins engine

All Coins are local, fictional, non-transferable points with no monetary value.
There are no payments, deposits, withdrawals, crypto, or financial wagering.

## Compatible API

Existing routes and response fields remain available. To play:

```http
POST /api/games/roulette/play
Content-Type: application/json

{"stake":100,"options":{"choice":"number","number":0}}
```

`stake` must be an integer from 10 through 1000. Plain decimal numeric strings
remain supported for existing clients. Every game works with just `{ "stake": 50 }`;
options are not required. Invalid options fail before changing any state.

Existing `game`, `win`, `multiplier`, `result`, and `symbol` response fields are
preserved. Additional fields are `details`, `virtualOnly`, `roundId`, `stake`,
`coins` (the new balance), and `createdAt` (UTC). `win` is the **gross return**,
including any returned stake; net change is `win - stake`. Awards are rounded
down to whole Coins. A positive return retains the legacy `WIN` status even
when it is a refund or smaller than the stake.

`GET /api/history` retains its existing most-recent-20 ledger entries.
`GET /api/rounds` adds the most recent 20 full round responses, newest first.
All rounds remain stored locally until the existing demo reset endpoint clears
them. Old profile and history data survive the additive schema migration.

## Rules and optional choices

### Interactive Mines and Plinko batches

Legacy `/api/games/mines/play` and default eight-row Plinko remain compatible.
The UI now uses:

- `POST /api/mines/start {stake, mineCount}` (1–24 mines, 25 cells).
  Debits once and persists the server-generated hidden layout.
- `GET /api/mines/session` restores the latest round. Active responses never
  include the mine layout.
- `POST /api/mines/:id/action {action: "reveal", cell, version}` or
  `{action: "cashout", version}`. Repeated cells, stale versions, concurrent
  starts, and actions after settlement are rejected. Cashout requires a safe
  pick; revealing every safe cell auto-cashes out. A hit reveals all mines.
  Multiplier = floor(0.96 / survivalProbability × 100) / 100; integer return
  is floored. Start, reveal and settlement all use atomic durable transactions.
- Plinko accepts optional `rows: 8 | 12 | 16` and `risk: low | medium | high`.
  Missing rows retains 8. New 12/16-row payout arrays are shared with the UI
  in `src/plinkoTables.json`; paths and payout amounts remain server-authoritative.
- `POST /api/plinko/batch {requestId, stake, count, options}` commits 1–8
  rounds in one transaction / disk write. Responses contain individual durable
  rounds, balance, and an insufficient-funds flag. A repeated requestId replays
  the original response without further settlement; changed parameters reject.
  A partial batch stops before the first unaffordable drop.
- UI Auto submits batches of at most six and animates at most three balls via
  Web Animations, not React frame updates. Pause/Stop prevent future batches;
  already committed balls always remain accounted for. Failed responses retain
  the request id for safe recovery. Reduced motion skips travel animation.

All amounts sent to the API remain integer virtual Coins. Display currencies
use immutable, fictional reference rates in `src/currency.ts`, not editable
settings or market quotes. Old locally saved custom rates are ignored; only
the display currency is persisted. There is no rate-editing API.

| Game | One-click rules / options |
| --- | --- |
| Eight slot games | Three independent weighted reels; each title has its own symbols, weights and triple/pair payouts in `SLOT_PROFILES`. |
| Blackjack | One 52-card deck; both hands draw to 17 and stand on soft 17. Naturals return 2.5x, normal wins 2x, pushes 1x. No split/double or interactive hand state. |
| Roulette | European wheel 0–36. `choice`: `red` (default), `black`, `odd`, `even`, `number`. For `number`, `number` defaults to 0. Straight-up returns 36x; other choices 2x. Zero loses all outside choices. |
| Baccarat | Single deck, natural and standard third-card rules. `choice`: `player` (default), `banker`, `tie`. Returns 2x/1.95x/9x; a tie refunds player/banker choices. |
| Dragon Tiger | Two cards without replacement, ace low; suits ignored. `choice`: `dragon` (default), `tiger`, `tie`. Side wins return 2x, tie choice 12x; side choices get half back on a tie. |
| Sic Bo | Three dice. `choice`: `small` (default, 4–10), `big` (11–17), `triple`. Triples lose small/big; side wins return 2x, any triple returns 31x. |
| Poker Duel | Two five-card hands without replacement; standard rankings and kickers, including ace-low straights. Higher hand returns 2x, exact tie 1x. |
| Skyline Multiplier (`crash`) | Preselected `target` defaults to 2, range 1.10–100 with at most two decimals. An inverse-distribution crash point is drawn once, capped at 100. Meeting the target returns target x. No timing or client-selected outcomes. |
| Prism Plinko (`plinko`) | Eight independent binary bounces select one of nine symmetric payout buckets. |
| Mines | 25 cells. `mineCount`: 1–10 (default 3). `picks`: 1–10 unique cell indices 0–24 (default `[0,6,12]`). Unique mines drawn without replacement; a safe reveal uses a survival-probability payout. |
| Hi-Lo (`hilo`) | Two independent ranks 1–13. `choice`: `higher` (default), `lower`. Ties lose. Payout depends on the first rank's winning-rank count. |
| Fortune Wheel (`wheel`) | Twelve equally likely segments with different payouts. |
| Double Flip (`coinflip`) | Two independent coin flips. `choice`: `heads` (default), `tails`. Both must match; returns 3.8x. |

The legacy `/api/games/blackjack/play` remains a one-click compatibility route.
The UI now uses the interactive session API below. Other game rooms retain
their documented settlement rules. Existing catalog `maxWin` values are retained as
legacy display metadata; authoritative payouts come from the rules above.

## Integrity and persistence

- Production randomness uses Node's cryptographic `randomInt` (no `Math.random`).
  Deterministic random sources can only be injected by local test code.
- Balance checks and synchronous settlement prevent concurrent requests from
  overdrawing the shared local profile.
- A round updates balance, counters, ledger, and full result together in SQLite.
  A failed write restores the in-memory database snapshot; success is returned
  only after the exported database is atomically renamed over the saved file.
- Bonus and demo reset use the same transaction mechanism. The bonus is limited
  to once per UTC date.
- `startApi()` still listens on `127.0.0.1:4317`. Optional local configuration
  supports temporary databases and ephemeral ports for isolated tests.
- This remains a single-process local demo, not a shared/network server. Do not
  run multiple independent writers against the same SQLite file.

Run `npm test` for engine and HTTP/persistence regression tests.

## Interactive Blackjack

- `GET /api/blackjack/session` returns the latest local session (or `null`).
- `POST /api/blackjack/start` with `{ "stake": 50 }` debits and persists a hand.
- `POST /api/blackjack/:id/action` with `{ "action": "hit", "version": 0 }`
  advances that hand. Actions: `hit`, `stand`, `double`, `split`, `dealer`.
  Use the returned `version` and server-provided `actions` for every request.
  Stale versions and unavailable actions fail without changing Coins.
- The deck never leaves the server; the hole card remains hidden during the
  player phase. Naturals settle immediately. Dealer stands on soft 17.
- Double is allowed on two-card hands, including after split; it adds a matching
  wager, draws one card and ends the hand. One split (two equal-value cards) is
  supported. Split aces draw one card each. Split 21 pays 2×, not natural 2.5×.
- Dealer phase is persisted separately. The UI calls `dealer` after displaying
  the turn; interrupted sessions can be resumed after restart.
- Each debit, action version, deck update, final credit and round record uses the
  same existing atomic SQLite transaction/write mechanism. Completed rounds
  contribute once to history, counters and statistics; split hands form one round.

## Roulette chip table

`POST /api/games/roulette/play` also accepts:

```json
{"stake":30,"options":{"bets":[
  {"type":"straight","numbers":[0],"amount":10},
  {"type":"red","amount":20}
]}}
```

The sum must equal `stake` (10–1000 Coins). All amounts are positive integer
Coins, at most 100 bets per spin. Each inside bet is geometry-validated:
`straight` (36×), adjacent `split` (18×), row `street` (12×), rectangular
`corner` (9×). Outside choices: `red`, `black`, `odd`, `even`, `low`, `high`
(2×); `dozen` or `column` with `selection` 1–3 (3×). Zero loses every outside
bet. Split zero can connect to 1, 2, or 3. Returns include the original wager.
All bets settle against one server-generated number; response `details.bets`
contains coverage and gross return for each bet.

## Persistent player statistics

`GET /api/stats?since=<ISO timestamp>` returns:

- `allTime` and `session` summaries: `wagered`, `returned`, `net`, `rounds`,
  `wins`, `losses`, `pushes`, `blackjackWins` (natural Blackjack hands),
  `rouletteSpins`, `slotsSpins`, `arcadeRounds`, `biggestWin` (gross return),
  `biggestWager`, and `perGame` breakdown.
- `recent`: up to 50 rounds, including game, virtual stake, gross returned Coins,
  net result, `WIN`/`LOSS`/`PUSH`, multiplier and UTC timestamp.
- `pendingWager`: Coins committed to an unfinished Blackjack session.

Statistics are derived from persisted authoritative round records, not
client-maintained counters. They include completed rounds only; outstanding
wagers are displayed separately. Net is returned minus wagered, wins/losses
compare gross return with total wager, and bonuses are excluded. A split round
includes all split/double stakes. Session filtering uses round completion time;
the UI session starts when the application opens. Invalid timestamps return 400.
`POST /api/demo/reset` atomically clears history, rounds and Blackjack sessions,
restores demo Coins, and therefore clears all derived statistics. The profile UI
requires explicit confirmation before calling it.

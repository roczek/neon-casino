# Contributing

Use Node.js 22.12+ (CI uses Node.js 24). Install with `npm ci`.
Use `npm run dev` for the desktop app with hot reload.

Before a pull request, run:

```sh
npm test
npm run build
npm run smoke
```

The smoke check uses an isolated demo database and fictional match data.
It is currently exercised on Windows.

Keep game-rule and balance changes covered by the existing engine/API suites.
For UI changes, describe the affected room and include reproduction steps.
Treat provider fixtures as synthetic test data; keep local credentials and
personal databases out of commits.

Report bugs with the operating-system/Node versions, room or feature, exact
steps, and expected versus actual results. Documentation fixes and accessibility
improvements are welcome.

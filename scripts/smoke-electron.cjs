const assert = require('node:assert/strict');
const path = require('node:path');
const { app } = require('electron');
const { pathToFileURL } = require('node:url');
const server = require('../electron/server.cjs');
const { createOddsProvider } = require('../electron/sportsbook.cjs');

const directory = process.env.NEON_SMOKE_DIRECTORY;
if (!directory) throw new Error('Run npm run smoke.');
app.setPath('userData', path.join(directory, 'user-data'));
app.disableHardwareAcceleration();

let api;
const originalStart = server.startApi;
server.startApi = async () => {
  api = await originalStart({
    port: 0,
    dbPath: path.join(directory, 'demo.sqlite'),
    oddsProvider: createOddsProvider({ env: {} }),
  });
  return api;
};

const deadline = setTimeout(() => {
  console.error('Desktop smoke check timed out.');
  app.exit(1);
}, 40_000);

app.once('browser-window-created', (_event, win) => {
  win.hide();
  const origin = `http://127.0.0.1:${api.address().port}`;
  win.webContents.session.webRequest.onBeforeRequest({
    urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'],
  }, (details, callback) => {
    if (details.url.startsWith('http://127.0.0.1:4317/')) {
      callback({ redirectURL: origin + new URL(details.url).pathname + new URL(details.url).search });
    } else {
      callback({ cancel: new URL(details.url).origin !== origin });
    }
  });
  win.webContents.once('did-finish-load', async () => {
    try {
      assert.equal(win.webContents.getURL(), pathToFileURL(path.resolve(__dirname, '../dist/index.html')).href);
      await win.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const ready = () => document.querySelectorAll('.game-card').length === 20
          && document.querySelector('.balance strong')?.textContent !== '—'
          && !!document.querySelector('.balance strong');
        if (ready()) { resolve(); return; }
        const observer = new MutationObserver(() => {
          if (ready()) { clearTimeout(timer); observer.disconnect(); resolve(); }
        });
        const timer = setTimeout(() => { observer.disconnect(); reject(new Error('Lobby or balance did not load')); }, 15000);
        observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
      })`);
      const state = await win.webContents.executeJavaScript(`(async () => {
        await document.fonts.ready;
        return {
          title: document.title,
          rooms: document.querySelectorAll('.game-card').length,
          alert: document.querySelector('[role="alert"]')?.textContent || '',
          stylesheets: document.styleSheets.length,
          requireType: typeof require
        };
      })()`);
      assert.equal(state.title, 'CASINO');
      assert.equal(state.rooms, 20);
      assert.equal(state.alert, '');
      assert.ok(state.stylesheets > 0, 'built styles must load over file://');
      assert.equal(state.requireType, 'undefined');
      const games = await (await fetch(origin + '/api/games')).json();
      const profile = await (await fetch(origin + '/api/profile')).json();
      assert.equal(games.length, 20);
      assert.equal(profile.coins, 10000);
      console.log('PASS: built desktop app loads 20 rooms, local styles, and a fresh SQLite balance without Vite.');
      clearTimeout(deadline);
      await new Promise(resolve => api.close(resolve));
      app.exit(0);
    } catch (error) {
      console.error(error);
      clearTimeout(deadline);
      app.exit(1);
    }
  });
});

require('../electron/main.cjs');

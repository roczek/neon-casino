import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import initSqlJs from 'sql.js';
import serverModule from './server.cjs';

const { startApi, games } = serverModule;
const servers = [];
const directories = [];
async function open(options = {}) {
  const server = await startApi({ port: 0, dbPath: ':memory:', ...options });
  servers.push(server);
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    server,
    async get(route) { return (await fetch(base + route)).json(); },
    async post(route, body) {
      const response = await fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: response.status, data: await response.json() };
    },
    base,
  };
}
function temporaryDatabase() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'neon-engine-'));
  directories.push(directory);
  return path.join(directory, 'test.sqlite');
}
function close(server) {
  return new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  });
}
afterEach(async () => {
  for (const server of servers.splice(0)) if (server.listening) await close(server);
  // Only test-owned, uniquely generated directories are removed.
  for (const directory of directories.splice(0)) fs.rmSync(directory, { recursive: true });
});

describe('compatible local API and durable virtual balances', () => {
  it('serves all existing routes and preserves play response fields', async () => {
    const api = await open({ randomInt: () => 0 });
    expect(await api.get('/api/games')).toEqual(games);
    expect((await api.get('/api/profile')).sound).toBe(true);
    expect(await api.get('/api/balance')).toEqual({ coins: 10000 });
    expect(await api.get('/api/history')).toEqual([]);
    const { status, data } = await api.post('/api/games/coinflip/play', { stake: '100' });
    expect(status).toBe(200);
    expect(data).toMatchObject({ win: 380, multiplier: 3.8, result: 'WIN', symbol: '◐', game: { id: 'coinflip' }, virtualOnly: true, stake: 100, coins: 10280 });
    expect(data.roundId).toMatch(/^[0-9a-f-]{36}$/);
    expect((await api.get('/api/profile'))).toMatchObject({ gamesPlayed: 1, biggestWin: 380, coins: 10280 });
    expect((await api.get('/api/history')).map(row => row.delta)).toEqual([380, -100]);
    expect(await api.get('/api/rounds')).toEqual([data]);
  });

  it('persists all 20 game results and accounting across a restart', async () => {
    const dbPath = temporaryDatabase();
    const api = await open({ dbPath, randomInt: () => 0 });
    let balance = 10000, biggestWin = 0;
    const results = [];
    for (const game of games) {
      const round = await api.post(`/api/games/${game.id}/play`, { stake: 10 });
      expect(round.status).toBe(200);
      balance += round.data.win - 10;
      biggestWin = Math.max(biggestWin, round.data.win);
      expect(round.data.coins).toBe(balance);
      results.unshift(round.data);
    }
    const history = await api.get('/api/history');
    await close(api.server);
    const reopened = await open({ dbPath });
    expect(await reopened.get('/api/rounds')).toEqual(results);
    expect(await reopened.get('/api/history')).toEqual(history);
    expect(await reopened.get('/api/profile')).toMatchObject({ coins: balance, gamesPlayed: 20, biggestWin });
    expect(fs.readdirSync(path.dirname(dbPath))).toEqual(['test.sqlite']);
  });

  it('keeps existing SQLite profiles and history on schema upgrade', async () => {
    const dbPath = temporaryDatabase();
    const SQL = await initSqlJs();
    const db = new SQL.Database();
    db.run('CREATE TABLE profile (id INTEGER PRIMARY KEY, nickname TEXT, coins INTEGER, level INTEGER, gamesPlayed INTEGER, biggestWin INTEGER, dailyClaimed TEXT, sound INTEGER, animation INTEGER, roundLimit INTEGER)');
    db.run("INSERT INTO profile VALUES (1, 'Existing player', 4321, 8, 12, 500, '', 0, 1, 50)");
    db.run('CREATE TABLE history (id INTEGER PRIMARY KEY AUTOINCREMENT, gameId TEXT, delta INTEGER, label TEXT, createdAt TEXT)');
    db.run("INSERT INTO history(gameId, delta, label, createdAt) VALUES ('bonus', 500, 'Old bonus', '2026-01-01T00:00:00Z')");
    fs.writeFileSync(dbPath, db.export());
    db.close();
    const api = await open({ dbPath });
    expect(await api.get('/api/profile')).toMatchObject({ nickname: 'Existing player', coins: 4321, gamesPlayed: 12, sound: false });
    expect((await api.get('/api/history'))[0].label).toBe('Old bonus');
    expect(await api.get('/api/rounds')).toEqual([]);
  });

  it('rejects invalid requests without consuming Coins or history', async () => {
    const api = await open();
    const before = await api.get('/api/profile');
    for (const body of [undefined, null, [], {}, { stake: true }, { stake: [10] }, { stake: {} }, { stake: '1e2' }, { stake: ' 10 ' }, { stake: 9 }, { stake: 1001 }, { stake: 10.5 }, { stake: 10, options: null }, { stake: 10, options: { choice: 'wrong' } }]) {
      expect((await api.post('/api/games/coinflip/play', body)).status).toBe(400);
    }
    expect((await api.post('/api/games/no-such-game/play', { stake: 10 })).status).toBe(400);
    expect(await api.get('/api/profile')).toEqual(before);
    expect(await api.get('/api/history')).toEqual([]);
    expect(await api.get('/api/rounds')).toEqual([]);
    const invalid = await fetch(api.base + '/api/games/coinflip/play', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"stake":' });
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error).toBeTruthy();
  });

  it('cannot overdraw when requests arrive together', async () => {
    const api = await open({ randomInt: size => size - 1 });
    const requests = await Promise.all(Array.from({ length: 12 }, () => api.post('/api/games/coinflip/play', { stake: 1000 })));
    expect(requests.filter(result => result.status === 200)).toHaveLength(10);
    expect(requests.filter(result => result.status === 400)).toHaveLength(2);
    expect(await api.get('/api/profile')).toMatchObject({ coins: 0, gamesPlayed: 10, biggestWin: 0 });
    expect(await api.get('/api/rounds')).toHaveLength(10);
  });

  it('rolls back a failed persistence operation, including debit, reward, history and counter', async () => {
    const dbPath = temporaryDatabase();
    let fail = false;
    const api = await open({
      dbPath, randomInt: () => 0,
      writeFile: (...args) => { if (fail) throw new Error('Test disk full'); return fs.writeFileSync(...args); },
    });
    const initialDisk = fs.readFileSync(dbPath);
    fail = true;
    expect((await api.post('/api/games/coinflip/play', { stake: 100 })).status).toBe(400);
    expect(await api.get('/api/profile')).toMatchObject({ coins: 10000, gamesPlayed: 0, biggestWin: 0 });
    expect(await api.get('/api/history')).toEqual([]);
    expect(await api.get('/api/rounds')).toEqual([]);
    expect(fs.readFileSync(dbPath)).toEqual(initialDisk);
    expect((await api.post('/api/bonus/claim')).status).toBe(400);
    expect((await api.get('/api/profile')).dailyClaimed).toBe('');
    fail = false;
    expect((await api.post('/api/games/coinflip/play', { stake: 100 })).status).toBe(200);
    fail = true;
    expect((await api.post('/api/demo/reset')).status).toBe(400);
    expect(await api.get('/api/profile')).toMatchObject({ coins: 10280, gamesPlayed: 1 });
    expect(await api.get('/api/rounds')).toHaveLength(1);
  });

  it('does not debit on a failed random generator', async () => {
    const api = await open({ randomInt: () => { throw new Error('RNG unavailable'); } });
    expect((await api.post('/api/games/coinflip/play', { stake: 100 })).status).toBe(400);
    expect(await api.get('/api/balance')).toEqual({ coins: 10000 });
    expect(await api.get('/api/history')).toEqual([]);
  });

  it('claims the UTC daily bonus only once and persists reset', async () => {
    const dbPath = temporaryDatabase();
    const api = await open({ dbPath, randomInt: () => 0 });
    const claims = await Promise.all([api.post('/api/bonus/claim'), api.post('/api/bonus/claim')]);
    expect(claims.map(result => result.status).sort()).toEqual([200, 409]);
    expect(await api.get('/api/balance')).toEqual({ coins: 10500 });
    await close(api.server);
    const reopened = await open({ dbPath, randomInt: () => 0 });
    expect((await reopened.post('/api/bonus/claim')).status).toBe(409);
    await reopened.post('/api/games/coinflip/play', { stake: 10 });
    expect((await reopened.post('/api/demo/reset')).data).toMatchObject({ coins: 10000, gamesPlayed: 0, biggestWin: 0, dailyClaimed: '' });
    await close(reopened.server);
    const reset = await open({ dbPath });
    expect(await reset.get('/api/history')).toEqual([]);
    expect(await reset.get('/api/rounds')).toEqual([]);
    expect(await reset.get('/api/profile')).toMatchObject({ coins: 10000, gamesPlayed: 0 });
  });
});

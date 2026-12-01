import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import server from './server.cjs';
import interactive from './interactive.cjs';
const { startBlackjack, actBlackjack, publicBlackjack, rouletteCoverage, resolveRouletteBets } = interactive;
const running = [], dirs = [];
async function open(options = {}) {
  const instance = await server.startApi({ dbPath: ':memory:', port: 0, ...options });
  running.push(instance);
  const base = `http://127.0.0.1:${instance.address().port}`;
  return { instance, get: route => fetch(base + route).then(r => r.json()), post: async (route, body) => {
    const response = await fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
  } };
}
async function close(instance) { await new Promise(resolve => { instance.close(resolve); instance.closeAllConnections(); }); }
afterEach(async () => {
  for (const instance of running.splice(0)) if (instance.listening) await close(instance);
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true });
});
function sequence(ids) {
  const remaining = Array.from({ length: 52 }, (_, i) => i);
  const values = ids.map(id => { const index = remaining.indexOf(id); remaining.splice(index, 1); return index; });
  return () => values.length ? values.shift() : 0;
}
const hand = (cards, dealer = [10, 7], stake = 100) => ({
  id: 'test', version: 0, phase: 'player', deck: [{ rank: 5, suit: '♣' }, { rank: 10, suit: '♣' }, { rank: 3, suit: '♣' }],
  dealer: dealer.map(rank => ({ rank, suit: '♥' })), activeHand: 0, totalStake: stake,
  hands: [{ cards: cards.map(rank => ({ rank, suit: '♠' })), stake, split: false, status: 'playing' }],
});
describe('interactive Blackjack rules', () => {
  it('hides the dealer hole card and deck', () => {
    const state = startBlackjack(100, sequence([9, 5, 8, 6]));
    const view = publicBlackjack(state, 900);
    expect(view.dealer[1]).toBeNull(); expect(view.deck).toBeUndefined(); expect(view.dealerScore).toBeNull();
    expect(view.actions).toContain('hit');
  });
  it('settles natural blackjack and natural push', () => {
    expect(startBlackjack(100, sequence([0, 12, 8, 6]))).toMatchObject({ phase: 'settled', win: 250 });
    expect(startBlackjack(100, sequence([0, 12, 13, 25]))).toMatchObject({ phase: 'settled', win: 100 });
  });
  it('hits, stands and runs the dealer without auto-playing the player', () => {
    let state = actBlackjack(hand([5, 6], [8, 7]), 'hit', 1000, () => 0);
    expect(state.hands[0].cards).toHaveLength(3); expect(state.phase).toBe('player');
    state = actBlackjack(state, 'stand', 1000, () => 0);
    expect(state.phase).toBe('dealer');
    state = actBlackjack(state, 'dealer', 1000, () => 0);
    expect(state.dealer).toHaveLength(3); expect(state.phase).toBe('settled');
  });
  it('double adds exactly one stake and one card then ends the hand', () => {
    const state = actBlackjack(hand([5, 6]), 'double', 100, () => 0);
    expect(state.totalStake).toBe(200); expect(state.hands[0].stake).toBe(200);
    expect(state.hands[0].cards).toHaveLength(3); expect(state.phase).toBe('dealer');
    expect(() => actBlackjack(hand([5, 6]), 'double', 99, () => 0)).toThrow();
  });
  it('supports split, blocks resplit, and permits double after split', () => {
    const state = actBlackjack(hand([8, 8]), 'split', 1000, () => 0);
    expect(state.hands).toHaveLength(2); expect(state.totalStake).toBe(200);
    expect(publicBlackjack(state, 1000).actions).not.toContain('split');
    expect(publicBlackjack(state, 1000).actions).toContain('double');
    expect(() => actBlackjack(hand([8, 7]), 'split', 1000, () => 0)).toThrow();
  });
  it('split aces receive one card each and cannot receive natural payout', () => {
    const state = actBlackjack(hand([1, 1]), 'split', 1000, () => 0);
    expect(state.phase).toBe('dealer');
    expect(state.hands.every(h => h.cards.length === 2 && h.split)).toBe(true);
    const settled = actBlackjack(state, 'dealer', 1000, () => 0);
    expect(settled.hands.some(h => h.status === 'blackjack')).toBe(false);
  });
  it('handles bust, push, and dealer standing on soft 17', () => {
    let state = actBlackjack(hand([10, 9]), 'hit', 1000, () => 0);
    state = actBlackjack(state, 'dealer', 1000, () => 0);
    expect(state.hands[0]).toMatchObject({ status: 'bust', win: 0 });
    state = actBlackjack(hand([10, 7], [1, 6]), 'stand', 1000, () => 0);
    state = actBlackjack(state, 'dealer', 1000, () => 0);
    expect(state.dealer).toHaveLength(2); expect(state.win).toBe(100);
    expect(() => actBlackjack(state, 'hit', 1000, () => 0)).toThrow();
  });
});
describe('roulette multi-bet validation', () => {
  it.each([
    [{ type: 'straight', numbers: [0] }, 0, 360],
    [{ type: 'split', numbers: [1, 2] }, 2, 180],
    [{ type: 'split', numbers: [1, 4] }, 4, 180],
    [{ type: 'street', numbers: [1, 2, 3] }, 3, 120],
    [{ type: 'corner', numbers: [1, 2, 4, 5] }, 5, 90],
    [{ type: 'dozen', selection: 2 }, 24, 30],
    [{ type: 'column', selection: 3 }, 36, 30],
    [{ type: 'high' }, 19, 20],
    [{ type: 'low' }, 18, 20],
  ])('settles %j using the correct gross multiplier', (bet, number, win) => {
    expect(resolveRouletteBets(10, [{ ...bet, amount: 10 }], () => number).win).toBe(win);
  });
  it('outside bets never win on zero', () => {
    for (const type of ['red', 'black', 'even', 'odd', 'low', 'high', 'dozen', 'column']) {
      expect(resolveRouletteBets(10, [{ type, amount: 10, selection: 1 }], () => 0).win).toBe(0);
    }
  });
  it('rejects malformed geometry, arbitrary coverage, duplicate numbers and wrong totals', () => {
    for (const bet of [
      { type: 'split', numbers: [3, 4] }, { type: 'split', numbers: [0, 4] }, { type: 'street', numbers: [2, 3, 4] },
      { type: 'corner', numbers: [3, 4, 6, 7] }, { type: 'straight', numbers: [1, 1] }, { type: 'straight', numbers: [37] },
      { type: 'column', selection: 4 }, { type: 'dozen', selection: '1' }, { type: '__proto__' },
    ]) expect(() => rouletteCoverage(bet)).toThrow();
    expect(() => resolveRouletteBets(50, [{ type: 'red', amount: 10 }], () => 1)).toThrow();
    expect(() => resolveRouletteBets(10, [{ type: 'red', amount: 10, coverage: [1] }], () => 1)).toThrow();
  });
  it('sums overlapping winners once per wager', () => {
    expect(resolveRouletteBets(30, [{ type: 'straight', numbers: [1], amount: 10 }, { type: 'red', amount: 20 }], () => 1).win).toBe(400);
  });
});
describe('interactive API persistence, replay safety and statistics', () => {
  it('debits start, rejects replays/concurrent starts, persists actions and settles exactly once', async () => {
    const api = await open({ randomInt: sequence([9, 5, 8, 6, 4]) });
    const started = await api.post('/api/blackjack/start', { stake: 100 });
    expect(started.status).toBe(200); expect(started.data.coins).toBe(9900);
    expect(started.data.dealer[1]).toBeNull();
    expect((await api.post('/api/blackjack/start', { stake: 100 })).status).toBe(400);
    const route = `/api/blackjack/${started.data.id}/action`;
    const requests = await Promise.all([api.post(route, { action: 'stand', version: 0 }), api.post(route, { action: 'stand', version: 0 })]);
    expect(requests.map(r => r.status).sort()).toEqual([200, 400]);
    const settled = await api.post(route, { action: 'dealer', version: 1 });
    expect(settled.data.phase).toBe('settled');
    expect((await api.post(route, { action: 'dealer', version: 1 })).status).toBe(400);
    expect((await api.get('/api/rounds'))).toHaveLength(1);
    expect((await api.get('/api/profile')).gamesPlayed).toBe(1);
    const stats = await api.get('/api/stats');
    expect(stats.allTime).toMatchObject({ wagered: 100, rounds: 1, biggestWager: 100 });
    expect(stats.allTime.net).toBe(stats.allTime.returned - 100);
  });
  it('recovers an unfinished hand and extra double wager across restart', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'royale-interactive-')); dirs.push(dir);
    const dbPath = path.join(dir, 'state.sqlite');
    const api = await open({ dbPath, randomInt: sequence([4, 5, 8, 6, 7]) });
    const { data } = await api.post('/api/blackjack/start', { stake: 100 });
    await close(api.instance);
    const restored = await open({ dbPath, randomInt: () => 0 });
    expect((await restored.get('/api/blackjack/session')).id).toBe(data.id);
    const doubled = await restored.post(`/api/blackjack/${data.id}/action`, { action: 'double', version: 0 });
    expect(doubled.data.totalStake).toBe(200); expect(doubled.data.coins).toBe(9800);
    expect((await restored.get('/api/stats')).pendingWager).toBe(200);
    await restored.post(`/api/blackjack/${data.id}/action`, { action: 'dealer', version: 1 });
    expect((await restored.get('/api/stats')).allTime.wagered).toBe(200);
  });
  it('aggregates roulette, slots, arcade, net outcomes and session filtering from durable rounds', async () => {
    const api = await open({ randomInt: () => 0 });
    await api.post('/api/games/roulette/play', { stake: 20, options: { bets: [{ type: 'straight', numbers: [0], amount: 10 }, { type: 'red', amount: 10 }] } });
    await api.post('/api/games/neon-fruits/play', { stake: 10 });
    await api.post('/api/games/coinflip/play', { stake: 10 });
    const stats = await api.get('/api/stats?since=2099-01-01T00%3A00%3A00.000Z');
    expect(stats.allTime).toMatchObject({ wagered: 40, returned: 428, net: 388, rounds: 3, wins: 3, rouletteSpins: 1, slotsSpins: 1, arcadeRounds: 1, biggestWin: 360, biggestWager: 20 });
    expect(stats.allTime.perGame).toHaveLength(3); expect(stats.session.rounds).toBe(0);
    expect(stats.recent[0]).toMatchObject({ game: 'Double Flip', stake: 10, returned: 38, net: 28, result: 'WIN', multiplier: 3.8 });
    expect((await api.get('/api/stats?since=invalid')).error).toBeTruthy();
  });
  it('rolls back a failed session action including deck, version and debit', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'royale-write-')); dirs.push(dir);
    let fail = false;
    const api = await open({ dbPath: path.join(dir, 'state.sqlite'), randomInt: sequence([4, 5, 8, 6]),
      writeFile: (...args) => { if (fail) throw new Error('disk full'); fs.writeFileSync(...args); } });
    const { data } = await api.post('/api/blackjack/start', { stake: 100 });
    fail = true;
    expect((await api.post(`/api/blackjack/${data.id}/action`, { action: 'double', version: 0 })).status).toBe(400);
    expect(await api.get('/api/blackjack/session')).toEqual(data);
    expect((await api.get('/api/profile')).coins).toBe(9900);
    expect((await api.get('/api/stats')).pendingWager).toBe(100);
  });
  it('reset removes pending sessions, rounds and derived stats atomically', async () => {
    const api = await open({ randomInt: sequence([4, 5, 8, 6]) });
    await api.post('/api/blackjack/start', { stake: 100 });
    await api.post('/api/demo/reset', {});
    expect(await api.get('/api/blackjack/session')).toBeNull();
    expect((await api.get('/api/stats')).allTime).toMatchObject({ rounds: 0, wagered: 0, returned: 0, net: 0 });
    expect((await api.get('/api/profile')).coins).toBe(10000);
  });
});

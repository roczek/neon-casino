import { describe, expect, it } from 'vitest';
import engine from './engine.cjs';
import server from './server.cjs';

const { resolveRound, SLOT_PROFILES, scoreBlackjack, pokerRank, compareRanks } = engine;
const { games } = server;
const run = (id, options = {}, values = [0], stake = 100) => {
  let index = 0;
  return resolveRound(id, stake, options, size => {
    const value = values[index++ % values.length];
    expect(value).toBeLessThan(size);
    return value;
  });
};
const hand = ranks => ranks.map((rank, index) => ({ rank, suit: ['♠', '♥', '♦', '♣'][index % 4] }));
function deals(cardIds) {
  const remaining = Array.from({ length: 52 }, (_, i) => i);
  return cardIds.map(id => {
    const index = remaining.indexOf(id);
    if (index < 0) throw new Error('Duplicate test card');
    remaining.splice(index, 1);
    return index;
  });
}

describe('20 server-side virtual games', () => {
  it('has unique configured games and slot profiles', () => {
    expect(games).toHaveLength(20);
    expect(new Set(games.map(game => game.id)).size).toBe(20);
    expect(Object.keys(SLOT_PROFILES)).toHaveLength(8);
    expect(new Set(Object.values(SLOT_PROFILES).map(value => JSON.stringify(value))).size).toBe(8);
  });

  it.each(games.map(game => [game.id]))('%s resolves using secure randomness and produces safe integer Coins', id => {
    for (let i = 0; i < 100; i++) {
      const result = resolveRound(id, 11);
      expect(Number.isSafeInteger(result.win)).toBe(true);
      expect(result.win).toBeGreaterThanOrEqual(0);
      expect(result.multiplier).toBeGreaterThanOrEqual(0);
      expect(result.virtualOnly).toBe(true);
      expect(result.result).toBe(result.win ? 'WIN' : 'MISS');
      expect(result.details.type).toBeTruthy();
    }
  });

  it.each(Object.entries(SLOT_PROFILES))('%s uses weighted reels and its own payouts', (id, config) => {
    expect(config.weights.reduce((a, b) => a + b)).toBe(100);
    expect(run(id).win).toBe(100 * config.payouts[0]);
    expect(run(id, {}, [99]).win).toBe(100 * config.payouts.at(-1));
    expect(run(id, {}, [0, 0, 99]).win).toBe(Math.floor(100 * config.pair));
    expect(run(id, {}, [0, config.weights[0], 99]).win).toBe(0);
  });

  it('rejects malformed stakes, unknown games, options, and bad RNG output', () => {
    for (const stake of [undefined, null, true, '10', [], {}, 0, 9, 1001, 10.1, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
      expect(() => resolveRound('coinflip', stake)).toThrow();
    }
    for (const id of ['missing', '__proto__', 'toString']) expect(() => run(id)).toThrow('Nieznana gra');
    for (const options of [null, [], 'heads', { choice: 'invalid' }, { coins: 100000 }]) {
      expect(() => run('coinflip', options)).toThrow();
    }
    for (const bad of [-1, 2, 0.5, NaN]) expect(() => resolveRound('coinflip', 10, {}, () => bad)).toThrow();
  });

  it('scores aces and settles blackjack naturals and pushes', () => {
    expect(scoreBlackjack(hand([1, 1, 9]))).toBe(21);
    expect(scoreBlackjack(hand([1, 10, 5]))).toBe(16);
    // A♠, K♠ vs 9♥, 8♥.
    expect(run('blackjack', {}, deals([0, 12, 21, 20])).multiplier).toBe(2.5);
    // Natural vs natural.
    expect(run('blackjack', {}, deals([0, 12, 13, 25])).multiplier).toBe(1);
    // 17 vs 18.
    expect(run('blackjack', {}, deals([9, 6, 22, 20])).multiplier).toBe(0);
  });

  it('makes roulette zero reachable and never pays an even/red bet on zero', () => {
    expect(run('roulette', { choice: 'number', number: 0 }).multiplier).toBe(36);
    expect(run('roulette').win).toBe(0);
    expect(run('roulette', { choice: 'even' }).win).toBe(0);
    expect(run('roulette', { choice: 'red' }, [32]).win).toBe(200);
    expect(run('roulette', { choice: 'black' }, [2]).win).toBe(200);
    expect(() => run('roulette', { choice: 'number', number: 37 })).toThrow();
  });

  it('settles baccarat naturals, tie refunds, banker commission and third-card rules', () => {
    // Player 8+K=8, banker 9+Q=9: no draw, banker returns 1.95x.
    const natural = deals([7, 12, 21, 24]);
    expect(run('baccarat', { choice: 'banker' }, natural).win).toBe(195);
    expect(run('baccarat', {}, natural).win).toBe(0);
    // Both natural 8.
    const tie = deals([7, 12, 20, 24]);
    expect(run('baccarat', {}, tie).win).toBe(100);
    expect(run('baccarat', { choice: 'tie' }, tie).win).toBe(900);
    // Player 2+3 draws 8; banker 1+2=3 must stand on player third-card 8.
    const third = run('baccarat', {}, deals([1, 2, 13, 14, 7]));
    expect(third.details.player).toHaveLength(3);
    expect(third.details.banker).toHaveLength(2);
  });

  it('settles dragon/tiger ranks and half-refunds on ties', () => {
    const tie = deals([0, 13]);
    expect(run('dragon-tiger', {}, tie).win).toBe(50);
    expect(run('dragon-tiger', { choice: 'tie' }, tie).win).toBe(1200);
    expect(run('dragon-tiger', {}, deals([12, 0])).win).toBe(200);
  });

  it('excludes triples from sic-bo small and big', () => {
    expect(run('sic-bo').win).toBe(0);
    expect(run('sic-bo', { choice: 'triple' }).win).toBe(3100);
    expect(run('sic-bo', {}, [0, 1, 2]).win).toBe(200);
    expect(run('sic-bo', { choice: 'big' }, [3, 4, 5]).win).toBe(200);
  });

  it('ranks poker categories, ace-low straights and kickers', () => {
    const flush = ranks => ranks.map(rank => ({ rank, suit: '♠' }));
    expect(pokerRank(flush([1, 10, 11, 12, 13]))).toEqual([8, 14]);
    expect(pokerRank(hand([1, 2, 3, 4, 5]))).toEqual([4, 5]);
    expect(compareRanks(pokerRank(hand([7, 7, 7, 7, 2])), pokerRank(hand([13, 13, 13, 2, 2])))).toBe(1);
    expect(compareRanks(pokerRank(hand([2, 2, 1, 10, 9])), pokerRank(hand([2, 2, 13, 12, 11])))).toBe(1);
    const result = run('poker-duel');
    const cards = [...result.details.player, ...result.details.opponent];
    expect(new Set(cards.map(card => `${card.rank}${card.suit}`)).size).toBe(10);
  });

  it('settles crash against the target and rejects invalid targets', () => {
    expect(run('crash', {}, [0]).multiplier).toBe(2);
    expect(run('crash', {}, [999999]).win).toBe(0);
    expect(run('crash', { target: 100 }, [0]).win).toBe(10000);
    expect(run('crash', {}, [484999]).details.crashPoint).toBe(2);
    for (const target of ['2', null, 1, 100.01, NaN, 2.001]) expect(() => run('crash', { target })).toThrow();
  });

  it('uses eight plinko bounces to determine a symmetric bucket payout', () => {
    expect(run('plinko').details.bucket).toBe(0);
    expect(run('plinko', {}, [1]).win).toBe(1600);
    expect(run('plinko', {}, [0, 1]).win).toBe(25);
  });

  it('draws unique mines, settles survival, and rejects invalid picks', () => {
    expect(run('mines').win).toBe(0);
    const safe = run('mines', { picks: [24] });
    expect(safe.details.mines).toEqual([0, 1, 2]);
    expect(safe.win).toBe(109);
    for (const options of [{ picks: [] }, { picks: [1, 1] }, { picks: [-1] }, { picks: [25] }, { picks: ['1'] }, { mineCount: 0 }, { mineCount: 11 }]) {
      expect(() => run('mines', options)).toThrow();
    }
  });

  it('settles hi-lo, wheel, and double-flip as distinct games', () => {
    expect(run('hilo', {}, [0, 12]).multiplier).toBe(1.04);
    expect(run('hilo', { choice: 'lower' }, [12, 0]).multiplier).toBe(1.04);
    expect(run('hilo', {}, [3]).win).toBe(0);
    expect(run('hilo', {}, [12, 0]).win).toBe(0);
    expect(run('wheel', {}, [11]).win).toBe(1000);
    expect(run('wheel', {}, [6]).win).toBe(50);
    expect(run('coinflip').win).toBe(380);
    expect(run('coinflip', {}, [0, 1]).win).toBe(0);
    expect(run('coinflip', { choice: 'tails' }, [1]).win).toBe(380);
  });

  it('floors fractional awards to whole Coins', () => {
    expect(run('baccarat', { choice: 'banker' }, deals([7, 12, 21, 24]), 11).win).toBe(21);
    expect(run('plinko', {}, [0, 1], 11).win).toBe(2);
  });
});

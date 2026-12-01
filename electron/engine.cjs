const crypto = require('node:crypto');
const plinkoTables = require('../src/plinkoTables.json');

// Coins are fictional, non-transferable points. Payouts include the original stake.
const SLOT_PROFILES = {
  'neon-fruits': { symbols: ['🍋', '🍒', '🍊', '🍇', '7'], weights: [30, 26, 22, 16, 6], payouts: [3, 4, 6, 10, 25], pair: 0.5 },
  'mystic-temple': { symbols: ['🗿', '🔮', '🐍', '💎', '☀'], weights: [34, 25, 20, 15, 6], payouts: [4, 6, 10, 20, 50], pair: 0 },
  'ocean-treasures': { symbols: ['🐚', '🐠', '🪸', '🦪', '🔱'], weights: [32, 28, 22, 13, 5], payouts: [3, 5, 8, 15, 35], pair: 0.75 },
  'cyber-cards': { symbols: ['🃏', '♠', '♥', '♦', '♣'], weights: [12, 28, 25, 20, 15], payouts: [42, 4, 6, 9, 14], pair: 0 },
  'starlight-7s': { symbols: ['✦', '★', '☄', '🌟', '7'], weights: [35, 28, 20, 13, 4], payouts: [3, 7, 12, 25, 70], pair: 0.25 },
  'lunar-luxe': { symbols: ['☾', '🌑', '🪐', '🚀', '💫'], weights: [30, 27, 23, 15, 5], payouts: [4, 6, 10, 18, 60], pair: 0 },
  'pixel-pirates': { symbols: ['⚓', '🦜', '🏴‍☠️', '🗝', '🪙'], weights: [33, 27, 21, 14, 5], payouts: [3, 5, 9, 20, 45], pair: 1 },
  'synthwave-jackpot': { symbols: ['◈', '📼', '🎹', '🌴', '💎'], weights: [38, 27, 19, 12, 4], payouts: [4, 8, 15, 30, 90], pair: 0 },
};

const PLINKO_PAYOUTS = {
  low: [3, 2, 1.2, .8, .5, .8, 1.2, 2, 3],
  medium: [16, 4, 1.5, .5, .25, .5, 1.5, 4, 16],
  high: [40, 5, 1, .2, 0, .2, 1, 5, 40],
};
function validateStake(stake) {
  if (!Number.isSafeInteger(stake) || stake < 10 || stake > 1000) {
    throw new Error('Stawka musi wynosić od 10 do 1000 Coins.');
  }
}

function scoreBlackjack(cards) {
  let score = cards.reduce((sum, card) => sum + Math.min(card.rank, 10), 0);
  let aces = cards.filter(card => card.rank === 1).length;
  while (aces-- > 0 && score + 10 <= 21) score += 10;
  return score;
}

function pokerRank(cards) {
  const ranks = cards.map(card => card.rank === 1 ? 14 : card.rank).sort((a, b) => b - a);
  const counts = new Map();
  for (const rank of ranks) counts.set(rank, (counts.get(rank) || 0) + 1);
  const groups = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const flush = cards.every(card => card.suit === cards[0].suit);
  const unique = [...new Set(ranks)];
  const straight = unique.length === 5 && (unique[0] - unique[4] === 4 ? unique[0] : unique.join(',') === '14,5,4,3,2' ? 5 : 0);
  if (flush && straight) return [8, straight];
  if (groups[0][1] === 4) return [7, ...groups.map(g => g[0])];
  if (groups[0][1] === 3 && groups[1][1] === 2) return [6, ...groups.map(g => g[0])];
  if (flush) return [5, ...ranks];
  if (straight) return [4, straight];
  if (groups[0][1] === 3) return [3, ...groups.map(g => g[0])];
  if (groups[0][1] === 2 && groups[1][1] === 2) return [2, ...groups.map(g => g[0])];
  if (groups[0][1] === 2) return [1, ...groups.map(g => g[0])];
  return [0, ...ranks];
}

function compareRanks(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return Math.sign((a[i] || 0) - (b[i] || 0));
  }
  return 0;
}

function rouletteColor(number) {
  return number === 0 ? 'green' : [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36].includes(number) ? 'red' : 'black';
}

// Injectable only by local tests, never by an HTTP client.
function resolveRound(gameId, stake, options = {}, randomInt = crypto.randomInt) {
  validateStake(stake);
  const known = Object.hasOwn(SLOT_PROFILES, gameId) || ['blackjack', 'roulette', 'baccarat', 'dragon-tiger', 'sic-bo', 'poker-duel', 'crash', 'plinko', 'mines', 'hilo', 'wheel', 'coinflip'].includes(gameId);
  if (!known) throw new Error('Nieznana gra.');
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new Error('Nieprawidłowe opcje gry.');
  const allowed = {
    roulette: ['choice', 'number'], baccarat: ['choice'], 'dragon-tiger': ['choice'],
    'sic-bo': ['choice'], crash: ['target'], mines: ['picks', 'mineCount'],
    hilo: ['choice'], coinflip: ['choice'], plinko: ['risk', 'rows'],
  };
  if (Object.keys(options).some(key => !(allowed[gameId] || []).includes(key))) throw new Error('Nieznana opcja gry.');
  function integer(value, min, max) {
    if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error('Nieprawidłowa opcja liczbowa.');
    return value;
  }
  function choice(values, fallback) {
    const value = options.choice === undefined ? fallback : options.choice;
    if (!values.includes(value)) throw new Error('Nieprawidłowy wybór.');
    return value;
  }
  function draw(size) {
    const value = randomInt(size);
    if (!Number.isInteger(value) || value < 0 || value >= size) throw new Error('Nieprawidłowy wynik generatora.');
    return value;
  }
  function deck() {
    const cards = Array.from({ length: 52 }, (_, i) => ({ rank: i % 13 + 1, suit: ['♠', '♥', '♦', '♣'][Math.floor(i / 13)] }));
    return () => cards.splice(draw(cards.length), 1)[0];
  }
  let multiplier = 0;
  let details;
  if (SLOT_PROFILES[gameId]) {
    const config = SLOT_PROFILES[gameId];
    const reels = Array.from({ length: 3 }, () => {
      let roll = draw(100);
      return config.weights.findIndex(weight => { roll -= weight; return roll < 0; });
    });
    const matches = new Set(reels).size;
    multiplier = matches === 1 ? config.payouts[reels[0]] : matches === 2 ? config.pair : 0;
    details = { type: 'slot', reels: reels.map(i => config.symbols[i]), paytable: config.payouts, pairMultiplier: config.pair };
  } else if (gameId === 'blackjack') {
    const deal = deck();
    const player = [deal(), deal()], dealer = [deal(), deal()];
    const natural = cards => cards.length === 2 && scoreBlackjack(cards) === 21;
    if (natural(player) || natural(dealer)) multiplier = natural(player) ? natural(dealer) ? 1 : 2.5 : 0;
    else {
      // One-click demo: both hands automatically stand on all 17s.
      while (scoreBlackjack(player) < 17) player.push(deal());
      while (scoreBlackjack(dealer) < 17) dealer.push(deal());
      const p = scoreBlackjack(player), d = scoreBlackjack(dealer);
      multiplier = p > 21 ? 0 : d > 21 || p > d ? 2 : p === d ? 1 : 0;
    }
    details = { type: 'blackjack', player, dealer, playerScore: scoreBlackjack(player), dealerScore: scoreBlackjack(dealer), strategy: 'stand-on-17' };
  } else if (gameId === 'roulette') {
    const selected = choice(['red', 'black', 'odd', 'even', 'number'], 'red');
    const selectedNumber = options.number === undefined ? 0 : integer(options.number, 0, 36);
    const number = draw(37), color = rouletteColor(number);
    const won = selected === 'number' ? number === selectedNumber : selected === 'red' || selected === 'black' ? color === selected : number !== 0 && number % 2 === (selected === 'odd' ? 1 : 0);
    multiplier = won ? selected === 'number' ? 36 : 2 : 0;
    details = { type: 'roulette', number, color, choice: selected, selectedNumber };
  } else if (gameId === 'baccarat') {
    const selected = choice(['player', 'banker', 'tie'], 'player');
    const deal = deck(), player = [deal(), deal()], banker = [deal(), deal()];
    const points = cards => cards.reduce((sum, card) => sum + (card.rank >= 10 ? 0 : card.rank), 0) % 10;
    if (points(player) < 8 && points(banker) < 8) {
      let third;
      if (points(player) <= 5) { third = deal(); player.push(third); }
      const b = points(banker), t = third ? points([third]) : null;
      if (t === null ? b <= 5 : b <= 2 || b === 3 && t !== 8 || b === 4 && t >= 2 && t <= 7 || b === 5 && t >= 4 && t <= 7 || b === 6 && t >= 6 && t <= 7) banker.push(deal());
    }
    const winner = points(player) === points(banker) ? 'tie' : points(player) > points(banker) ? 'player' : 'banker';
    multiplier = winner === selected ? selected === 'tie' ? 9 : selected === 'banker' ? 1.95 : 2 : winner === 'tie' && selected !== 'tie' ? 1 : 0;
    details = { type: 'baccarat', player, banker, playerScore: points(player), bankerScore: points(banker), winner, choice: selected };
  } else if (gameId === 'dragon-tiger') {
    const selected = choice(['dragon', 'tiger', 'tie'], 'dragon');
    const deal = deck(), dragon = deal(), tiger = deal();
    const winner = dragon.rank === tiger.rank ? 'tie' : dragon.rank > tiger.rank ? 'dragon' : 'tiger';
    multiplier = winner === selected ? selected === 'tie' ? 12 : 2 : winner === 'tie' && selected !== 'tie' ? 0.5 : 0;
    details = { type: 'dragon-tiger', dragon, tiger, winner, choice: selected };
  } else if (gameId === 'sic-bo') {
    const selected = choice(['small', 'big', 'triple'], 'small');
    const dice = Array.from({ length: 3 }, () => draw(6) + 1);
    const total = dice.reduce((a, b) => a + b, 0), triple = new Set(dice).size === 1;
    multiplier = selected === 'triple' ? triple ? 31 : 0 : !triple && (selected === 'small' ? total <= 10 : total >= 11) ? 2 : 0;
    details = { type: 'sic-bo', dice, total, triple, choice: selected };
  } else if (gameId === 'poker-duel') {
    const deal = deck(), player = Array.from({ length: 5 }, deal), opponent = Array.from({ length: 5 }, deal);
    const playerRank = pokerRank(player), opponentRank = pokerRank(opponent);
    const comparison = compareRanks(playerRank, opponentRank);
    multiplier = comparison > 0 ? 2 : comparison === 0 ? 1 : 0;
    details = { type: 'poker-duel', player, opponent, playerRank, opponentRank };
  } else if (gameId === 'crash') {
    const target = options.target === undefined ? 2 : options.target;
    if (typeof target !== 'number' || !Number.isFinite(target) || target < 1.1 || target > 100 || Math.round(target * 100) / 100 !== target) throw new Error('Cel musi wynosić od 1.10 do 100.');
    const crashPoint = Math.min(100, Math.floor(97 * 1000000 / (draw(1000000) + 1)) / 100);
    multiplier = crashPoint >= target ? target : 0;
    details = { type: 'crash', crashPoint, target };
  } else if (gameId === 'plinko') {
    const risk = options.risk === undefined ? 'medium' : options.risk;
    if (typeof risk !== 'string' || !Object.hasOwn(PLINKO_PAYOUTS, risk)) throw new Error('Nieprawidłowe ryzyko Plinko.');
    const rows = options.rows === undefined ? 8 : options.rows;
    if (![8,12,16].includes(rows)) throw new Error('Nieprawidłowa liczba rzędów Plinko.');
    const path = Array.from({ length: rows }, () => draw(2));
    const bucket = path.reduce((a, b) => a + b, 0);
    const payouts = rows === 8 ? PLINKO_PAYOUTS[risk] : plinkoTables[rows][risk];
    multiplier = payouts[bucket];
    details = { type: 'plinko', path, bucket, payouts, risk, rows };
  } else if (gameId === 'mines') {
    const mineCount = integer(options.mineCount === undefined ? 3 : options.mineCount, 1, 10);
    const picks = options.picks === undefined ? [0, 6, 12] : options.picks;
    if (!Array.isArray(picks) || picks.length < 1 || picks.length > 10 || new Set(picks).size !== picks.length) throw new Error('Wybierz od 1 do 10 różnych pól.');
    picks.forEach(pick => integer(pick, 0, 24));
    const cells = Array.from({ length: 25 }, (_, i) => i);
    const mines = Array.from({ length: mineCount }, () => cells.splice(draw(cells.length), 1)[0]);
    let survival = 1;
    for (let i = 0; i < picks.length; i++) survival *= (25 - mineCount - i) / (25 - i);
    const safe = !picks.some(pick => mines.includes(pick));
    multiplier = safe ? Math.floor(0.96 / survival * 100) / 100 : 0;
    details = { type: 'mines', mines, picks, mineCount, safe };
  } else if (gameId === 'hilo') {
    const selected = choice(['higher', 'lower'], 'higher');
    const first = draw(13) + 1, next = draw(13) + 1;
    const winningRanks = selected === 'higher' ? 13 - first : first - 1;
    multiplier = (selected === 'higher' ? next > first : next < first) ? Math.floor(0.96 * 13 / winningRanks * 100) / 100 : 0;
    details = { type: 'hilo', first, next, choice: selected, tiesLose: true };
  } else if (gameId === 'wheel') {
    const segments = [0, 1, 0, 2, 0, 1, 0.5, 3, 0, 1, 0, 10];
    const segment = draw(segments.length);
    multiplier = segments[segment];
    details = { type: 'wheel', segment, segments };
  } else if (gameId === 'coinflip') {
    const selected = choice(['heads', 'tails'], 'heads');
    const flips = Array.from({ length: 2 }, () => draw(2) ? 'tails' : 'heads');
    multiplier = flips.every(flip => flip === selected) ? 3.8 : 0;
    details = { type: 'coinflip', flips, choice: selected };
  } else throw new Error('Nieznana gra.');

  const win = Math.floor(stake * multiplier + 1e-8);
  if (!Number.isSafeInteger(win) || win < 0) throw new Error('Nieprawidłowa wygrana.');
  return { win, multiplier, result: win ? 'WIN' : 'MISS', details, virtualOnly: true };
}

module.exports = { resolveRound, validateStake, scoreBlackjack, pokerRank, compareRanks, rouletteColor, SLOT_PROFILES, PLINKO_PAYOUTS };

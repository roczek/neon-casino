const { scoreBlackjack, rouletteColor, validateStake } = require('./engine.cjs');

function draw(deck, randomInt) {
  const index = randomInt(deck.length);
  if (!Number.isInteger(index) || index < 0 || index >= deck.length) throw new Error('Nieprawidłowy wynik generatora.');
  return deck.splice(index, 1)[0];
}
const natural = cards => cards.length === 2 && scoreBlackjack(cards) === 21;
const pair = cards => cards.length === 2 && Math.min(cards[0].rank, 10) === Math.min(cards[1].rank, 10);

function startBlackjack(stake, randomInt) {
  validateStake(stake);
  const deck = Array.from({ length: 52 }, (_, i) => ({ rank: i % 13 + 1, suit: ['♠', '♥', '♦', '♣'][Math.floor(i / 13)] }));
  const take = () => draw(deck, randomInt);
  const player = [take(), take()], dealer = [take(), take()];
  const state = { version: 0, phase: 'player', deck, dealer, activeHand: 0, totalStake: stake, hands: [{ cards: player, stake, status: 'playing', split: false }] };
  if (natural(player) || natural(dealer)) settleBlackjack(state);
  return state;
}
function settleBlackjack(state) {
  const dealerScore = scoreBlackjack(state.dealer);
  for (const hand of state.hands) {
    const score = scoreBlackjack(hand.cards);
    const blackjack = !hand.split && natural(hand.cards);
    hand.status = score > 21 ? 'bust' : natural(state.dealer) ? blackjack ? 'push' : 'lose' : blackjack ? 'blackjack' : dealerScore > 21 || score > dealerScore ? 'win' : score === dealerScore ? 'push' : 'lose';
    hand.win = Math.floor(hand.stake * ({ bust: 0, lose: 0, push: 1, blackjack: 2.5, win: 2 }[hand.status]));
  }
  state.phase = 'settled';
  state.win = state.hands.reduce((sum, hand) => sum + hand.win, 0);
}
function blackjackActions(state, coins) {
  if (state.phase === 'dealer') return ['dealer'];
  if (state.phase !== 'player') return [];
  const hand = state.hands[state.activeHand];
  return ['hit', 'stand', ...(hand.cards.length === 2 && coins >= hand.stake ? ['double'] : []),
    ...(state.hands.length === 1 && pair(hand.cards) && coins >= hand.stake ? ['split'] : [])];
}
function actBlackjack(previous, action, coins, randomInt) {
  if (!blackjackActions(previous, coins).includes(action)) throw new Error('Akcja niedostępna.');
  const state = structuredClone(previous);
  state.version++;
  const take = () => draw(state.deck, randomInt);
  const hand = state.hands[state.activeHand];
  if (action === 'dealer') {
    if (state.hands.some(h => scoreBlackjack(h.cards) <= 21)) while (scoreBlackjack(state.dealer) < 17) state.dealer.push(take());
    settleBlackjack(state);
    return state;
  }
  if (action === 'split') {
    const [a, b] = hand.cards;
    state.totalStake += hand.stake;
    state.hands = [a, b].map(card => ({ cards: [card, take()], stake: hand.stake, split: true, status: 'playing' }));
    if (a.rank === 1) state.hands.forEach(h => { h.status = 'stand'; });
    else state.hands.forEach(h => { if (scoreBlackjack(h.cards) === 21) h.status = 'stand'; });
  } else if (action === 'stand') hand.status = 'stand';
  else {
    if (action === 'double') { state.totalStake += hand.stake; hand.stake *= 2; }
    hand.cards.push(take());
    const score = scoreBlackjack(hand.cards);
    if (score > 21) hand.status = 'bust';
    else if (score === 21 || action === 'double') hand.status = 'stand';
  }
  const next = state.hands.findIndex(h => h.status === 'playing');
  if (next === -1) state.phase = 'dealer';
  else state.activeHand = next;
  return state;
}
function publicBlackjack(state, coins) {
  const { deck, ...safe } = state;
  return { ...safe, dealer: state.phase === 'player' ? [state.dealer[0], null] : state.dealer,
    dealerScore: state.phase === 'player' ? null : scoreBlackjack(state.dealer),
    hands: state.hands.map(h => ({ ...h, score: scoreBlackjack(h.cards) })),
    actions: blackjackActions(state, coins), coins, virtualOnly: true };
}

// Explicit geometry validation: clients cannot invent a cheap "cover all" inside bet.
function rouletteCoverage(bet) {
  const { type, selection } = bet;
  if (['straight', 'split', 'street', 'corner'].includes(type)) {
    if (!Array.isArray(bet.numbers) || bet.numbers.some(n => !Number.isInteger(n) || n < 0 || n > 36)) throw new Error('Nieprawidłowe numery.');
    const ns = [...bet.numbers].sort((a, b) => a - b);
    if (new Set(ns).size !== ns.length) throw new Error('Powtórzone numery.');
    const [a, b, c, d] = ns;
    const valid = type === 'straight' ? ns.length === 1 :
      type === 'split' ? ns.length === 2 && (a === 0 ? b >= 1 && b <= 3 : b - a === 3 || b - a === 1 && Math.floor((a - 1) / 3) === Math.floor((b - 1) / 3)) :
      type === 'street' ? ns.length === 3 && a >= 1 && a % 3 === 1 && b === a + 1 && c === a + 2 :
      ns.length === 4 && a >= 1 && a % 3 !== 0 && b === a + 1 && c === a + 3 && d === a + 4;
    if (!valid) throw new Error('Nieprawidłowy układ zakładu.');
    return ns;
  }
  if (['dozen', 'column'].includes(type) && (!Number.isInteger(selection) || selection < 1 || selection > 3)) throw new Error('Nieprawidłowa sekcja.');
  if (!['red', 'black', 'odd', 'even', 'low', 'high', 'dozen', 'column'].includes(type)) throw new Error('Nieznany typ zakładu.');
  return Array.from({ length: 36 }, (_, i) => i + 1).filter(n =>
    type === 'red' || type === 'black' ? rouletteColor(n) === type :
    type === 'odd' ? n % 2 === 1 : type === 'even' ? n % 2 === 0 :
    type === 'low' ? n <= 18 : type === 'high' ? n >= 19 :
    type === 'dozen' ? Math.ceil(n / 12) === selection : (n - 1) % 3 + 1 === selection);
}
function resolveRouletteBets(stake, bets, randomInt) {
  validateStake(stake);
  if (!Array.isArray(bets) || !bets.length || bets.length > 100) throw new Error('Wybierz 1–100 zakładów.');
  const validated = bets.map(bet => {
    if (!bet || typeof bet !== 'object' || Array.isArray(bet) || Object.keys(bet).some(k => !['type', 'numbers', 'selection', 'amount'].includes(k)) ||
      !Number.isSafeInteger(bet.amount) || bet.amount < 1 || bet.amount > 1000) throw new Error('Nieprawidłowy żeton.');
    return { ...bet, coverage: rouletteCoverage(bet) };
  });
  if (validated.reduce((sum, b) => sum + b.amount, 0) !== stake) throw new Error('Suma żetonów musi być równa stawce.');
  const number = randomInt(37);
  if (!Number.isInteger(number) || number < 0 || number > 36) throw new Error('Nieprawidłowy wynik generatora.');
  const settled = validated.map(b => ({ ...b, win: b.coverage.includes(number) ? b.amount * (36 / b.coverage.length) : 0 }));
  const win = settled.reduce((sum, b) => sum + b.win, 0);
  return { win, multiplier: win / stake, result: win ? 'WIN' : 'MISS', virtualOnly: true,
    details: { type: 'roulette', number, color: rouletteColor(number), bets: settled } };
}
function rouletteBetMap(map) {
  if (!map || typeof map !== 'object' || Array.isArray(map) || Object.keys(map).length > 100) throw new Error('Nieprawidłowa mapa zakładów.');
  return Object.entries(map).map(([key, amount]) => {
    const [type, value, extra] = key.split(':');
    if (extra !== undefined) throw new Error('Nieprawidłowy klucz zakładu.');
    let bet;
    if (['straight', 'split', 'street', 'corner'].includes(type)) {
      if (!value || !/^(0|[1-9]\d*)(,(0|[1-9]\d*))*$/.test(value)) throw new Error('Nieprawidłowe numery.');
      bet = { type, numbers: value.split(',').map(Number), amount };
      if (bet.numbers.join(',') !== [...bet.numbers].sort((a,b) => a-b).join(',')) throw new Error('Numery muszą być uporządkowane.');
    } else if (['column', 'dozen'].includes(type)) {
      if (!/^[1-3]$/.test(value || '')) throw new Error('Nieprawidłowa sekcja.');
      bet = { type, selection: Number(value), amount };
    } else {
      if (value !== undefined) throw new Error('Nieprawidłowy klucz zakładu.');
      bet = { type, amount };
    }
    rouletteCoverage(bet);
    return bet;
  });
}
module.exports = { startBlackjack, actBlackjack, publicBlackjack, rouletteCoverage, resolveRouletteBets, rouletteBetMap };

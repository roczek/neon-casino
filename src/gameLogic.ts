export function blackjackScore(cards: number[]): number {
  let score = cards.reduce((sum, card) => sum + (card === 11 ? 11 : card > 10 ? 10 : card), 0)
  let aces = cards.filter(card => card === 11).length
  while (score > 21 && aces > 0) { score -= 10; aces -= 1 }
  return score
}

export function rouletteColor(number: number): 'green' | 'red' | 'black' {
  if (number === 0) return 'green'
  return [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36].includes(number) ? 'red' : 'black'
}

export function slotPayout(symbols: string[], stake: number): number {
  if (symbols.length < 3 || new Set(symbols).size !== 1) return 0
  return symbols[0] === 'diamond' ? stake * 10 : stake * 3
}

export function canPlay(coins: number, stake: number): boolean {
  return Number.isInteger(stake) && stake >= 10 && stake <= 1000 && coins >= stake
}

import { describe, expect, it } from 'vitest'
import { blackjackScore, canPlay, rouletteColor, slotPayout } from './gameLogic'

describe('CASINO game rules', () => {
  it('calculates blackjack aces without busting', () => expect(blackjackScore([11, 10, 5])).toBe(16))
  it('maps european roulette colors', () => { expect(rouletteColor(0)).toBe('green'); expect(rouletteColor(32)).toBe('red'); expect(rouletteColor(2)).toBe('black') })
  it('pays matching slot symbols', () => { expect(slotPayout(['diamond', 'diamond', 'diamond'], 20)).toBe(200); expect(slotPayout(['lemon', 'cherry', 'lemon'], 20)).toBe(0) })
  it('blocks invalid or unaffordable stakes', () => { expect(canPlay(50, 60)).toBe(false); expect(canPlay(50, 10)).toBe(true); expect(canPlay(50, 5)).toBe(false) })
})

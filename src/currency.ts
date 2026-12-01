export const currencies = ['Coins', 'USD', 'EUR', 'BTC', 'ETH'] as const
export type Currency = typeof currencies[number]
export type Rates = Record<Exclude<Currency, 'Coins'>, number>
// Fictional display references per virtual Coin, NOT market rates or redemption values.
export const referenceRates: Rates = Object.freeze({ USD: .01, EUR: .009, BTC: .0000001, ETH: .000003 })
export function validRate(value: number) { return Number.isFinite(value) && value > 0 && value <= 1e6 }
export function estimate(coins: number, currency: Currency, rates: Rates) {
  return currency === 'Coins' ? coins : coins * rates[currency]
}
export function formatEstimate(coins: number, currency: Currency, rates: Rates) {
  const value = estimate(coins, currency, rates)
   const digits=currency==='Coins'?0:currency==='BTC'||currency==='ETH'?8:2
   return `${value.toLocaleString('pl-PL', { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${currency}`
}

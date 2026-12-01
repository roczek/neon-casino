import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { currencies, formatEstimate, referenceRates, type Currency, type Rates } from './currency'
type Display = { currency: Currency; rates: Rates; setCurrency: (c: Currency) => void }
const Context = createContext<Display>({ currency: 'Coins', rates: referenceRates, setCurrency: () => {} })
export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('royale-display-v1') || 'null')
      return { currency: currencies.includes(saved?.currency) ? saved.currency as Currency : 'Coins' as Currency,
        rates: referenceRates }
    } catch { return { currency: 'Coins' as Currency, rates: referenceRates } }
  })
  useEffect(() => { try { localStorage.setItem('royale-display-v1', JSON.stringify({currency:settings.currency})) } catch { /* Storage may be disabled. */ } }, [settings.currency])
  return <Context.Provider value={{ ...settings, setCurrency: currency => setSettings(s => ({ ...s, currency })) }}>{children}</Context.Provider>
}
export function CurrencySwitcher() {
  const { currency, setCurrency } = useContext(Context)
  return <label className="currency-switch"><span>Widok demo</span><select aria-label="Waluta wyświetlania — tylko szacunek demo" value={currency} onChange={e => setCurrency(e.target.value as Currency)}>{currencies.map(c => <option key={c}>{c}</option>)}</select></label>
}
export function useMoney() {
  const {currency,rates}=useContext(Context)
  const rate=currency==='Coins'?1:rates[currency]
  return {currency,rate,format:(coins:number)=>formatEstimate(coins,currency,rates),
    input:(coins:number)=>Number((coins*rate).toPrecision(12)),
    fromInput:(value:number)=>Math.round(value/rate)}
}
export function Money({coins}:{coins:number}) {
  const {format}=useMoney()
  return <>{format(coins)}</>
}
export function CoinEstimate({ coins }: { coins: number }) {
  const { currency, rates } = useContext(Context)
  return currency === 'Coins' ? null : <small className="coin-estimate" title={`${formatEstimate(coins,currency,rates)} · fikcyjny kurs, bez wartości wymiany.`}>≈ szacunek demo</small>
}
export function CurrencySettings() {
  return <section className="currency-settings"><header><div><span className="eyebrow">DISPLAY LAB / NO CASH VALUE</span><h3>Waluta wyświetlania</h3></div><CurrencySwitcher /></header><p>Stałe kursy referencyjne demo — tylko do wyświetlania, nie kursy rynkowe. Wybór waluty nie zmienia wirtualnych rozliczeń. Bez wymiany, przelewów, wpłat i wypłat.</p></section>
}

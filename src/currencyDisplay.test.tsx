import {afterEach,describe,expect,it,vi} from 'vitest'
import {renderToStaticMarkup} from 'react-dom/server'
import {CurrencyProvider,CurrencySettings,Money,useMoney} from './CurrencyDisplay'
import StakeControls from './StakeControls'
import {currencies,formatEstimate,referenceRates} from './currency'
import {boardPath,plinkoTables} from './plinko'
import fs from 'node:fs'
import PlinkoRoom from './PlinkoRoom'
afterEach(()=>vi.unstubAllGlobals())
describe('read-only currency display',()=>{
  it.each(currencies)('uses only %s in primary amounts and controls, ignoring saved custom rates',currency=>{
    vi.stubGlobal('localStorage',{getItem:()=>JSON.stringify({currency,rates:{USD:999,EUR:999,BTC:999,ETH:999}})})
    const html=renderToStaticMarkup(<CurrencyProvider><Money coins={100}/><StakeControls value={100} onChange={()=>{}}/><CurrencySettings/></CurrencyProvider>)
    expect(html).toContain(formatEstimate(100,currency,referenceRates))
    const settings=html.slice(html.indexOf('<section'))
    expect(settings).not.toMatch(/<input|<button|slider|Zapisz kursy|Przywróć fikcyjne/)
    expect(settings.match(/<select/g)).toHaveLength(1)
    expect(settings).toContain('Stałe kursy referencyjne demo')
    if(currency!=='Coins'){
      // Coins remains an available selector option, not an amount label.
      expect(html.replace(/<option[^>]*>Coins<\/option>/g,'')).not.toContain('Coins')
    }
  })
  it('uses two decimal places for fiat, eight for crypto and immutable reference rates',()=>{
    expect(formatEstimate(123,'USD',referenceRates)).toBe('1,23 USD')
    expect(formatEstimate(1,'BTC',referenceRates)).toBe('0,00000010 BTC')
    expect(Object.isFrozen(referenceRates)).toBe(true)
  })
  it('round-trips selected-currency inputs to integer internal units',()=>{
    vi.stubGlobal('localStorage',{getItem:()=>JSON.stringify({currency:'ETH'})})
    function Check(){const m=useMoney();expect(m.fromInput(m.input(123))).toBe(123);return null}
    renderToStaticMarkup(<CurrencyProvider><Check/></CurrencyProvider>)
  })
})
describe('expanded path geometry',()=>{
  it('renders thirteen readable indexed payouts and keeps pause controls interactive while busy',()=>{
    const html=renderToStaticMarkup(<PlinkoRoom coins={10000} onRefresh={()=>{}} onBusy={()=>{}}/>)
    expect(html).toContain('Start Auto')
    expect(html.match(/<small>#[^<]+<\/small>/g)).toHaveLength(13)
    const css=fs.readFileSync(new URL('./rooms.css',import.meta.url),'utf8')
    expect(css).toContain('.modal-plinko .game-stage[aria-busy=true]')
    expect(css).toContain('pointer-events:auto')
    expect(css).toContain('minmax(49px,1fr)')
    const source=fs.readFileSync(new URL('./PlinkoRoom.tsx',import.meta.url),'utf8')
    expect(source).toContain('queue.slice(0,3)')
    expect(source).toContain('.animate(')
    expect(source).not.toMatch(/setInterval|setTimeout|setProgress|requestAnimationFrame/)
  })
  it('lands each binary path at the center of its authoritative bucket',()=>{
    for(const rows of [12,16])for(let bucket=0;bucket<=rows;bucket++){
      const path=Array.from({length:rows},(_,i)=>i<bucket?1:0)
      expect(boardPath(path,rows).at(-1)!.x).toBeCloseTo((bucket+.5)*1300/(rows+1),8)
      expect(plinkoTables[String(rows) as '12'|'16'].medium).toHaveLength(rows+1)
    }
  })
})

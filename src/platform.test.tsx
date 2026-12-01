import { describe,expect,it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { currencies,estimate,formatEstimate,referenceRates,validRate } from './currency'
import { tableTargets,editBetMap } from './rouletteLayout'
import { validStake } from './StakeControls'
import { plinkoPath,plinkoPayouts } from './plinko'
import RoomArtwork from './RoomArtwork'
import PlinkoBoard from './PlinkoBoard'
import { createRequire } from 'node:module'
import fs from 'node:fs'
const require = createRequire(import.meta.url)
const engine = require('../electron/engine.cjs')
const interactive = require('../electron/interactive.cjs')
describe('virtual display and staking',()=>{
  it('converts only the display using configurable fictional references',()=>{
    expect(currencies).toEqual(['Coins','USD','EUR','BTC','ETH'])
    expect(estimate(100,'Coins',referenceRates)).toBe(100)
    expect(estimate(100,'USD',referenceRates)).toBe(1)
    expect(estimate(100,'EUR',{...referenceRates,EUR:.5})).toBe(50)
    expect(formatEstimate(100,'BTC',referenceRates)).toContain('BTC')
    expect(estimate(-100,'USD',referenceRates)).toBe(-1)
  })
  it('rejects invalid rates rather than changing the underlying Coins',()=>{
    for(const value of [NaN,Infinity,0,-1,1e7])expect(validRate(value)).toBe(false)
    expect(validRate(.00000001)).toBe(true)
  })
  it('supports large presets, clearing, and balance-aware validation',()=>{
    for(const value of [250,500,1000])expect(validStake(value,10000)).toBe(true)
    for(const value of [0,9,1001,10.5,NaN])expect(validStake(value)).toBe(false)
    expect(validStake(1000,999)).toBe(false)
  })
})
describe('exact roulette boundary geometry and chip maps',()=>{
  it('puts 1/2 split at their shared line, not on both numbers',()=>{
    const split=tableTargets.find(t=>t.key==='split:1,2')!
    const a=tableTargets.find(t=>t.key==='straight:1')!,b=tableTargets.find(t=>t.key==='straight:2')!
    expect(split.desktop[0]).toBe(a.desktop[0]);expect(split.desktop[1]).toBeCloseTo((a.desktop[1]+b.desktop[1])/2)
    expect(split.mobile[1]).toBe(a.mobile[1]);expect(split.mobile[0]).toBeCloseTo((a.mobile[0]+b.mobile[0])/2)
  })
  it('generates only server-valid split, street and corner targets',()=>{
    expect(new Set(tableTargets.map(t=>t.key)).size).toBe(tableTargets.length)
    for(const target of tableTargets)expect(interactive.rouletteCoverage(target)).toEqual(target.numbers)
    expect(tableTargets.some(t=>t.key==='split:3,4')).toBe(false)
    expect(tableTargets.some(t=>t.key==='corner:1,2,4,5')).toBe(true)
  })
  it('stacks, individually edits, removes and limits map amounts',()=>{
    let map:Record<string,number>=editBetMap({},'split:1,2',250)
    map=editBetMap(map,'split:1,2',500);map=editBetMap(map,'red',250)
    expect(Object.values(map).reduce((a,b)=>a+b)).toBe(750)
    expect(editBetMap(map,'red',1000)).toBe(map)
    expect(editBetMap(map,'red',NaN)).toBe(map)
    expect(editBetMap(map,'split:1,2',0)).toEqual({red:250})
  })
})
describe('Prism board consistency and original artwork',()=>{
  it('bundles the room display, numeric and UI fonts for deterministic offline typography',()=>{
    const css=fs.readFileSync(new URL('./assets/fonts/fonts.css',import.meta.url),'utf8')
    expect(css.match(/@font-face/g)).toHaveLength(7)
    for(const file of ['barlow-condensed-700.ttf','dm-mono-500.ttf','dm-sans-variable.ttf']){
      expect(fs.statSync(new URL(`./assets/fonts/${file}`,import.meta.url)).size).toBeGreaterThan(10000)
    }
    expect(fs.readFileSync(new URL('../public/FONT-LICENSES.txt',import.meta.url),'utf8')).toContain('SIL OPEN FONT LICENSE')
  })
  it('uses CASINO as the exact document, package-display and Electron product name',()=>{
    expect(fs.readFileSync(new URL('../index.html',import.meta.url),'utf8')).toContain('<title>CASINO</title>')
    expect(require('../package.json').productName).toBe('CASINO')
    const desktop=fs.readFileSync(new URL('../electron/main.cjs',import.meta.url),'utf8')
    expect(desktop).toContain("title: 'CASINO'")
    expect(desktop).toContain("app.setName('CASINO')")
  })
  it('lands every possible path on the authoritative bucket center',()=>{
    for(let mask=0;mask<256;mask++){
      const path=Array.from({length:8},(_,i)=>(mask>>i)&1),points=plinkoPath(path),bucket=path.reduce((a,b)=>a+b,0)
      expect(points.at(-1)).toEqual({x:96+56*bucket,y:402})
    }
  })
  it('uses the exact server payout tables at every risk level',()=>{
    expect(plinkoPayouts).toEqual(engine.PLINKO_PAYOUTS)
    for(const risk of ['low','medium','high'] as const){
      const result=engine.resolveRound('plinko',100,{risk},()=>0)
      expect(result.multiplier).toBe(plinkoPayouts[risk][0])
      expect(result.details.risk).toBe(risk)
    }
    expect(()=>engine.resolveRound('plinko',100,{risk:'fake'})).toThrow()
  })
  it('renders explicit readable bucket typography and all nine multipliers',()=>{
    const html=renderToStaticMarkup(<PlinkoBoard risk="medium" onRisk={()=>{}} disabled={false} details={{}} progress={0} hasResult={false}/>)
    expect(html.match(/class="prism-bucket"/g)).toHaveLength(9)
    expect(html).toContain('Barlow Condensed')
    expect(html).toContain('font-size="27"')
    expect(html).toContain('0.25×')
  })
  it('renders unique original vector rooms instead of emoji tiles',()=>{
    const ids=['neon-fruits','mystic-temple','ocean-treasures','cyber-cards','starlight-7s','lunar-luxe','pixel-pirates','synthwave-jackpot','blackjack','roulette','baccarat','dragon-tiger','sic-bo','poker-duel','crash','plinko','mines','hilo','wheel','coinflip']
    const art=ids.map(id=>renderToStaticMarkup(<RoomArtwork id={id}/>))
    expect(new Set(art).size).toBeGreaterThanOrEqual(18)
    expect(art.every(s=>s.includes('<svg'))).toBe(true)
    expect(art.some(s=>s.includes('🍋'))).toBe(false)
  })
})

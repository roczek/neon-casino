import { useRef, useState, type CSSProperties } from 'react'
import { LoaderCircle } from 'lucide-react'
import { motionDelay, request } from './tableApi'
import { validStake } from './StakeControls'
import { useMoney } from './CurrencyDisplay'
import { betKey, editBetMap, tableTargets, type Bet } from './rouletteLayout'
type Props = { onRefresh: () => void; onBusy: (busy: boolean) => void; coins?: number }
type Outcome = { win: number; stake: number; multiplier: number; roundId: string; details: { number: number; color: string; bets: Bet[] } }
const red = [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]
const order = [0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26]
const outside = [
  ...[1,2,3].map(n => ({ key:`dozen:${n}`, label:`${n}. tuzin · 3×` })),
  ...[1,2,3].map(n => ({ key:`column:${n}`, label:`Kolumna ${n} · 3×` })),
  ...[['low','1–18'],['even','Parzyste'],['red','Czerwone'],['black','Czarne'],['odd','Nieparzyste'],['high','19–36']].map(([key,label]) => ({key,label:`${label} · 2×` })),
]
const labels: Record<string,string> = Object.fromEntries([...tableTargets.map(t=>[t.key,t.label]),...outside.map(t=>[t.key,t.label]),['straight:0','Zero'],...[1,2,3].map(n=>[`split:0,${n}`,`Split 0 / ${n}`])])
export default function RouletteRoom({ onRefresh, onBusy, coins }: Props) {
  const money=useMoney()
  const [betMap, setBetMap] = useState<Record<string,number>>({})
  const [chip, setChip] = useState(100)
  const [filter, setFilter] = useState('all')
  const [removing, setRemoving] = useState(false)
  const [hover, setHover] = useState<number[]>([])
  const [result, setResult] = useState<Outcome | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [rotation, setRotation] = useState(0)
  const [ball, setBall] = useState(0)
  const lock = useRef(false)
  const total = Object.values(betMap).reduce((sum,n)=>sum+n,0)
  const limit = Math.max(0,Math.min(1000,coins ?? 1000))
  const change = (key: string, amount: number) => {
    if (busy) return
    const next = editBetMap(betMap,key,amount,limit)
    if (next === betMap) { setError(`Suma nie może przekroczyć ${money.format(limit)}.`); return }
    setBetMap(next); setResult(null); setError('')
  }
  const place = (key: string) => {
    if (!validStake(chip)) { setError(`Wybierz żeton ${money.format(10)} – ${money.format(1000)}.`); return }
    change(key, Math.max(0,(betMap[key] || 0) + (removing ? -chip : chip)))
  }
  const settled = result ? Object.fromEntries(result.details.bets.map(b=>[betKey(b),b.win || 0])) : {}
  const status = (key: string) => result && Object.hasOwn(settled,key) ? settled[key] > 0 ? 'bet-won' : 'bet-lost' : ''
  const token = (key: string) => betMap[key] ? <b className={`placed-chip ${status(key)}`} key={betMap[key]} title={money.format(betMap[key])}>{money.format(betMap[key])}</b> : null
  const button = (key: string, label: string, extra = '') => <button key={key} className={`bet-cell ${extra} ${status(key)}`} disabled={busy} onClick={()=>place(key)} onKeyDown={e=>{if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();change(key,0)}}} aria-label={`${labels[key] || label}${betMap[key] ? `, ${money.format(betMap[key])}, Delete usuwa` : ''}`}><span>{label}</span>{token(key)}</button>
  const spin = async () => {
    if (lock.current || !validStake(total,coins)) return
    lock.current=true; setBusy(true); onBusy(true); setError(''); setResult(null)
    try {
      const next = await request<Outcome>('/api/games/roulette/play',{stake:total,options:{betMap}})
      const wheelEnd=rotation+1080, angle=order.indexOf(next.details.number)*360/37
      setRotation(wheelEnd); setBall(previous=>previous-1440-((previous-wheelEnd-angle)%360+360)%360)
      await motionDelay(1900)
      setResult(next); onRefresh()
    } catch(e) { setError(e instanceof Error ? e.message : 'Błąd stołu.') }
    finally { lock.current=false;setBusy(false);onBusy(false) }
  }
  return <div className="interactive-room roulette-room roulette-v2">
    <div className="roulette-theatre"><div className="numbered-wheel" style={{'--wheel-rotation':`${rotation}deg`,'--ball-rotation':`${ball}deg`} as CSSProperties}><div className="wheel-disc" style={{background:`conic-gradient(from ${-180/37}deg,${order.map((n,i)=>`${n===0?'#16a181':red.includes(n)?'#cc426a':'#14213b'} ${i*360/37}deg ${(i+1)*360/37}deg`).join(',')})`}}>{order.map((n,i)=><span key={n} className="wheel-pocket" style={{'--pocket-angle':`${i*360/37}deg`} as CSSProperties}>{n}</span>)}</div><div className="ball-orbit"><i /></div><div className="wheel-hub">C<small>CASINO / 37</small></div></div><div className="roulette-score" role="status" aria-live="polite"><small>{busy?'SPIN IN PROGRESS':'OSTATNI WYNIK'}</small><strong className={result?.details.color}>{result?.details.number ?? '—'}</strong><span>{result?`Zwrot ${money.format(result.win)} · ${result.multiplier.toFixed(2)}×`:'Wiele zakładów. Jeden wynik.'}</span></div></div>
    <div className="bet-tools"><div className="bet-filter" aria-label="Widoczne miejsca zakładów">{[['all','Cały stół'],['straight','Numery'],['split','Split'],['street','Street'],['corner','Corner']].map(([key,label])=><button key={key} aria-pressed={filter===key} disabled={busy} className={filter===key?'active':''} onClick={()=>setFilter(key)}>{label}</button>)}</div><button className={`secondary-button ${removing?'selected':''}`} disabled={busy} aria-pressed={removing} onClick={()=>setRemoving(!removing)}>{removing?'Tryb: zdejmij żeton':'Tryb: dodaj żeton'}</button></div>
    <p className="room-help">Split: punkt pomiędzy numerami. Corner: skrzyżowanie czterech pól. Street: krawędź trójki. Tryb zdejmowania odejmuje wybrany żeton; Delete / Backspace na polu usuwa cały zakład. Filtry ułatwiają wybór klawiaturą.</p>
    <div className="roulette-cloth">
      <div className="zero-strip">{button('straight:0','0','zero-bet')}{[1,2,3].map(n=>button(`split:0,${n}`,`0 / ${n} · 18×`,'zero-split'))}</div>
      <div className="boundary-table" aria-label="Stół ruletki z zakładami na granicach">
        {tableTargets.map(t=>{
          const straight=t.type==='straight', shown=straight || filter==='all' || filter===t.type || !!betMap[t.key]
          if (!shown) return null
          return <button key={t.key} disabled={busy} tabIndex={filter==='all'||filter===t.type?0:-1} className={`table-target target-${t.type} ${straight ? red.includes(t.numbers[0])?'red-target':'black-target' : 'boundary-target'} ${hover.some(n=>t.numbers.includes(n))?'hover-target':''} ${result?.details.number!==undefined && straight && t.numbers[0]===result.details.number?'winning-number':''} ${status(t.key)}`}
            style={{'--dx':`${t.desktop[0]}%`,'--dy':`${t.desktop[1]}%`,'--mx':`${t.mobile[0]}%`,'--my':`${t.mobile[1]}%`} as CSSProperties}
            title={`${t.label} · ${straight?36:t.type==='split'?18:t.type==='street'?12:9}×`}
            aria-label={`${t.label}${betMap[t.key]?`, ${money.format(betMap[t.key])}, Delete usuwa`:''}`}
            onKeyDown={e=>{if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();change(t.key,0)}}}
            onMouseEnter={()=>setHover(t.numbers)} onMouseLeave={()=>setHover([])} onFocus={()=>setHover(t.numbers)} onBlur={()=>setHover([])} onClick={()=>place(t.key)}>
            {straight ? t.numbers[0] : <span className="boundary-dot" aria-hidden="true" />}{token(t.key)}
          </button>
        })}
      </div>
      <div className="roulette-outside">{outside.map(t=>button(t.key,t.label,t.key==='red'?'red-cell':''))}</div>
    </div>
    {error&&<div className="round-error" role="alert">{error}</div>}
    <div className="roulette-checkout"><label>Wybrany żeton<select value={chip} disabled={busy} onChange={e=>setChip(Number(e.target.value))}>{[10,25,50,100,250,500,1000].map(n=><option key={n} value={n}>{money.format(n)}</option>)}</select></label><strong aria-label="Łączna stawka">{money.format(total)}</strong><button className="secondary-button" disabled={busy||!total} onClick={()=>{setBetMap(Object.fromEntries(Object.entries(betMap).map(([k,v])=>[k,Math.floor(v/2)]).filter(([,v])=>Number(v)>0)));setResult(null)}}>½</button><button className="secondary-button" disabled={busy||!total} onClick={()=>{setBetMap({});setResult(null);setError('')}}>Clear</button><button className="primary-button" disabled={busy||!validStake(total,coins)} onClick={()=>void spin()}>{busy?<><LoaderCircle size={16} className="loading-spinner"/>Spin…</>:'Zakręć kołem'}</button>{result&&<span>Netto {money.format(result.win-result.stake)}</span>}</div>
  </div>
}

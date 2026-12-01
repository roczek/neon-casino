import { memo, useCallback, useEffect, useRef, useState } from 'react'
import StakeControls, { validStake } from './StakeControls'
import { Money } from './CurrencyDisplay'
import { request } from './tableApi'
import { boardPath, plinkoTables, type Risk } from './plinko'
type Drop={roundId:string;stake:number;win:number;multiplier:number;details:{path:number[];bucket:number;rows:number;risk:Risk;payouts:number[]}}
type Batch={results:Drop[];insufficient:boolean;coins:number}
type Payload={requestId:string;stake:number;count:number;options:{risk:Risk;rows:12|16}}
const Ball=memo(function Ball({drop,done}:{drop:Drop;done:(d:Drop)=>void}) {
  const ref=useRef<SVGCircleElement>(null)
  useEffect(()=>{
    const points=boardPath(drop.details.path,drop.details.rows)
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){done(drop);return}
    const animation=ref.current!.animate(points.map(p=>({transform:`translate(${p.x}px, ${p.y}px)`})),
      {duration:1600,easing:'linear',fill:'forwards'})
    animation.onfinish=()=>done(drop)
    return ()=>{animation.onfinish=null;animation.cancel()}
  },[drop,done])
  return <circle ref={ref} r="9" fill="#ffe6a8" stroke="#c48a49" strokeWidth="3"/>
})
const Pegs=memo(function Pegs({rows}:{rows:number}) {
  return <>{Array.from({length:rows},(_,r)=>Array.from({length:r+1},(_,j)=><circle key={`${r}-${j}`} cx={(50+(2*j-r)*50/(rows+1))*13} cy={80+r*520/rows} r="4.5" fill="#a6c6aa"/>))}</>
})
export default function PlinkoRoom({coins,onRefresh,onBusy}:{coins?:number;onRefresh:()=>void;onBusy:(b:boolean)=>void}) {
  const [rows,setRows]=useState<12|16>(12),[risk,setRisk]=useState<Risk>('medium'),[stake,setStake]=useState(50),[count,setCount]=useState(50)
  const [mode,setMode]=useState<'idle'|'running'|'paused'>('idle'),[pending,setPending]=useState(false),[queue,setQueue]=useState<Drop[]>([])
  const [history,setHistory]=useState<Drop[]>([]),[last,setLast]=useState<Drop|null>(null),[error,setError]=useState('')
  const [stats,setStats]=useState({drops:0,wins:0,returned:0,wagered:0})
  const remaining=useRef(0),run=useRef(false),lock=useRef(false),retry=useRef<Payload|null>(null),alive=useRef(true)
  const locked=pending||queue.length>0||mode!=='idle'||!!retry.current
  const payouts=plinkoTables[String(rows) as '12'|'16'][risk]
  const done=useCallback((d:Drop)=>{setQueue(q=>q.filter(x=>x.roundId!==d.roundId));setLast(d)},[])
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;run.current=false}},[])
  useEffect(()=>{onBusy(pending||queue.length>0||mode==='running'||!!retry.current)},[pending,queue.length,mode,onBusy])
  const fetchBatch=async(payload:Payload)=>{
    if(lock.current)return
    lock.current=true;setPending(true);setError('');retry.current=payload
    try{
      const b=await request<Batch>('/api/plinko/batch',payload)
      retry.current=null;remaining.current=Math.max(0,remaining.current-b.results.length)
      if(alive.current){
        setQueue(b.results);setHistory(h=>[...b.results.slice().reverse(),...h].slice(0,40))
        setStats(s=>({drops:s.drops+b.results.length,wins:s.wins+b.results.filter(d=>d.win>d.stake).length,
          returned:s.returned+b.results.reduce((a,d)=>a+d.win,0),wagered:s.wagered+b.results.reduce((a,d)=>a+d.stake,0)}))
        if(b.insufficient){run.current=false;setMode('idle');setError('Saldo nie wystarcza na kolejną kulkę.')}
        onRefresh()
      }
    }catch(e){run.current=false;if(alive.current){setMode('paused');setError(`${e instanceof Error?e.message:'Błąd partii.'} Ponów tę samą partię, aby bezpiecznie odtworzyć wynik.`)}}
    finally{lock.current=false;if(alive.current)setPending(false)}
  }
  useEffect(()=>{
    if(pending||queue.length||!run.current||mode!=='running')return
    if(remaining.current<=0){run.current=false;setMode('idle');return}
    void fetchBatch({requestId:crypto.randomUUID(),stake,count:Math.min(6,remaining.current),options:{risk,rows}})
  },[mode,pending,queue.length])
  const start=(n:number)=>{
    if(locked||!validStake(stake,coins)||!Number.isInteger(n)||n<1||n>1000)return
    remaining.current=n;run.current=true;setLast(null);setStats({drops:0,wins:0,returned:0,wagered:0});setMode('running')
  }
  return <div className="plinko-live"><header><div><span className="eyebrow">PRISM LAB / AUTO FIRST</span><h3>Każde odbicie ma swój tor.</h3></div><span>{rows} rzędów / {rows+1} przegród</span></header>
    <div className="plinko-layout"><section className="plinko-arena"><svg viewBox="0 0 1300 680" role="img" aria-label={`Plansza Plinko: ${rows} rzędów, ${rows+1} przegród`}>
      <Pegs rows={rows}/>{last&&<polyline points={boardPath(last.details.path,last.details.rows).map(p=>`${p.x},${p.y}`).join(' ')} fill="none" stroke="#dfbd73" strokeWidth="3" opacity=".65"/>}
      {payouts.map((_,i)=><rect key={i} x={i*1300/(rows+1)+2} y="621" width={1300/(rows+1)-4} height="42" rx="5" fill={last?.details.bucket===i?'#d9b36a':'#31594b'}/>)}
      {queue.slice(0,3).map(d=><Ball key={d.roundId} drop={d} done={done}/>)}
    </svg><div className="landing-indices" style={{gridTemplateColumns:`repeat(${rows+1},minmax(0,1fr))`}} aria-hidden="true">{payouts.map((_,i)=><span key={i}>{i+1}</span>)}</div>
    <div className="plinko-payout-grid" aria-label="Mnożniki przegród">{payouts.map((p,i)=><div key={i} className={last?.details.bucket===i?'landed':''}><small>#{i+1}</small><strong>{p}×</strong></div>)}</div>
    <p className="room-help">Numery łączą obszary lądowania z tabelą. Środek jest częstszy niż skraje. Tor oraz zwrot pochodzą z serwera; mnożniki zawierają stawkę.</p></section>
    <aside className="plinko-controls"><strong>Auto · wirtualne rundy</strong><StakeControls value={stake} onChange={setStake} balance={coins} disabled={locked}/>
      <label>Ryzyko<select value={risk} disabled={locked} onChange={e=>{setRisk(e.target.value as Risk);setLast(null)}}>{(['low','medium','high'] as const).map(r=><option key={r} value={r}>{r==='low'?'Niskie':r==='medium'?'Średnie':'Wysokie'}</option>)}</select></label>
      <label>Rzędy<select value={rows} disabled={locked} onChange={e=>{setRows(Number(e.target.value) as 12|16);setLast(null)}}><option>12</option><option>16</option></select></label>
      <label>Liczba kulek<input type="number" min={1} max={1000} value={count} disabled={locked} onChange={e=>setCount(Number(e.target.value))}/></label>
      <button className="primary-button" disabled={locked||!validStake(stake,coins)||!Number.isInteger(count)||count<1||count>1000} onClick={()=>start(count)}>Start Auto</button>
      <div className="auto-actions"><button disabled={mode!=='running'} onClick={()=>{run.current=false;setMode('paused')}}>Pauza</button><button disabled={mode!=='paused'||pending||!!retry.current} onClick={()=>{run.current=true;setMode('running')}}>Wznów</button><button disabled={mode==='idle'||!!retry.current} onClick={()=>{run.current=false;remaining.current=0;setMode('idle')}}>Stop</button></div>
      {retry.current&&<button disabled={pending} onClick={()=>void fetchBatch(retry.current!)}>Ponów / odtwórz partię</button>}
      <button className="secondary-button" disabled={locked||!validStake(stake,coins)} onClick={()=>start(1)}>Ręcznie · upuść 1 kulkę</button>
      <p className="room-help">Pauza i Stop blokują następne partie. Już zatwierdzone kulki są rozliczone i kończą animację. Maks. 3 animowane kulki; partie do 6.</p>
    </aside></div>
    <div className="auto-status" role="status">{pending?'Zatwierdzanie partii…':mode==='running'?'Auto aktywne':mode==='paused'?'Auto wstrzymane':'Gotowy'} · Kolejka: {queue.length} · Pozostało: {remaining.current}{last&&<> · Przegroda #{last.details.bucket+1} · {last.multiplier}× · Zwrot <Money coins={last.win}/></>}</div>
    <dl className="room-metrics"><div><dt>Rzuty / wygrane netto</dt><dd>{stats.drops} / {stats.wins}</dd></div><div><dt>Łączny zwrot</dt><dd><Money coins={stats.returned}/></dd></div><div><dt>Netto</dt><dd><Money coins={stats.returned-stats.wagered}/></dd></div></dl>
    {error&&<div role="alert" className="round-error">{error}</div>}
    <details className="drop-history"><summary>Historia zatwierdzonych kulek ({history.length}/40)</summary><ol>{history.map(d=><li key={d.roundId}>#{d.details.bucket+1} · {d.multiplier}× · <Money coins={d.win}/></li>)}</ol></details>
  </div>
}

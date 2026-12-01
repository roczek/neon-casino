import { useEffect, useRef, useState } from 'react'
import { Bomb, Diamond } from 'lucide-react'
import { request } from './tableApi'
import StakeControls, { validStake } from './StakeControls'
import { Money } from './CurrencyDisplay'
type Session={id:string;stake:number;mineCount:number;revealed:number[];mines?:number[];hit?:number;phase:'active'|'lost'|'cashout';version:number;win:number;multiplier:number;potentialReturn:number}
export default function MinesRoom({coins,onRefresh,onBusy}:{coins?:number;onRefresh:()=>void;onBusy:(v:boolean)=>void}) {
  const [session,setSession]=useState<Session|null>(null),[stake,setStake]=useState(50),[count,setCount]=useState(3)
  const [busy,setBusy]=useState(true),[error,setError]=useState(''),[loaded,setLoaded]=useState(false)
  const lock=useRef(false),alive=useRef(true)
  const sync=async()=>{const next=await request<Session|null>('/api/mines/session');if(alive.current){setSession(next);setLoaded(true)}}
  useEffect(()=>{alive.current=true;void sync().catch(()=>setError('Nie udało się odtworzyć rundy. Odśwież stół.')).finally(()=>setBusy(false));return()=>{alive.current=false}},[])
  const active=session?.phase==='active'
  const run=async(action?:string,cell?:number)=>{
    if(lock.current||!loaded)return
    lock.current=true;setBusy(true);onBusy(true);setError('')
    try {
      const next=await request<Session>(action?`/api/mines/${session!.id}/action`:'/api/mines/start',
        action?{action,cell,version:session!.version}:{stake,mineCount:count})
      if(alive.current)setSession(next)
      onRefresh()
    } catch(e) {
      if(alive.current)setError(e instanceof Error?e.message:'Błąd rundy.')
      // A response can be lost after commit: always recover the authoritative state.
      try{await sync();onRefresh()}catch{if(alive.current)setLoaded(false)}
    } finally {lock.current=false;if(alive.current)setBusy(false);onBusy(false)}
  }
  return <div className="mines-live"><header><span className="eyebrow">MINE FIELD / 25 CELLS</span><h3>Odkrywaj. Zdecyduj. Odbierz.</h3></header>
    <div className="mines-layout"><div className="mines-live-grid" aria-label="Pola Mines">{Array.from({length:25},(_,i)=>{
      const safe=session?.revealed.includes(i),mine=session?.mines?.includes(i)
      return <button key={i} disabled={!active||busy||safe} className={`${safe?'safe-cell':''} ${mine?'mine-cell':''} ${session?.hit===i?'hit-cell':''}`} aria-label={`Pole ${i+1}: ${mine?'mina':safe?'bezpieczne':'zakryte'}`} onClick={()=>void run('reveal',i)}>{mine?<Bomb/>:safe?<Diamond/>:<span>{i+1}</span>}</button>
    })}</div><aside><StakeControls value={stake} onChange={setStake} balance={coins} disabled={active||busy}/>
      <label>Liczba min<select aria-label="Liczba min" value={count} disabled={active||busy} onChange={e=>setCount(Number(e.target.value))}>{Array.from({length:24},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label>
      <dl className="room-metrics"><div><dt>Stawka rundy</dt><dd><Money coins={session?.stake??stake}/></dd></div><div><dt>Bezpieczne / Miny</dt><dd>{session?.revealed.length??0} / {session?.mineCount??count}</dd></div><div><dt>Mnożnik</dt><dd>{(session?.multiplier??1).toFixed(2)}×</dd></div><div><dt>Potencjalny zwrot</dt><dd><Money coins={session?.phase==='lost'?0:session?.potentialReturn??0}/></dd></div></dl>
      {active?<button className="primary-button" disabled={busy||!session.revealed.length} onClick={()=>void run('cashout')}>{busy?'Rozliczanie…':'Cash Out'}</button>:<button className="primary-button" disabled={busy||!loaded||!validStake(stake,coins)} onClick={()=>void run()}>{busy?'Odtwarzanie…':'Rozpocznij rundę'}</button>}
    </aside></div><div role="status" className={`mines-result result-${session?.phase??'ready'}`}>{active?'Runda aktywna — wybierz zakryte pole.':session?session.phase==='lost'?'Mina. Runda zakończona.':<>Cash Out · Zwrot <Money coins={session.win}/> · Netto <Money coins={session.win-session.stake}/></>:'Wybierz stawkę i miny. Układ powstaje na serwerze.'}</div>
    {error&&<div role="alert" className="round-error">{error}</div>}{!loaded&&!busy&&<button onClick={()=>void sync().catch(()=>setError('API niedostępne.'))}>Odtwórz rundę</button>}
    <p className="room-help">Cash Out po co najmniej jednym bezpiecznym odkryciu. Wszystkie bezpieczne pola: automatyczne rozliczenie. Zwrot zawiera stawkę. Układ jest tajny do końca rundy. Wyłącznie punkty demo, bez wartości pieniężnej.</p>
  </div>
}

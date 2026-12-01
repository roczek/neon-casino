import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { LoaderCircle } from 'lucide-react'
import { motionDelay, request } from './tableApi'
import StakeControls, { validStake } from './StakeControls'
import { useMoney } from './CurrencyDisplay'
export { default as RouletteRoom } from './RouletteRoom'
type Card = { rank: number; suit: string }
type Hand = { cards: Card[]; score: number; stake: number; status: string; win?: number }
type Session = { id: string; version: number; phase: 'player' | 'dealer' | 'settled'; dealer: (Card | null)[]; dealerScore: number | null; hands: Hand[]; activeHand: number; totalStake: number; win?: number; actions: string[]; coins: number }
type RoomProps = { onRefresh: () => void; onBusy: (busy: boolean) => void; coins?: number }
const rank = (value: number) => ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'][value - 1]
export function TableCard({ card, index = 0 }: { card: Card | null; index?: number }) {
  return <span style={{ '--deal-delay': `${index * 90}ms` } as CSSProperties} className={`playing-card deal-card ${!card ? 'card-hidden' : ['♥', '♦'].includes(card.suit) ? 'red-card' : ''}`} aria-label={card ? `${rank(card.rank)} ${card.suit}` : 'Zakryta karta'}>{card ? <><span>{rank(card.rank)}<small>{card.suit}</small></span><b>{card.suit}</b></> : <b>C</b>}</span>
}
const statuses: Record<string, string> = { playing: 'Twój ruch', stand: 'Stand', bust: 'Bust · ponad 21', win: 'Wygrana', lose: 'Przegrana', push: 'Push · remis', blackjack: 'Blackjack · 3:2' }
export function BlackjackRoom({ onRefresh, onBusy, coins }: RoomProps) {
  const money=useMoney()
  const [session, setSession] = useState<Session | null>(null)
  const [stake, setStake] = useState(100)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const lock = useRef(false), alive = useRef(true)
  useEffect(() => {
    alive.current = true; onBusy(true)
    request<Session | null>('/api/blackjack/session').then(value=>{if(alive.current)setSession(value)}).catch(e=>{if(alive.current)setError(e.message)}).finally(()=>{if(alive.current){setBusy(false);onBusy(false);setLoaded(true)}})
    return ()=>{alive.current=false}
  }, [])
  const send = async (action?: string) => {
    if (lock.current || !loaded || !action && !validStake(stake,coins)) return
    lock.current=true;setBusy(true);onBusy(true);setError('')
    try {
      let next = await request<Session>(action && session ? `/api/blackjack/${session.id}/action` : '/api/blackjack/start', action && session ? {action,version:session.version}:{stake})
      if (!alive.current)return
      setSession(next);onRefresh();await motionDelay(400)
      if(next.phase==='dealer'){
        await motionDelay(600)
        next=await request<Session>(`/api/blackjack/${next.id}/action`,{action:'dealer',version:next.version})
        if(alive.current){setSession(next);onRefresh()}
      }
    }catch(e){
      if(alive.current){setError(e instanceof Error?e.message:'Błąd stołu.');try{setSession(await request<Session|null>('/api/blackjack/session'));onRefresh()}catch{/* Retryable error. */}}
    }finally{lock.current=false;if(alive.current){setBusy(false);onBusy(false)}}
  }
  const active=session&&session.phase!=='settled'
  return <div className="interactive-room blackjack-room"><div className="room-rules"><span>BLACKJACK PAYS 3:2</span><span>DEALER STANDS ON ALL 17s</span><span>1 SPLIT · DOUBLE AFTER SPLIT</span></div>
    <div className="card-table interactive-felt"><div className="hand-label">KRUPIER <b>{session?.dealerScore??'Karta zakryta'}</b></div><div className="playing-cards">{(session?.dealer||[null,null]).map((card,i)=><TableCard key={`${session?.id}-${i}-${card?.rank||'back'}`} card={card} index={i}/>)}</div><div className="table-divider">CASINO · VIRTUAL DEMO</div><div className="blackjack-hands">{(session?.hands||[{cards:[],score:0,stake,status:'playing'}]).map((hand,h)=><div key={`${session?.id}-${h}`} className={`blackjack-hand ${active&&session?.activeHand===h?'active-hand':''} hand-${hand.status}`}><span className="hand-label">RĘKA {h+1}<b>{hand.score||'—'}</b></span><div className="playing-cards">{(hand.cards.length?hand.cards:[null,null]).map((card,i)=><TableCard key={`${i}-${card?.rank||'back'}-${card?.suit||''}`} card={card} index={i}/>)}</div><strong className="hand-outcome">{session?statuses[hand.status]:'Gotowy do gry'}</strong><small>{money.format(hand.stake)}{hand.win!==undefined&&` · Zwrot ${money.format(hand.win)}`}</small></div>)}</div></div>
    <div className="table-announcement" role="status" aria-live="polite">{busy?<><LoaderCircle size={16} className="loading-spinner"/>{session?.phase==='dealer'?'Tura krupiera…':'Rozdawanie…'}</>:session?.phase==='settled'?`Stawka ${money.format(session.totalStake)} · Zwrot ${money.format(session.win||0)} · Netto ${money.format((session.win||0)-session.totalStake)}`:active?`Ręka ${session.activeHand+1}: dobierz lub zakończ.`:'Wybierz wirtualną stawkę i rozpocznij.'}</div>
    {error&&<div className="round-error" role="alert">{error}</div>}
    {!active&&<StakeControls value={stake} onChange={setStake} balance={coins} disabled={busy}/>}
    <div className="blackjack-actions">{!active?<button className="primary-button" disabled={busy||!loaded||!validStake(stake,coins)} onClick={()=>void send()}>Rozdaj / Nowa runda</button>:session.phase==='dealer'?<button className="primary-button" disabled={busy} onClick={()=>void send('dealer')}>Rozegraj turę krupiera</button>:[['hit','Hit · Dobierz'],['stand','Stand · Zostań'],['double','Double · ×2 stawka'],['split','Split · Rozdziel']].map(([action,label])=><button key={action} className={action==='hit'?'primary-button':'secondary-button'} disabled={busy||!session.actions.includes(action)} onClick={()=>void send(action)}>{label}</button>)}</div><p className="room-help">Maksymalnie dwie ręce. Split asów: jedna karta na rękę. Double: dodatkowa stawka i jedna karta. Wszystkie akcje waliduje serwer. Niedokończona runda zapisuje się automatycznie.</p></div>
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react'
import StakeControls, { validStake } from './StakeControls'
import { CoinEstimate, useMoney } from './CurrencyDisplay'
import { request } from './tableApi'
import { countLabel, filterFixtures, groupMarkets, groupPicks, marketTabs, outcomeAvailable, sportKey, sportLabel, statuses, togglePick, visibleMarkets, type Feed, type Fixture, type Market, type MarketTab, type Outcome, type Pick, type Quote } from './sportsbookModel'

function MarketTabs({fixture,tab,onChange}:{fixture:Fixture;tab:MarketTab;onChange:(tab:MarketTab)=>void}){
  const panel=`match-markets-${encodeURIComponent(fixture.id)}`
  return <div className="match-market-tabs" role="tablist" aria-label={`Rynki: ${fixture.home} — ${fixture.away}`} onKeyDown={e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
    e.preventDefault()
    const index=marketTabs.findIndex(t=>t.id===tab),next=e.key==='Home'?0:e.key==='End'?marketTabs.length-1:(index+(e.key==='ArrowLeft'?-1:1)+marketTabs.length)%marketTabs.length
    onChange(marketTabs[next].id);document.getElementById(`${panel}-${marketTabs[next].id}`)?.focus()
  }}>{marketTabs.map(t=><button key={t.id} id={`${panel}-${t.id}`} type="button" role="tab" tabIndex={tab===t.id?0:-1} aria-selected={tab===t.id} aria-controls={panel} onClick={()=>onChange(t.id)}>{t.label}</button>)}</div>
}

export default function SportsbookView(){
  const money=useMoney()
  const [feed,setFeed]=useState<Feed|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false)
  const [picks,setPicks]=useState<Pick[]>([]),[stake,setStake]=useState(100),[quote,setQuote]=useState<Quote|null>(null),[slips,setSlips]=useState<Quote[]>([]),[quoteError,setQuoteError]=useState('')
  const [busy,setBusy]=useState(false),[loadingEvent,setLoadingEvent]=useState<string|null>(null),[expanded,setExpanded]=useState<string|null>(null)
  const [tabs,setTabs]=useState<Record<string,MarketTab>>({}),[book,setBook]=useState('auto'),[query,setQuery]=useState(''),[sport,setSport]=useState('all'),[league,setLeague]=useState('all')
  const [status,setStatus]=useState<'all'|'live'|'upcoming'>('all'),[slipOpen,setSlipOpen]=useState(()=>typeof window==='undefined'||!window.matchMedia('(max-width:760px)').matches),[now,setNow]=useState(Date.now())
  const submitLock=useRef(false),alive=useRef(true)
  const invalidateQuote=()=>{setQuote(null);setQuoteError('')}
  const load=async()=>{
    setLoading(true);setError('')
    const [events,saved]=await Promise.allSettled([request<Feed>('/api/sportsbook/events'),request<Quote[]>('/api/sportsbook/slips')])
    if(!alive.current)return
    if(events.status==='fulfilled'){setFeed(events.value);invalidateQuote();setExpanded(old=>old&&events.value.events.some(f=>f.id===old)?old:null)}
    else setError('Nie udało się odświeżyć oferty. Widoczne starsze kursy wymagają ponownej weryfikacji.')
    if(saved.status==='fulfilled')setSlips(saved.value)
    setLoading(false);setNow(Date.now())
  }
  useEffect(()=>{alive.current=true;void load();const timer=window.setInterval(()=>setNow(Date.now()),30000);return()=>{alive.current=false;window.clearInterval(timer)}},[])
  const enrich=async(fixture:Fixture)=>{
    setLoadingEvent(fixture.id);setError('')
    try{
      const response=await request<{event:Fixture;fetchedAt:string}>(`/api/sportsbook/events/${encodeURIComponent(fixture.id)}`)
      if(alive.current){setFeed(f=>f?{...f,events:f.events.map(e=>e.id===fixture.id?response.event:e)}:f);invalidateQuote();setNow(Date.now())}
    }catch(e){if(alive.current)setError(e instanceof Error?e.message:'Dodatkowe rynki niedostępne.')}
    finally{if(alive.current)setLoadingEvent(null)}
  }
  const groups=useMemo(()=>groupPicks(picks),[picks]),sameMatch=groups.some(g=>g.picks.length>1)
  const baseEvents=feed?.events||[]
  const leagues=useMemo(()=>Object.fromEntries(baseEvents.filter(e=>sport==='all'||sportKey(e.sport)===sport).map(e=>[e.sport,e.competition])),[feed,sport])
  const sports=useMemo(()=>Object.fromEntries(baseEvents.map(e=>[sportKey(e.sport),sportLabel(e.sport)])),[feed])
  const books=useMemo(()=>Object.fromEntries(baseEvents.flatMap(e=>e.markets.map(m=>[m.bookmaker.id,m.bookmaker.name]))),[feed])
  const rows=useMemo(()=>filterFixtures(baseEvents,{query,sport,league,status},now),[feed,query,sport,league,status,now])
  const counts=useMemo(()=>Object.fromEntries((['all','live','upcoming'] as const).map(s=>[s,filterFixtures(baseEvents,{query,sport,league,status:s},now).length])),[feed,query,sport,league,now])
  const current=useMemo(()=>new Map(baseEvents.flatMap(f=>f.markets.flatMap(m=>m.outcomes.map(o=>[o.id,{fixture:f,outcome:o}] as const)))),[feed])
  const issue=(pick:Pick)=>{
    const entry=current.get(pick.id)
    if(!entry||!outcomeAvailable(entry.fixture,entry.outcome,now,feed?.staleAfterMs))return 'Typ niedostępny lub zawieszony. Odśwież rynki albo usuń typ.'
    return entry.outcome.price!==pick.price?`Zmiana kursu: ${entry.outcome.price?.toFixed(2)}. Wybierz aktualny kurs ponownie.`:''
  }
  const combined=picks.reduce((n,p)=>n*p.price,1),invalid=picks.some(p=>!!issue(p))
  const canQuote=validStake(stake)&&picks.length>0&&picks.length<=12&&Number.isFinite(combined)&&combined<=1e6&&!invalid&&!loading&&!loadingEvent
  const remove=(id:string)=>{setPicks(p=>p.filter(s=>s.id!==id));invalidateQuote()}
  const select=(fixture:Fixture,market:Market,outcome:Outcome)=>{
    if(busy||loading)return
    if(picks.some(p=>p.id===outcome.id)){remove(outcome.id);setError('');return}
    if(!outcomeAvailable(fixture,outcome,now,feed?.staleAfterMs)||outcome.price===null)return
    try{setPicks(togglePick(picks,{id:outcome.id,eventId:fixture.id,event:`${fixture.home} — ${fixture.away}`,label:outcome.label,market:market.label,price:outcome.price,suspended:false,bookmaker:market.bookmaker.name}));invalidateQuote();setError('')}
    catch(e){setError(e instanceof Error?e.message:'Nie można dodać typu.')}
  }
  const submit=async(save=false)=>{
    if(submitLock.current||!canQuote)return
    submitLock.current=true;setBusy(true);setError('');setQuoteError('')
    try{
      const next=await request<Quote>(save?'/api/sportsbook/slips':'/api/sportsbook/quote',{stake,selections:picks.map(({id,eventId,price})=>({id,eventId,price}))})
      if(alive.current){setQuote(next);if(save)setSlips(previous=>[next,...previous].slice(0,20))}
    }catch(e){if(alive.current){setQuote(null);setQuoteError(e instanceof Error?e.message:'Wycena niedostępna.')}}
    finally{submitLock.current=false;if(alive.current)setBusy(false)}
  }
  const oddsButton=(fixture:Fixture,market:Market,outcome:Outcome)=> {
    const selected=picks.some(p=>p.id===outcome.id),available=outcomeAvailable(fixture,outcome,now,feed?.staleAfterMs)
    return <button key={outcome.id} type="button" className={selected?'selected':''} aria-pressed={selected} aria-label={`${fixture.home} — ${fixture.away}, ${market.label}, ${outcome.label}, ${available?outcome.price?.toFixed(2):'zawieszony'}${selected?', wybrany':''}`} disabled={busy||loading||!available&&!selected} onClick={()=>select(fixture,market,outcome)}><span>{outcome.label}</span><strong>{available?outcome.price?.toFixed(2):'—'}</strong></button>
  }
  const estimated=quote?.pricing?.estimated??sameMatch
  return <section className="sportsbook-view sportsbook-compact">
    <header className="sports-topline"><div><span className="eyebrow">CASINO / MATCH DEPARTMENT</span><h1>Sport</h1></div><p>Kursy pojedynczych typów. Wirtualny kupon wielokrotny.</p><button className="slip-jump secondary-button" onClick={()=>{setSlipOpen(true);document.getElementById('sports-slip-toggle')?.focus()}}>Kupon {picks.length}/12</button></header>
    <div className={`compact-source source-${feed?.source||'unavailable'}`} role="status"><strong>{feed?.source==='live'?'The Odds API · LIVE FEED':feed?.source==='demo'?'DEMO · fikcyjne kursy':'Dane niedostępne'}</strong><time>{feed?new Date(feed.fetchedAt).toLocaleString('pl-PL'):'Wczytywanie…'}</time><details><summary>Źródło i status</summary><p>{feed?.message||'Oczekiwanie na lokalne API.'} „Live feed” oznacza źródło kursów, nie potwierdzenie wyniku lub statusu każdego meczu.</p></details><button disabled={loading||busy||!!loadingEvent} onClick={()=>void load()} aria-label="Odśwież ofertę sportową"><RefreshCw size={14} className={loading?'loading-spinner':''}/>Odśwież</button></div>
    <div className="sports-searchbar"><label className="match-search"><Search size={16}/><input aria-label="Szukaj meczu lub drużyny" placeholder="Mecz, drużyna lub liga…" value={query} onChange={e=>setQuery(e.target.value)}/></label><label>Dyscyplina<select value={sport} onChange={e=>{setSport(e.target.value);setLeague('all')}}><option value="all">Wszystkie sporty</option>{Object.entries(sports).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><label>Liga<select value={league} onChange={e=>setLeague(e.target.value)}><option value="all">Wszystkie ligi</option>{Object.entries(leagues).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><label>Źródło kursu<select value={book} onChange={e=>setBook(e.target.value)}><option value="auto">Pierwsze dostępne źródło</option><option value="all">Wszystkie źródła</option>{Object.entries(books).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label></div>
    <div className="fixture-status-tabs" aria-label="Termin spotkań">{([['all','Wszystkie'],['live','Na żywo'],['upcoming','Nadchodzące']] as const).map(([key,label])=><button key={key} aria-pressed={status===key} className={status===key?'active':''} onClick={()=>setStatus(key)}>{label}<span>{counts[key]||0}</span></button>)}<small>{countLabel(rows.length,'spotkanie','spotkania','spotkań')} · tylko dostępna oferta dostawcy</small></div>
    {error&&<div className="sports-error" role="alert">{error}</div>}
    <div className="sports-layout"><div className="fixture-column">
      {loading&&!feed&&<div className="compact-empty" role="status"><RefreshCw size={19} className="loading-spinner"/><strong>Wczytywanie oferty…</strong><p>Nie generujemy wyników ani brakujących kursów.</p></div>}
      {!loading&&!rows.length&&<div className="compact-empty"><strong>Brak spotkań dla tych filtrów.</strong><p>{status==='live'?'Ten widok zawiera tylko potwierdzony status live. Spotkania rozpoczęte według czasu, bez potwierdzenia, znajdziesz we „Wszystkie”.':'Zmień dyscyplinę, ligę albo wyszukiwaną nazwę.'}</p><button className="text-button" onClick={()=>{setQuery('');setSport('all');setLeague('all');setStatus('all')}}>Wyczyść filtry</button></div>}
      {rows.map(fixture=>{
        const open=expanded===fixture.id,tab=tabs[fixture.id]||'popular',marketGroups=groupMarkets(visibleMarkets(fixture,tab,book))
        const quick=visibleMarkets(fixture,'result',book).find(m=>['result_1x2','match_winner'].includes(m.family))
        const panel=`match-markets-${encodeURIComponent(fixture.id)}`
        return <article className={`compact-fixture ${open?'expanded':''}`} key={fixture.id}>
          <div className="fixture-row"><button className="fixture-toggle" aria-expanded={open} aria-controls={panel} onClick={()=>setExpanded(open?null:fixture.id)}><span className="fixture-time"><time>{new Date(fixture.start).toLocaleDateString('pl-PL',{day:'2-digit',month:'2-digit'})}<b>{new Date(fixture.start).toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'})}</b></time></span><span className="fixture-teams"><small>{sportLabel(fixture.sport)} · {fixture.competition}</small><strong>{fixture.home}</strong><strong>{fixture.away}</strong><span className={`fixture-status status-${fixture.status}`}>{statuses[fixture.status]||'Status nieznany'}</span></span><span className="fixture-expand">{open?<ChevronDown size={16}/>:<ChevronRight size={16}/>}<small>{fixture.markets.length} rynków</small></span></button><div className="quick-odds odds-row" aria-label={`Wynik meczu: ${fixture.home} — ${fixture.away}`}>{quick?quick.outcomes.map(o=>oddsButton(fixture,quick,o)):<span className="no-quick-odds">Brak rynku wyniku</span>}</div></div>
          {open&&<><MarketTabs fixture={fixture} tab={tab} onChange={next=>setTabs(t=>({...t,[fixture.id]:next}))}/><div className="match-market-panel" id={panel} role="tabpanel" aria-labelledby={`${panel}-${tab}`}><div className="match-market-toolbar"><span><SlidersHorizontal size={12}/>{book==='auto'?'Pierwsze dostępne źródło, bez wybierania najlepszego kursu.':'Kursy według wybranego źródła.'}</span><button disabled={busy||loading||!!loadingEvent} onClick={()=>void enrich(fixture)}><RefreshCw size={12} className={loadingEvent===fixture.id?'loading-spinner':''}/>{loadingEvent===fixture.id?'Pobieranie…':'Pobierz dodatkowe rynki'}</button></div>
            {!marketGroups.length&&<div className="market-unavailable">Brak rynków w tej zakładce w aktualnej odpowiedzi. Pobierz dodatkowe rynki lub zmień źródło. Nie tworzymy zastępczych kursów.</div>}
            {marketGroups.map((group,index)=><details className="compact-market-group" key={`${fixture.id}-${tab}-${book}-${group.id}`} open={index===0}><summary>{group.label}<span>{group.markets.length} ofert</span><ChevronDown size={13}/></summary><div>{group.markets.map(m=><div key={m.id} className="compact-market-line"><div className="market-context"><span>{m.participant||m.label}{m.line!==undefined?` · linia ${m.line}`:''}{m.providerKey==='player_shots_on_target'?' · celne':''}</span><small>{m.bookmaker.name} · {m.updatedAt?new Date(m.updatedAt).toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'}):'brak aktualizacji'}</small></div><div className="odds-row">{m.outcomes.map(o=>oddsButton(fixture,m,o))}</div></div>)}</div></details>)}
          </div></>}
        </article>
      })}
    </div>
    <aside className={`sports-slip compact-slip ${slipOpen?'slip-open':'slip-collapsed'}`} id="sports-slip"><button className="slip-collapse" id="sports-slip-toggle" aria-expanded={slipOpen} aria-controls="sports-slip-content" onClick={()=>setSlipOpen(!slipOpen)}><span>Kupon <b>{picks.length}/12</b><small>{countLabel(groups.length,'mecz','mecze','meczów')}{sameMatch?' · same-match':''}</small></span><ChevronDown size={17}/></button><div id="sports-slip-content" hidden={!slipOpen}>
      {!picks.length&&<div className="compact-slip-empty">Wybierz kursy z jednego lub wielu meczów. Ponowne kliknięcie wybranego kursu usuwa tylko ten typ.</div>}
      <div className="grouped-selections">{groups.map(group=><section className="slip-match-group" key={group.eventId}><header><strong>{group.event}</strong><span>{countLabel(group.picks.length,'typ','typy','typów')}{group.picks.length>1?' · same-match':''}</span><button disabled={busy} aria-label={`Usuń typy z meczu ${group.event}`} onClick={()=>{setPicks(p=>p.filter(s=>s.eventId!==group.eventId));invalidateQuote()}}><X size={13}/></button></header>{group.picks.map(p=><div className={`compact-pick ${issue(p)?'invalid-pick':''}`} key={p.id}><div><strong>{p.label}</strong><small>{p.market} · {p.bookmaker}</small>{issue(p)&&<span className="pick-warning">{issue(p)}</span>}</div><b>{p.price.toFixed(2)}</b><button disabled={busy} aria-label={`Usuń ${p.label}`} onClick={()=>remove(p.id)}><X size={13}/></button></div>)}</section>)}</div>
      {sameMatch&&<p className="same-match-warning" role="status"><strong>Estymata demo — nie kurs same-game dostawcy.</strong> Łączymy iloczyn pojedynczych kursów, bez korekty korelacji. Indywidualne kursy nadal pochodzą z widocznego źródła.</p>}
      <div className="slip-utility"><span>{picks.length}/12 typów · do {money.format(1000)}</span><button disabled={busy||!picks.length} onClick={()=>{setPicks([]);invalidateQuote()}}>Usuń wszystkie</button></div>
      <StakeControls value={stake} onChange={n=>{setStake(n);invalidateQuote()}} disabled={busy}/>
      <div className="compact-slip-math"><div><span>{sameMatch?'Szacowany iloczyn kursów':'Iloczyn kursów'}</span><strong>{picks.length&&Number.isFinite(combined)?combined.toFixed(3):'—'}</strong></div><div><span>Potencjalny {sameMatch?'szacowany ':''}zwrot</span><strong>{canQuote?money.format(Math.floor(stake*combined)):'—'}</strong></div><CoinEstimate coins={canQuote?Math.floor(stake*combined):0}/></div>
      <button className="primary-button" disabled={busy||!canQuote} onClick={()=>void submit(false)}>{busy?'Weryfikowanie…':'Sprawdź kursy i wyceń demo'}</button><button className="secondary-button" disabled={busy||!canQuote} onClick={()=>void submit(true)}>Zapisz symulację kuponu</button>
      {quoteError&&<div className="slip-quote-error" role="alert">{quoteError}</div>}
      {quote&&<div className={`quote-confirmation ${estimated?'estimated-quote':''}`} role="status"><strong>{quote.id?'Symulacja zapisana.':'Pojedyncze kursy zweryfikowane.'}</strong>{estimated&&<b> SAME-MATCH · ESTYMATA DEMO</b>}<span>Potencjalny zwrot: {money.format(quote.potentialReturn)}.</span><p>{quote.pricing?.explanation||'Archiwalna symulacja, bez potwierdzonej wyceny dostawcy.'}</p></div>}
      <p className="sports-safety">Wyłącznie wirtualne Coins. Saldo nie jest obciążane. Nie obstawiamy u bukmachera, nie tworzymy wyników i nie rozstrzygamy meczów automatycznie. Serwer odrzuca duplikaty oraz rozpoznane sprzeczne typy.</p>
      {slips.length>0&&<details className="saved-slip-details"><summary>Zapisane symulacje <span>{slips.length}</span></summary><div className="saved-slips">{slips.map(s=><div key={s.id}><span>{money.format(s.stake)} · {s.combinedOdds.toFixed(3)}×<small>{s.pricing?.estimated?'Estymata same-match':s.source==='live'?'Typy: The Odds API':'Typy: demo'} · {s.createdAt?new Date(s.createdAt).toLocaleString('pl-PL'):''}</small></span><b>{money.format(s.potentialReturn)}<small>potencjalny zwrot</small></b></div>)}</div></details>}
    </div></aside></div>
  </section>
}

import { useEffect, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, RotateCcw, ShieldCheck, UserRound } from 'lucide-react'
import { request } from './tableApi'
import { CoinEstimate, CurrencySettings, useMoney } from './CurrencyDisplay'

type Summary = { wagered: number; returned: number; net: number; rounds: number; wins: number; losses: number; pushes: number; blackjackWins: number; rouletteSpins: number; slotsSpins: number; arcadeRounds: number; biggestWin: number; biggestWager: number; perGame: { gameId: string; name: string; rounds: number; wagered: number; returned: number; net: number }[] }
type Stats = { allTime: Summary; session: Summary; pendingWager: number; recent: { id: string; gameId: string; game: string; stake: number; returned: number; net: number; result: string; multiplier: number; timestamp: string }[] }
export default function ProfileView({ since, coins, nickname, onReset, onRefresh }: { since: string; coins?: number; nickname?: string; onReset: () => Promise<void>; onRefresh: () => void }) {
  const {format}=useMoney()
  const [data, setData] = useState<Stats | null>(null)
  const [tab, setTab] = useState<'session' | 'allTime'>('session')
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [resetting, setResetting] = useState(false)
  const load = async () => {
    try { setData(await request<Stats>(`/api/stats?since=${encodeURIComponent(since)}`)); setError('') }
    catch (e) { setError(e instanceof Error ? e.message : 'Statystyki niedostępne.') }
  }
  useEffect(() => { void load() }, [since])
  const stats = data?.[tab]
  const recent = data?.recent.filter(r => tab === 'allTime' || Date.parse(r.timestamp) >= Date.parse(since))
  const reset = async () => {
    setResetting(true)
    try { await onReset(); await load(); onRefresh(); setConfirm(false) }
    catch (e) { setError(e instanceof Error ? e.message : 'Nie udało się zresetować danych.') }
    finally { setResetting(false) }
  }
  return <section className="profile-view">
    <header className="profile-identity"><div className="profile-avatar"><UserRound size={30} /></div><div><span className="eyebrow">YOUR VIRTUAL PLAYER JOURNAL</span><h1>{nickname || 'Guest Nova'}</h1><p><ShieldCheck size={13} /> Lokalny profil · Wyłącznie punkty demo</p></div><div className="profile-balance"><small>DOSTĘPNE SALDO</small><strong>{coins === undefined ? '—' : format(coins)}</strong>{coins!==undefined&&<CoinEstimate coins={coins}/>}</div></header>
    <CurrencySettings/>
    <div className="stats-tabs" role="tablist" aria-label="Okres statystyk" onKeyDown={event => {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
        event.preventDefault()
        const next = event.key === 'Home' ? 'session' : event.key === 'End' ? 'allTime' : tab === 'session' ? 'allTime' : 'session'
        setTab(next); document.getElementById(next === 'session' ? 'session-tab' : 'alltime-tab')?.focus()
      }
    }}><button id="session-tab" role="tab" tabIndex={tab === 'session' ? 0 : -1} aria-selected={tab === 'session'} aria-controls="stats-panel" className={tab === 'session' ? 'active' : ''} onClick={() => setTab('session')}>Ta sesja</button><button id="alltime-tab" role="tab" tabIndex={tab === 'allTime' ? 0 : -1} aria-selected={tab === 'allTime'} aria-controls="stats-panel" className={tab === 'allTime' ? 'active' : ''} onClick={() => setTab('allTime')}>Cała historia</button><span>{tab === 'session' ? `Od ${new Date(since).toLocaleString('pl-PL')}` : 'Wszystkie zapisane rundy SQLite'}</span></div>
    {error && <div role="alert" className="round-error">{error}<button className="text-button" onClick={() => void load()}>Ponów</button></div>}
    <div id="stats-panel" role="tabpanel" aria-labelledby={tab === 'session' ? 'session-tab' : 'alltime-tab'} key={tab} className="stats-panel">
      {!stats ? <div className="empty">Wczytywanie dziennika…</div> : <>
        <div className="profile-metrics"><article><ArrowUpRight size={18} /><span>Łączna wirtualna stawka</span><strong>{format(stats.wagered)}</strong></article><article><ArrowDownLeft size={18} /><span>Łączny zwrot / wygrane</span><strong>{format(stats.returned)}</strong></article><article className="net-metric"><span>Wynik netto {tab === 'session' ? 'sesji' : 'całej historii'}</span><strong className={stats.net >= 0 ? 'positive' : 'negative'}>{stats.net > 0 ? '+' : ''}{format(stats.net)}</strong><p>Zwroty minus wirtualne stawki</p></article></div>
        <p className="stats-explainer">Zwroty obejmują oddaną stawkę. Bonusy nie są wynikiem gry. {data && data.pendingWager > 0 && <strong>W toku: {format(data.pendingWager)} w aktywnych rundach (poza rozstrzygniętymi statystykami).</strong>}</p>
        <div className="stat-counters">{([['Rundy', stats.rounds], ['Wygrane', stats.wins], ['Przegrane', stats.losses], ['Push / remis', stats.pushes], ['Natural Blackjack', stats.blackjackWins], ['Spiny ruletki', stats.rouletteSpins], ['Spiny slotów', stats.slotsSpins], ['Rundy arcade', stats.arcadeRounds], ['Największy zwrot', stats.biggestWin], ['Największa stawka', stats.biggestWager]] as [string, number][]).map(([label, value],i) => <div key={label}><strong>{i>=8?format(value):value.toLocaleString('pl-PL')}</strong><span>{label}</span></div>)}</div>
        <div className="section-head profile-section"><div><span className="eyebrow">BY GAME ROOM</span><h2>Twoja kolekcja rund</h2></div></div>
        <div className="stats-table-wrap"><table className="stats-table"><caption className="sr-only">Statystyki według gry</caption><thead><tr><th>Gra</th><th>Rundy</th><th>Wirtualne stawki</th><th>Zwroty</th><th>Netto</th></tr></thead><tbody>{stats.perGame.map(g => <tr key={g.gameId}><th>{g.name}</th><td>{g.rounds}</td><td>{format(g.wagered)}</td><td>{format(g.returned)}</td><td className={g.net >= 0 ? 'positive' : 'negative'}>{format(g.net)}</td></tr>)}</tbody></table>{!stats.rounds && <div className="empty">Jeszcze bez rozegranych rund w tym okresie.</div>}</div>
      </>}
      <div className="section-head profile-section"><div><span className="eyebrow">THE ROUND LEDGER</span><h2>Ostatnie rundy</h2></div><span className="muted">Do 50 ostatnich rund · Demo</span></div>
      <div className="stats-table-wrap"><table className="stats-table round-ledger"><caption className="sr-only">Historia wirtualnych stawek i wyników</caption><thead><tr><th>Gra / czas</th><th>Stawka</th><th>Wynik</th><th>Zwrot</th><th>Mnożnik</th><th>Netto</th></tr></thead><tbody>{recent?.map(r => <tr key={r.id}><th>{r.game}<small>{new Date(r.timestamp).toLocaleString('pl-PL')}</small></th><td>{format(r.stake)}</td><td><span className={`round-badge badge-${r.result.toLowerCase()}`}>{r.result}</span></td><td>{format(r.returned)}</td><td>{r.multiplier.toFixed(2)}×</td><td className={r.net >= 0 ? 'positive' : 'negative'}>{format(r.net)}</td></tr>)}</tbody></table>{!recent?.length && <div className="empty">Twój dziennik jest jeszcze pusty.</div>}</div>
    </div>
    <section className="reset-zone"><div><span className="eyebrow">DEMO DATA</span><h3>Zacznij od czystego stołu.</h3><p>Reset przywraca {format(10000)}, usuwa historię, statystyki i aktywne rundy. Operacja jest nieodwracalna.</p></div>{!confirm ? <button className="secondary-button" onClick={() => setConfirm(true)}><RotateCcw size={14} /> Reset danych demo</button> : <div className="reset-confirm" role="group" aria-label="Potwierdź reset danych demonstracyjnych"><strong>Usunąć wszystkie lokalne rundy i statystyki?</strong><button disabled={resetting} className="danger-button" onClick={() => void reset()}>{resetting ? 'Resetowanie…' : 'Tak, usuń dane demo'}</button><button disabled={resetting} className="secondary-button" onClick={() => setConfirm(false)}>Anuluj</button></div>}</section>
  </section>
}

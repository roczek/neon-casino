import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDown, ArrowUpRight, Coins, Diamond, Gift, History, LayoutGrid, Search, Settings, ShieldCheck, Spade, Trophy, X, Zap } from 'lucide-react'
import './styles.css'
import './platform.css'
import GameModalPro from './GameModalPro'
import ProfileView from './ProfileView'
import { motionDelay } from './tableApi'
import { CoinEstimate, CurrencyProvider, CurrencySwitcher, useMoney } from './CurrencyDisplay'
import SportsbookView from './SportsbookView'
import RoomArtwork, { HeroArtwork } from './RoomArtwork'
import './studio.css'
import './sportsbook.css'
import './rooms.css'

type Game = { id: string; name: string; category: string; icon: string; accent: string; maxWin: number; tags: string[] }
type Profile = { nickname: string; coins: number; level: number; gamesPlayed: number; biggestWin: number; dailyClaimed: string; sound: boolean; animation: boolean; roundLimit: number }
type HistoryItem = { id: number; gameId: string; delta: number; label: string; createdAt: string }
type Result = { win: number; multiplier: number; symbol: string; details?: Record<string, unknown> }
const API = import.meta.env.VITE_API_URL || 'http://127.0.0.1:4317'
const catalog = [
  ['neon-fruits', 'Neon Fruits', 'Sloty', '#d5b469', '2500'],
  ['mystic-temple', 'Mystic Temple', 'Sloty', '#a99ac5', '5000'],
  ['ocean-treasures', 'Ocean Treasures', 'Sloty', '#79bdb7', '3500'],
  ['cyber-cards', 'Cyber Cards', 'Sloty', '#c78494', '4200'],
  ['starlight-7s', 'Starlight 7s', 'Sloty', '#e3cd8c', '7000'],
  ['lunar-luxe', 'Lunar Luxe', 'Sloty', '#939cc5', '6000'],
  ['pixel-pirates', 'Pixel Pirates', 'Sloty', '#83b5a7', '4500'],
  ['synthwave-jackpot', 'Synthwave Jackpot', 'Sloty', '#b78fbd', '9000'],
  ['blackjack', 'Blackjack', 'Stołowe', '#80b7a2', '2000'],
  ['roulette', 'Roulette', 'Stołowe', '#c47c69', '3600'],
  ['baccarat', 'Baccarat', 'Stołowe', '#c0a8c6', '1900'],
  ['dragon-tiger', 'Dragon Tiger', 'Stołowe', '#cc9b70', '2000'],
  ['sic-bo', 'Sic Bo', 'Stołowe', '#d3b779', '1800'],
  ['poker-duel', 'Poker Duel', 'Stołowe', '#92afbd', '2500'],
  ['crash', 'Skyline Multiplier', 'Arcade', '#8da9ca', '10000'],
  ['plinko', 'Prism Plinko', 'Arcade', '#93c6c8', '8000'],
  ['mines', 'Mines', 'Arcade', '#c38f9e', '12000'],
  ['hilo', 'Hi-Lo', 'Arcade', '#b6c78b', '4000'],
  ['wheel', 'Fortune Wheel', 'Arcade', '#c6a37d', '6000'],
  ['coinflip', 'Double Flip', 'Arcade', '#b1a2c7', '2000'],
]
const fallbackGames: Game[] = catalog.map(([id, name, category, accent, maxWin]) => ({ id, name, category, accent, maxWin: Number(maxWin), icon: '◆', tags: [] }))
const artwork: Record<string, [string, string]> = {
  'neon-fruits': ['03', 'CITRUS CLUB'], 'mystic-temple': ['△', 'ANCIENT RITUALS'], 'ocean-treasures': ['≋', 'BELOW THE SURFACE'],
  'cyber-cards': ['♠', 'AFTER HOURS'], 'starlight-7s': ['777', 'THE GOLDEN HOUR'], 'lunar-luxe': ['☾', 'DARK SIDE OF LUXE'],
  'pixel-pirates': ['⚓', 'UNCHARTED WATERS'], 'synthwave-jackpot': ['◈', 'MIDNIGHT FREQUENCY'],
  blackjack: ['A', 'THE CLASSIC · 21'], roulette: ['◎', 'EUROPEAN SINGLE ZERO'], baccarat: ['♦', 'THE PRIVATE TABLE'],
  'dragon-tiger': ['D / T', 'ONE CARD. TWO SIDES.'], 'sic-bo': ['⚄', 'THREE DICE TRADITION'], 'poker-duel': ['♣', 'FIVE CARD SHOWDOWN'],
  crash: ['↗', 'CHASE THE SKYLINE'], plinko: ['⋰', 'FOLLOW THE FALL'], mines: ['✧', 'A FIELD OF POSSIBILITIES'],
  hilo: ['↑↓', 'TRUST YOUR DIRECTION'], wheel: ['✺', 'A NEW TURN'], coinflip: ['◐', 'TWO SIDES. ONE CALL.'],
}
async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, { headers: { 'Content-Type': 'application/json' }, ...options })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Nie udało się wykonać operacji.')
  return data
}

function App() {
  const money=useMoney()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [games, setGames] = useState(fallbackGames)
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [active, setActive] = useState('Lobby')
  const [selected, setSelected] = useState<Game | null>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('Wszystkie')
  const [stake, setStake] = useState(50)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [lastResult, setLastResult] = useState<Result | null>(null)
  const [gameOptions, setGameOptions] = useState<Record<string, unknown>>({})
  const [playing, setPlaying] = useState(false)
  const [sessionSince] = useState(() => new Date().toISOString())
  const [featuredId, setFeaturedId] = useState('roulette')
  const refresh = async () => {
    try {
      const [p, g, h] = await Promise.all([api<Profile>('/api/profile'), api<Game[]>('/api/games'), api<HistoryItem[]>('/api/history')])
      setProfile(p); setGames(g); setHistory(h); setError('')
    } catch (e) { setError(e instanceof Error ? e.message : 'API niedostępne.') }
  }
  useEffect(() => { void refresh() }, [])
  const filtered = useMemo(() => games.filter(game => (category === 'Wszystkie' || game.category === category) && game.name.toLowerCase().includes(query.toLowerCase())), [games, query, category])
  const navigate = (page: string, filter = 'Wszystkie') => { setActive(page); setCategory(filter); setQuery('') }
  const openGame = (game: Game) => { setSelected(game); setLastResult(null); setGameOptions({}); setMessage('') }
  const play = async () => {
    if (!selected || playing) return
    setPlaying(true); setMessage('')
    try {
      setLastResult(null)
      const [result] = await Promise.all([api<Result>(`/api/games/${selected.id}/play`, { method: 'POST', body: JSON.stringify({ stake, options: gameOptions }) }), motionDelay(1100)])
      setLastResult(result)
      await refresh()
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Nie udało się zagrać.') }
    finally { setPlaying(false) }
  }
  const claimBonus = async () => {
    try { const result = await api<{ amount: number }>('/api/bonus/claim', { method: 'POST' }); setMessage(`Dodano ${money.format(result.amount)} · demo.`); await refresh() }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Bonus niedostępny.') }
  }
  const reset = async () => {
    await api('/api/demo/reset', { method: 'POST' }); setMessage('Konto demo zostało zresetowane.'); await refresh()
  }
  const navigation = [['Lobby', LayoutGrid, 'Wszystkie'], ['Sport', Trophy, 'Wszystkie'], ['Sloty', Diamond, 'Sloty'], ['Gry stołowe', Spade, 'Stołowe'], ['Arcade', Zap, 'Arcade'], ['Bonus dnia', Gift, 'Wszystkie'], ['Historia', History, 'Wszystkie'], ['Ustawienia', Settings, 'Wszystkie']] as const
  const isFloor = ['Lobby', 'Sloty', 'Gry stołowe', 'Arcade'].includes(active)
  const feature=games.find(g=>g.id===featuredId)||games[0]
  const featureNotes:Record<string,[string,string]>={roulette:['ONE WHEEL. YOUR COMBINATION.','Buduj mapę żetonów. Stawiaj na numery, granice i układy. Jedno koło rozstrzyga cały stół.'],blackjack:['THE NEXT CARD IS YOUR CALL.','Hit, stand, double, split. Prowadź własną rękę, a potem zobacz ruch krupiera.'],plinko:['EIGHT BOUNCES. NINE POSSIBILITIES.','Wybierz ryzyko. Upuść kulkę. Śledź każde odbicie aż do właściwej przegrody.']}
  return <div className="app-shell">
    <header className="topbar">
      <button className="brand" onClick={() => navigate('Lobby')} aria-label="CASINO — lobby"><span className="brand-mark" aria-hidden="true">C</span><span><strong>CASINO</strong><small>ORIGINAL PLAY DEPARTMENT</small></span></button>
      <span className="header-edition">20 GAMES <i /> YOUR NEXT PLAY STARTS HERE.</span>
      <div className="top-actions"><div className="balance"><Coins size={16} /><strong>{profile ? money.format(profile.coins) : '—'}</strong><small>VIRTUAL DEMO</small>{profile&&<CoinEstimate coins={profile.coins}/>}</div><CurrencySwitcher/><button className="avatar" onClick={() => navigate('Profil')} aria-label="Profil gracza i statystyki" title="Profil i statystyki">GN</button></div>
    </header>
    <div className="layout"><aside className="sidebar"><span className="side-label">PLAY DEPARTMENT</span><nav>{navigation.map(([label, Icon, filter]) => <button key={label} className={`nav-item ${active === label ? 'active' : ''}`} onClick={() => navigate(label, filter)}><Icon size={17} />{label}{label === 'Lobby' && <small>20</small>}</button>)}</nav><div className="side-spacer" /><div className="club-card"><span className="eyebrow">PLAYER FILE</span><Trophy size={25} /><strong>Guest collection</strong><span>Poziom {profile?.level ?? '—'} · CASINO</span><div className="membership-line" /></div><div className="responsible-mini"><ShieldCheck size={19} /><strong>Tylko dobra zabawa.</strong><span>Wirtualne Coins. Bez wpłat, wypłat i wartości pieniężnej.</span></div></aside>
      <main className="content">
        <div className="page-masthead"><span>CASINO / PLAY DEPARTMENT <span>/</span> {active.toUpperCase()}</span><span className="demo-pill"><i /> SOCIAL PLAY · DEMO</span></div>
        {error && <div className="error-banner" role="alert">Lokalne API jest niedostępne. Katalog możesz przeglądać; rundy i saldo wymagają uruchomionej aplikacji. <small>{error}</small></div>}
        {message && !selected && <div className="toast" role="status">{message}<button onClick={() => setMessage('')} aria-label="Zamknij komunikat"><X size={15} /></button></div>}
        {active === 'Lobby' && <>
          <section className="studio-hero"><div className="studio-hero-copy"><span className="edition-label"><i/>CASINO / VOL. 01 — ORIGINAL PLAY</span><h1>GOOD GAMES.<br/><span>YOUR RULES.</span></h1><p>Nie tylko kolejna runda.<br/>Dwadzieścia autorskich pokojów do odkrycia.<br/>Wszystko w wirtualnych Coins.</p><button className="primary-button" onClick={()=>document.getElementById('game-floor')?.scrollIntoView({behavior:'smooth'})}>Znajdź swój pokój<ArrowDown size={16}/></button><div className="hero-index"><span>20 <small>GAME ROOMS</small></span><span>00 <small>REAL MONEY</small></span></div></div><div className="studio-hero-scene"><HeroArtwork/><div className="scene-caption"><span>THE PLAY MACHINE</span><span>EST. 2026 / ALWAYS VIRTUAL</span></div></div></section>
          <div className="club-strip"><div><ShieldCheck size={19} /><span><strong>Cała atmosfera. Żadnego ryzyka finansowego.</strong><small>Punkty są wirtualne, niewymienialne i nie mają wartości pieniężnej.</small></span></div><button className="text-button" onClick={() => navigate('Bonus dnia')}>Bonus dnia +{money.format(500)} <ArrowUpRight size={16} /></button></div>
          <section className="featured-room"><div className="feature-editorial"><span className="eyebrow">IN THE SPOTLIGHT / INTERACTIVE ROOMS</span><h2>The next move<br/>is <em>yours.</em></h2><div className="feature-tabs" aria-label="Polecany pokój">{[['roulette','01 Roulette'],['blackjack','02 Blackjack'],['plinko','03 Plinko']].map(([id,label])=><button key={id} aria-pressed={featuredId===id} className={featuredId===id?'active':''} onClick={()=>setFeaturedId(id)}>{label}</button>)}</div><strong>{featureNotes[featuredId][0]}</strong><p>{featureNotes[featuredId][1]}</p><button className="text-button" onClick={()=>openGame(feature)}>Wejdź do {feature.name}<ArrowUpRight size={17}/></button></div><button className={`feature-art feature-${featuredId}`} onClick={()=>openGame(feature)} aria-label={`Otwórz polecany pokój ${feature.name}`}><RoomArtwork id={featuredId}/><span className="feature-art-title">{feature.name}<ArrowUpRight size={28}/></span></button></section>
        </>}
        {isFloor && <section id="game-floor" className="game-floor"><div className="section-head"><div><span className="eyebrow">THE ROOM DIRECTORY</span><h2>{active === 'Lobby' ? 'Find your kind of play.' : active}<sup>{filtered.length.toString().padStart(2,'0')}</sup></h2></div><label className="search"><Search size={17}/><input aria-label="Szukaj gry" placeholder="Nazwa pokoju…" value={query} onChange={e=>setQuery(e.target.value)}/></label></div><div className="filters">{['Wszystkie','Sloty','Stołowe','Arcade'].map(item=><button className={`filter ${category===item?'active':''}`} key={item} onClick={()=>setCategory(item)}>{item}<span>{games.filter(g=>item==='Wszystkie'||g.category===item).length}</span></button>)}</div>{(['Stołowe','Arcade','Sloty'] as const).map((group,i)=>{const rooms=filtered.filter(g=>g.category===group);return rooms.length>0&&<section className={`room-collection collection-${i}`} key={group}><header><span className="collection-number">0{i+1}</span><div><h3>{group==='Stołowe'?'The table room.':group==='Arcade'?'Off the rails.':'Reel originals.'}</h3><p>{group==='Stołowe'?'Karty. Kości. Decyzje.':group==='Arcade'?'Ruch, rytm i trochę niepewności.':'Osiem maszyn. Osiem osobowości.'}</p></div><span className="collection-count">{rooms.length} ROOMS / {group.toUpperCase()}</span></header><div className="room-shelf">{rooms.map(game=><GameCard key={game.id} game={game} onPlay={()=>openGame(game)}/>)}</div></section>})}{!filtered.length&&<div className="studio-empty"><span>NO ROOMS FOUND</span><h3>Tego pokoju jeszcze nie ma.</h3><p>Zmień kategorię lub nazwę. Wszystkie 20 pokoi znajdziesz w katalogu.</p><button className="text-button" onClick={()=>{setQuery('');setCategory('Wszystkie')}}>Pokaż pełny katalog<ArrowUpRight size={16}/></button></div>}</section>}
        {active === 'Bonus dnia' && <section className="single-panel"><span className="eyebrow">A LITTLE SOMETHING, ON THE HOUSE</span><h1>Twój codzienny<br /><em>dobry początek.</em></h1><p>{money.format(500)} demo. Raz dziennie.</p><button className="primary-button" disabled={!profile} onClick={claimBonus}><Gift size={17} /> Odbierz {money.format(500)}</button><span className="muted">Bez wartości pieniężnej. Bez warunków obrotu.</span></section>}
        {active === 'Historia' && <section><div className="section-head"><div><span className="eyebrow">YOUR PLAY JOURNAL</span><h1>Historia sesji</h1></div></div><HistoryList history={history} /></section>}
        {active === 'Sport' && <SportsbookView/>}
        {(active === 'Ustawienia' || active === 'Profil') && <ProfileView since={sessionSince} coins={profile?.coins} nickname={profile?.nickname} onReset={reset} onRefresh={() => void refresh()} />}
        <footer><span className="footer-brand">CASINO<small>ORIGINAL PLAY DEPARTMENT</small></span><p>Social casino · Wyłącznie wirtualne Coins<br />Bez wpłat. Bez wypłat. Bez wartości pieniężnej.</p><span>GOOD GAMES. ZERO REAL MONEY.</span></footer>
      </main></div>
    {selected && <GameModalPro game={selected} stake={stake} setStake={value => { setStake(value); setLastResult(null) }} options={gameOptions} setOptions={value => { setGameOptions(value); setLastResult(null) }} onClose={() => { if (!playing) { setSelected(null); setMessage('') } }} onPlay={play} result={lastResult} busy={playing} error={message} onRefresh={() => void refresh()} coins={profile?.coins}/>}
  </div>
}
function GameCard({ game, onPlay }: { game: Game; onPlay: () => void }) {
  const index = catalog.findIndex(g => g[0] === game.id)
  const [, caption] = artwork[game.id] || ['', 'CASINO ORIGINALS']
  const palette=['#ffca4f','#b888ff','#35e6d0','#ff6b9d','#fee275','#8c9dff','#51d9ad','#ec78ff','#35e9b7','#ff6c84','#caa0ff','#ffac65','#ffd36b','#57baff','#6ba6ff','#51eeff','#ff82ac','#b5f275','#ffb66c','#baa2ff']
  return <button className={`game-card art-${game.id}`} style={{ '--accent': palette[index] || game.accent } as CSSProperties} onClick={onPlay} aria-label={`Zagraj w ${game.name}`}>
    <span className="card-art"><span className="card-edition">CASINO ORIGINAL <i>{String(index+1).padStart(2,'0')}</i></span><RoomArtwork id={game.id}/><span className="art-caption">{caption}</span><span className="card-launch"><ArrowUpRight size={21}/></span></span>
    <span className="card-copy"><span><strong>{game.name}</strong><small>{game.category} · Wirtualne Coins</small></span><ArrowUpRight size={16} /></span>
  </button>
}
function HistoryList({ history }: { history: HistoryItem[] }) {
  const money=useMoney()
  return <div className="history-list">{history.length ? history.map(item => <div className="history-row" key={item.id}><History size={18} /><div><strong>{item.label.split(':')[0]}: {money.format(Math.abs(item.delta))}</strong><small>{fallbackGames.find(g => g.id === item.gameId)?.name || item.gameId} · {new Date(item.createdAt).toLocaleString('pl-PL')}</small></div><b className={item.delta >= 0 ? 'positive' : 'negative'}>{item.delta >= 0 ? '+' : ''}{money.format(item.delta)}</b></div>) : <div className="empty">Twój dziennik jest jeszcze pusty. Wybierz grę, aby rozpocząć.</div>}</div>
}
export default App
const root = import.meta.hot?.data.root ?? createRoot(document.getElementById('root')!)
if (import.meta.hot) import.meta.hot.data.root = root
root.render(<CurrencyProvider><App /></CurrencyProvider>)

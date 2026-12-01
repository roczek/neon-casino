import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react'
import { BlackjackRoom, RouletteRoom } from './InteractiveTables'
import StakeControls, { validStake } from './StakeControls'
import PlinkoRoom from './PlinkoRoom'
import MinesRoom from './MinesRoom'
import { useMoney } from './CurrencyDisplay'
import { ArrowDown, ArrowUp, LoaderCircle, ShieldCheck, X } from 'lucide-react'

type Game = { id: string; name: string; category: string; icon: string; accent: string; maxWin: number; tags: string[] }
type Result = { win: number; multiplier: number; symbol: string; details?: Record<string, unknown> } | null
type Props = { game: Game; stake: number; setStake: (value: number) => void; options: Record<string, unknown>; setOptions: (value: Record<string, unknown>) => void; onClose: () => void; onPlay: () => void; result: Result; busy?: boolean; error?: string; onRefresh: () => void; coins?: number }
type Card = { rank: number; suit: string }
const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
const symbolArt: Record<string, string> = { '🍋': '◒', '🍒': '●●', '🍊': '⊙', '🍇': '⁙', '🗿': '△', '🔮': '◉', '🐍': '§', '💎': '◇', '🐚': '◔', '🐠': '⋈', '🪸': '♆', '🦪': '◌', '🔱': '♆', '🃏': 'J', '🌟': '✧', '🌑': '●', '🪐': '◎', '🚀': '↗', '💫': '✶', '🦜': '❧', '🏴‍☠️': '⚑', '🗝': '⚿', '🪙': '◉', '📼': '▣', '🎹': '▥', '🌴': '✳' }
function PlayingCard({ card }: { card?: Card }) {
  return <span className={`playing-card ${!card ? 'card-hidden' : ['♥', '♦'].includes(card.suit) ? 'red-card' : ''}`}>{card ? <><span>{ranks[card.rank - 1]}<small>{card.suit}</small></span><b>{card.suit}</b></> : <b>C</b>}</span>
}
export default function GameModalPro({ game, stake, setStake, options, setOptions, onClose, onPlay, result, busy: outerBusy = false, error, onRefresh, coins }: Props) {
  const [tableBusy, setTableBusy] = useState(false)
  const [progress, setProgress] = useState(1)
  const [reveal, setReveal] = useState(0)
  const busy = outerBusy || tableBusy
  const interactive = ['blackjack','roulette','mines','plinko'].includes(game.id)
  const money=useMoney()
  const busyRef = useRef(busy)
  busyRef.current = busy
  useEffect(() => {
    if(interactive) return
    if (!result) { setProgress(0); return }
    setReveal(value => value + 1)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setProgress(1); return }
    let frame = 0
    const started = performance.now()
    const tick = (now: number) => { const p = Math.min(1, (now - started) / 1000); setProgress(p); if (p < 1) frame = requestAnimationFrame(tick) }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [result])
  const modalRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    modalRef.current?.focus()
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) closeRef.current()
      if (event.key === 'Tab') {
        const nodes = modalRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"]), input:not(:disabled), select:not(:disabled), summary')
        event.preventDefault()
        if (!nodes?.length) { modalRef.current?.focus(); return }
        const index=Array.from(nodes).indexOf(document.activeElement as HTMLElement)
        const next=index<0?(event.shiftKey?nodes.length-1:0):(index+(event.shiftKey?-1:1)+nodes.length)%nodes.length
        nodes[next].focus()
      }
    }
    document.addEventListener('keydown', keydown)
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', keydown); previous?.focus() }
  }, [])
  const details = result?.details || {}
  const set = (key: string, value: unknown) => setOptions({ ...options, [key]: value })
  const choices = (items: [string, string][], fallback = items[0][0]) => <div className="choice-row">{items.map(([value, label]) => <button disabled={busy} key={value} aria-pressed={(options.choice ?? fallback) === value} className={`choice ${(options.choice ?? fallback) === value ? 'active' : ''}`} onClick={() => set('choice', value)}>{label}</button>)}</div>
  const hand = (label: string, cards: Card[] | undefined, score?: unknown, count = 2) => <div className="hand"><div className="hand-label">{label}<b>{score === undefined ? '—' : String(score)}</b></div><div className="playing-cards">{cards ? cards.map((card, i) => <PlayingCard key={i} card={card} />) : Array.from({ length: count }, (_, i) => <PlayingCard key={i} />)}</div></div>
  let board: ReactElement
  let action = 'Rozegraj rundę'
  let rules = ''
  if (game.id === 'blackjack') {
    board = <BlackjackRoom onRefresh={onRefresh} onBusy={setTableBusy} coins={coins} />
  } else if (game.id === 'roulette') {
    board = <RouletteRoom onRefresh={onRefresh} onBusy={setTableBusy} coins={coins} />
  } else if (game.id === 'mines') {
    board = <MinesRoom coins={coins} onRefresh={onRefresh} onBusy={setTableBusy}/>
  } else if (game.id === 'plinko') {
    board = <PlinkoRoom coins={coins} onRefresh={onRefresh} onBusy={setTableBusy}/>
  } else if (game.category === 'Sloty') {
    const reels = (details.reels as string[] | undefined) || [game.icon, '7', game.icon]
    action = 'Zakręć bębnami'; rules = 'Trzy bębny, jedna linia. Wypłata zależy od symboli; pary płatne tylko w wybranych grach.'
    board = <div className={`slot-board ${busy ? 'is-spinning' : ''}`}><span className="board-kicker">{game.name.toUpperCase()} / ORIGINAL REELS</span><div className="reel-window">{reels.map((symbol, i) => <div className="pro-reel" key={i}><small>◆</small><strong title={symbol}>{symbolArt[symbol] || symbol}</strong><small>◆</small></div>)}</div><div className="payline"><span />{result ? `${result.multiplier}× · ZAKOŃCZONA RUNDA` : 'THREE REELS. ONE MOMENT.'}<span /></div>{Array.isArray(details.paytable) && <div className="slot-paytable"><span>3 zgodne symbole</span>{(details.paytable as number[]).map((p, i) => <b key={i}>{p}×</b>)}</div>}{result && <span className="board-label">Para: {String(details.pairMultiplier)}× · Mnożniki zwrotu zawierają stawkę</span>}</div>
  } else if (['blackjack', 'poker-duel', 'baccarat', 'dragon-tiger'].includes(game.id)) {
    const isPoker = game.id === 'poker-duel', isDragon = game.id === 'dragon-tiger'
    action = 'Rozdaj karty'
    rules = game.id === 'blackjack' ? 'Runda automatyczna: obie ręce dobierają do 17. Blackjack płaci 2,5×, zwycięstwo 2×, remis zwraca stawkę. Brak ręcznego hit / stand.' : isPoker ? 'Pojedynek pięciu kart. Wyższy układ wygrywa 2×, remis zwraca stawkę.' : isDragon ? 'Jedna karta na stronę. Wyższa wygrywa. Dragon / Tiger: 2×, remis: 12×.' : 'Gracz 2× · Bankier 1,95× · Remis 9×. Automatyczne dobieranie według zasad punto banco.'
    const topCards = isDragon ? details.tiger ? [details.tiger as Card] : undefined : (details.dealer || details.banker || details.opponent) as Card[] | undefined
    const bottomCards = isDragon ? details.dragon ? [details.dragon as Card] : undefined : details.player as Card[] | undefined
    const pokerNames = ['Wysoka karta', 'Para', 'Dwie pary', 'Trójka', 'Strit', 'Kolor', 'Full', 'Kareta', 'Poker']
    board = <div className={`card-table ${isPoker ? 'poker-table' : ''}`}><div className="table-badge">CASINO <span>{isPoker ? 'FIVE CARD DUEL' : isDragon ? 'DRAGON / TIGER' : 'PUNTO BANCO'}</span></div>{hand(isDragon ? 'TIGER' : game.id === 'baccarat' ? 'BANKIER' : isPoker ? 'PRZECIWNIK' : 'KRUPIER', topCards, isPoker && details.opponentRank ? pokerNames[(details.opponentRank as number[])[0]] : details.dealerScore ?? details.bankerScore, isPoker ? 5 : isDragon ? 1 : 2)}<div className="table-divider">CASINO · VIRTUAL TABLE</div>{hand(isDragon ? 'DRAGON' : 'GRACZ', bottomCards, isPoker && details.playerRank ? pokerNames[(details.playerRank as number[])[0]] : details.playerScore, isPoker ? 5 : isDragon ? 1 : 2)}{game.id === 'baccarat' && choices([['player', 'Gracz · 2×'], ['banker', 'Bankier · 1,95×'], ['tie', 'Remis · 9×']])}{isDragon && choices([['dragon', 'Dragon · 2×'], ['tiger', 'Tiger · 2×'], ['tie', 'Remis · 12×']])}</div>
  } else if (game.id === 'sic-bo' || game.id === 'coinflip') {
    const isDice = game.id === 'sic-bo'
    action = isDice ? 'Rzuć kośćmi' : 'Rzuć monetami'
    rules = isDice ? 'Małe: suma 4–10. Duże: 11–17. Trójki przegrywają na małe / duże; wybór trójki płaci 31×.' : 'Dwa rzuty. Obie monety muszą pokazać wybraną stronę. Wygrana: 3,8×.'
    board = <div className={isDice ? 'dice-board' : 'coin-board'}><span className="board-kicker">{isDice ? 'THE THREE DICE ROOM' : 'TWO COINS. ONE CALL.'}</span><div className="dice-cup">{isDice ? ((details.dice as number[] | undefined) || [1, 3, 5]).map((value, i) => <div key={i} className="die">{Array.from({ length: 9 }, (_, pip) => <i key={pip} className={([[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]][value]).includes(pip) ? 'pip on' : 'pip'} />)}</div>) : ((details.flips as string[] | undefined) || ['?', '?']).map((side, i) => <div className="coin" key={i}><b>{side === '?' ? 'C' : side === 'heads' ? 'H' : 'T'}</b><small>{side === '?' ? 'VIRTUAL COIN' : side === 'heads' ? 'ORZEŁ' : 'RESZKA'}</small></div>)}</div>{isDice && result && <div className="board-label">SUMA: {String(details.total)}</div>}{choices(isDice ? [['small', 'Małe · 2×'], ['big', 'Duże · 2×'], ['triple', 'Trójka · 31×']] : [['heads', 'Orzeł'], ['tails', 'Reszka']])}</div>
  } else if (game.id === 'crash') {
    action = 'Uruchom symulację'; rules = 'Ustal cel przed rundą. Wypłata tylko, jeśli punkt końcowy osiągnie cel. To jednorazowa symulacja, nie rozgrywka na żywo.'
    board = <div className="crash-board"><div className="crash-grid"><span className="chart-axis">100×<br />10×<br />1×</span><svg viewBox="0 0 500 180" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#98bbca" stopOpacity=".3" /><stop offset="1" stopColor="#98bbca" stopOpacity="0" /></linearGradient></defs><path d="M0 175 Q250 170 490 12 L490 180 L0 180Z" fill="url(#chart-fill)" opacity={progress} /><path d="M0 175 Q250 170 490 12" fill="none" stroke="#98bbca" strokeWidth="3" pathLength={1} strokeDasharray="1" strokeDashoffset={result ? 1 - progress : 1} /></svg><div className="crash-number"><small>{result ? progress < 1 ? 'ODTWARZANIE RUNDY' : 'PUNKT KOŃCOWY' : 'GOTOWY DO STARTU'}</small><strong>{result ? (1 + (Number(details.crashPoint) - 1) * progress).toFixed(2) : '1.00'}<em>×</em></strong></div></div><label className="target-control">Twój cel<input aria-label="Docelowy mnożnik" type="number" min="1.1" max="100" step=".1" disabled={busy} value={Number(options.target ?? 2)} onChange={e => set('target', Number(e.target.value))} /><span>×</span></label><div className="choice-row">{[1.5, 2, 5, 10].map(target => <button disabled={busy} className={`choice ${(options.target ?? 2) === target ? 'active' : ''}`} onClick={() => set('target', target)} key={target}>{target}×</button>)}</div><p className="room-help">Animacja odtwarza wynik serwera. Nie zmienia rozstrzygnięcia.</p></div>
  } else if (game.id === 'wheel') {
    action = 'Zakręć kołem'; rules = 'Dwanaście równych segmentów. Mnożniki od 0× do 10×. Podświetlony segment wskazuje rzeczywisty wynik rundy.'
    const segments = (details.segments as number[] | undefined) || [0, 1, 0, 2, 0, 1, .5, 3, 0, 1, 0, 10]
    board = <div className="fortune-board"><span className="fortune-pointer">▼</span><div className={`fortune-wheel ${busy ? 'wheel-spinning' : ''}`} style={{ transform: result ? `rotate(${progress * (1080 - Number(details.segment) * 30)}deg)` : undefined }}><div className="fortune-center"><small>CASINO</small><b>{result && progress === 1 ? `${result.multiplier}×` : 'C'}</b></div>{segments.map((value, i) => <span className={result && progress === 1 && details.segment === i ? 'wheel-value landed' : 'wheel-value'} style={{ '--angle': `${i * 30}deg` } as CSSProperties} key={i}>{value}×</span>)}</div><div className="board-label">THE NEXT TURN IS YOURS</div></div>
  } else {
    action = 'Odkryj karty'; rules = 'Wybierz kierunek przed losowaniem obu kart. As = 1, Król = 13. Remis przegrywa. Mnożnik zależy od pierwszej karty.'
    board = <div className="hilo-board"><span className="board-kicker">A QUESTION OF DIRECTION</span><div className="hilo-cards"><div><PlayingCard card={result ? { rank: Number(details.first), suit: '♠' } : undefined} /><small>PIERWSZA KARTA</small></div><span className="hilo-arrow">→</span><div><PlayingCard card={result ? { rank: Number(details.next), suit: '♦' } : undefined} /><small>NASTĘPNA KARTA</small></div></div><div className="direction"><ArrowUp size={15} /><span>Obie karty są losowane po Twoim wyborze</span><ArrowDown size={15} /></div>{choices([['higher', '↑ Wyższa'], ['lower', '↓ Niższa']])}</div>
  }
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <div ref={modalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="game-title" className={`game-modal modal-${game.id} ${busy ? 'room-busy' : ''}`} style={{ '--accent': game.accent } as CSSProperties}>
      <header className="modal-head"><span className="table-monogram">C</span><div><span className="eyebrow">CASINO / {game.category.toUpperCase()} / VIRTUAL PLAY</span><h2 id="game-title">{game.name}</h2></div><button className="close-button" disabled={busy} onClick={onClose} aria-label="Zamknij grę"><X size={20} /></button></header>
      <div className={`game-stage ${result ? 'has-outcome' : ''}`} aria-busy={busy} key={interactive ? 'interactive' : reveal}>{board}</div>
      {!interactive && <>
        <StakeControls value={stake} onChange={setStake} balance={coins} disabled={busy||!!result&&progress<1}/>
        <div className="round-status" aria-live="polite">{result ? <div className={`result outcome-feedback ${result.win > stake ? 'win outcome-win' : result.win === stake ? 'outcome-push' : 'outcome-loss'}`}><strong>{result.win ? `Zwrot: ${money.format(result.win)}` : 'Runda bez zwrotu'}</strong><span>{result.multiplier}× · Netto {money.format(result.win - stake)}</span></div> : <span className="result-hint">{busy ? 'Trwa rozgrywanie rundy…' : 'Wybierz ustawienia i rozpocznij swoją rundę.'}</span>}{error && <div className="round-error" role="alert">{error}</div>}</div>
        <div className="pro-stake"><button className="primary-button pro-play" disabled={busy || !!result && progress < 1 || !validStake(stake,coins)} onClick={onPlay}>{busy ? <><LoaderCircle className="loading-spinner" size={17} /> Rozgrywanie…</> : <>{action}<ArrowUp size={16} /></>}</button></div>
        <details className="game-rules"><summary>Zasady tej gry <span>{money.format(10)} – {money.format(1000)} / runda</span></summary><p>{rules}</p></details>
      </>}
      <div className="fairness-note"><ShieldCheck size={14} /> Wyłącznie wirtualne Coins · Bez wartości pieniężnej · Bez wpłat i wypłat</div>
    </div>
  </div>
}

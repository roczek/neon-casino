import { plinkoPath, plinkoPayouts, type Risk } from './plinko'
type Props = { risk: Risk; onRisk: (risk: Risk) => void; disabled: boolean; details: Record<string,unknown>; progress: number; hasResult: boolean }
export default function PlinkoBoard({ risk,onRisk,disabled,details,progress,hasResult }: Props) {
  const activeRisk=(details.risk as Risk|undefined)||risk
  const payouts=(details.payouts as number[]|undefined)||plinkoPayouts[activeRisk]
  const path=details.path as number[]|undefined
  const points=plinkoPath(path||[])
  const position=progress*(points.length-1), index=Math.min(points.length-1,Math.floor(position)), fraction=position-index
  const a=points[index],b=points[Math.min(index+1,points.length-1)]
  const x=a.x+(b.x-a.x)*fraction, y=a.y+(b.y-a.y)*fraction-Math.sin(fraction*Math.PI)*5
  return <div className="prism-room"><header className="prism-heading"><div><span className="eyebrow">PRISM LAB / 08 ROWS</span><h3>Follow the bounce.</h3></div><div className="risk-selector" aria-label="Ryzyko Plinko">{(['low','medium','high'] as const).map(r=><button key={r} disabled={disabled} aria-pressed={risk===r} className={risk===r?'active':''} onClick={()=>onRisk(r)}>{r==='low'?'Niskie':r==='medium'?'Średnie':'Wysokie'}</button>)}</div></header>
    <svg className="prism-canvas" viewBox="0 0 640 440" role="img" aria-label={hasResult?`Plinko: przegroda ${Number(details.bucket)+1}, ${payouts[Number(details.bucket)]} razy stawka`:'Osiem rzędów kołków i dziewięć przegród wypłat'}>
      <defs><radialGradient id="prism-bg"><stop stopColor="#193767"/><stop offset="1" stopColor="#0a142d"/></radialGradient><radialGradient id="ball-light" cx=".3" cy=".2"><stop stopColor="#fff"/><stop offset=".4" stopColor="#67fff0"/><stop offset="1" stopColor="#14b5b0"/></radialGradient></defs>
      <rect x="1" y="1" width="638" height="438" rx="22" fill="url(#prism-bg)" stroke="#325685"/>
      <path d="M296 10 L296 26 Q320 49 344 26 L344 10" fill="#111e3b" stroke="#4ee2df" strokeWidth="2"/><text x="320" y="23" textAnchor="middle" fill="#d6fff4" fontSize="15" fontWeight="600" fontFamily="'Barlow Condensed',sans-serif">DROP</text>
      {Array.from({length:8},(_,row)=>Array.from({length:row+1},(_,col)=><g key={`${row}-${col}`}><circle cx={320-row*28+col*56} cy={58+row*38} r="8" fill="#4a84b826"/><circle cx={320-row*28+col*56} cy={58+row*38} r="4.5" fill="#b7deff" stroke="#6caee4" strokeWidth="1.5"/></g>))}
      {path&&<polyline points={points.map(p=>`${p.x},${p.y}`).join(' ')} fill="none" stroke="#4bfff54d" strokeWidth="2" strokeDasharray="3 6"/>}
      {payouts.map((value,i)=><g key={i} className={hasResult&&progress===1&&details.bucket===i?'prism-bucket selected-bucket':'prism-bucket'}><rect x={70+i*56} y="380" width="52" height="46" rx="2" fill={i===0||i===8?'#b8426c':i===1||i===7?'#6151a5':i===4?'#285476':'#2c6190'} stroke={hasResult&&progress===1&&details.bucket===i?'#efffff':'#b3d0ff44'} strokeWidth={hasResult&&progress===1&&details.bucket===i?3:1}/><text x={96+i*56} y="412" textAnchor="middle" fill="#f7fff6" fontSize="27" fontWeight="700" fontFamily="'Barlow Condensed',sans-serif" style={{fontVariantNumeric:'tabular-nums'}}>{value}×</text></g>)}
      <circle cx={hasResult?x:320} cy={hasResult?y:36} r="8" fill="url(#ball-light)" className="prism-ball"/>
    </svg><div className="prism-caption"><span>8 odbić · 9 przegród · {activeRisk==='high'?'Wysokie':activeRisk==='low'?'Niskie':'Średnie'} ryzyko</span><strong>{hasResult&&progress===1?`Przegroda ${Number(details.bucket)+1} · ${payouts[Number(details.bucket)]}×`:'Wybierz ryzyko, stawkę i upuść kulkę'}</strong></div><p className="room-help">Każde odbicie jest losowane na serwerze. Animacja odtwarza ten sam tor i kończy się w rzeczywistej przegrodzie. Mnożniki oznaczają całkowity zwrot Coins, nie gwarancję zysku.</p>
  </div>
}

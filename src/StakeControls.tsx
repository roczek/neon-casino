import { useId } from 'react'
import { CoinEstimate, useMoney } from './CurrencyDisplay'
export const MAX_STAKE = 1000
export const validStake = (value: number, balance = Infinity) => Number.isSafeInteger(value) && value >= 10 && value <= Math.min(MAX_STAKE, balance)
export default function StakeControls({ value,onChange,balance=Infinity,disabled=false,label='Wirtualna stawka' }:{value:number;onChange:(n:number)=>void;balance?:number;disabled?:boolean;label?:string}) {
  const id=useId(),money=useMoney()
  const max=Math.max(0,Math.min(MAX_STAKE,Math.floor(balance)))
  const adjust=(n:number)=>onChange(Math.max(0,Math.min(max,n)))
  return <div className="stake-panel"><label htmlFor={id}>{label}<span>{money.format(10)} – {money.format(MAX_STAKE)}</span></label><div className="stake-editor">
    <button disabled={disabled||value<=0} onClick={()=>adjust(value-50)} aria-label={`Zmniejsz o ${money.format(50)}`}>−</button>
    <input id={id} type="number" inputMode="decimal" min={0} max={money.input(MAX_STAKE)} step={money.rate} value={money.input(value)} disabled={disabled} aria-invalid={!validStake(value,balance)} onChange={e=>onChange(e.target.value===''?0:money.fromInput(Number(e.target.value)))}/>
    <button disabled={disabled||value>=max} onClick={()=>adjust(value+50)} aria-label={`Zwiększ o ${money.format(50)}`}>+</button>
    <button disabled={disabled} onClick={()=>adjust(Math.floor(value/2))}>½</button><button disabled={disabled||max<10} onClick={()=>onChange(max)}>MAX</button><button disabled={disabled} onClick={()=>onChange(0)}>Clear</button>
  </div><div className="stake-presets">{[10,100,250,500,1000].map(n=><button key={n} disabled={disabled||n>max} aria-pressed={value===n} onClick={()=>onChange(n)}>{money.format(n)}</button>)}</div><CoinEstimate coins={value}/>
    {!validStake(value,balance)&&<span className="stake-validation">Wybierz stawkę {money.format(10)} – {money.format(max)}, nie większą niż saldo.</span>}
  </div>
}

const { validateStake } = require('./engine.cjs');
function startMines(stake, mineCount, randomInt) {
  validateStake(stake);
  if (!Number.isInteger(mineCount) || mineCount < 1 || mineCount > 24) throw new Error('Wybierz 1–24 min.');
  const cells = Array.from({length:25}, (_,i)=>i);
  for (let i=24;i>0;i--) { const j=randomInt(i+1); [cells[i],cells[j]]=[cells[j],cells[i]]; }
  return {stake,mineCount,mines:cells.slice(0,mineCount),revealed:[],phase:'active',version:0,win:0};
}
function multiplier(state) {
  if (!state.revealed.length) return 1;
  let probability=1;
  for(let i=0;i<state.revealed.length;i++) probability*=(25-state.mineCount-i)/(25-i);
  return Math.floor(.96/probability*100)/100;
}
function publicMines(state, coins) {
  const {mines,...visible}=state;
  return {...visible,coins,multiplier:multiplier(state),potentialReturn:Math.floor(state.stake*multiplier(state)+1e-8),
    ...(state.phase!=='active'?{mines}:{}),virtualOnly:true};
}
function actMines(previous, action, cell) {
  if(previous.phase!=='active') throw new Error('Runda zakończona.');
  const state=structuredClone(previous);
  if(action==='cashout') {
    if(!state.revealed.length) throw new Error('Odkryj bezpieczne pole przed Cash Out.');
    state.phase='cashout'; state.win=Math.floor(state.stake*multiplier(state)+1e-8);
  } else if(action==='reveal') {
    if(!Number.isInteger(cell)||cell<0||cell>24||state.revealed.includes(cell)) throw new Error('Nieprawidłowe lub odkryte pole.');
    if(state.mines.includes(cell)) {state.phase='lost';state.hit=cell;}
    else {
      state.revealed.push(cell);
      if(state.revealed.length===25-state.mineCount) {
        state.phase='cashout';state.win=Math.floor(state.stake*multiplier(state)+1e-8);
      }
    }
  } else throw new Error('Nieznana akcja.');
  state.version++;
  return state;
}
module.exports={startMines,actMines,publicMines,multiplier};

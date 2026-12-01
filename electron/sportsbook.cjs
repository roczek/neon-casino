const crypto = require('node:crypto');
const { validateStake } = require('./engine.cjs');
const marketCatalog = {
  result_1x2:'Wynik meczu 1X2', match_winner:'Zwycięzca meczu', double_chance:'Podwójna szansa', draw_no_bet:'Remis — zwrot',
  asian_handicap:'Handicap azjatycki', european_handicap:'Handicap europejski', goals_total:'Liczba goli',
  btts:'Obie drużyny strzelą', correct_score:'Dokładny wynik', team_total:'Gole drużyny', team_to_score:'Drużyna strzeli', clean_sheet:'Czyste konto',
  corners_total:'Liczba rzutów rożnych', cards_total:'Liczba kartek', anytime_scorer:'Strzelec gola', first_scorer:'Pierwszy strzelec', last_scorer:'Ostatni strzelec',
  player_shots:'Strzały zawodnika', player_assists:'Asysty zawodnika', tennis_set_winner:'Zwycięzca seta', tennis_game_winner:'Zwycięzca gema', tennis_games_total:'Liczba gemów', tennis_game_handicap:'Handicap gemowy', tennis_sets_total:'Liczba setów',
};
const providerMarkets = {
  h2h:'result_1x2', h2h_3_way:'result_1x2', double_chance:'double_chance', draw_no_bet:'draw_no_bet',
  spreads:'asian_handicap', alternate_spreads:'asian_handicap', spreads_3_way:'european_handicap',
  totals:'goals_total', alternate_totals:'goals_total', btts:'btts', correct_score:'correct_score',
  team_totals:'team_total', alternate_team_totals:'team_total', team_to_score:'team_to_score', clean_sheet:'clean_sheet',
  alternate_totals_corners:'corners_total', alternate_totals_cards:'cards_total',
  player_goal_scorer_anytime:'anytime_scorer', player_first_goal_scorer:'first_scorer', player_last_goal_scorer:'last_scorer',
  player_goal_scorer_first:'first_scorer', player_goal_scorer_last:'last_scorer',
  player_shots:'player_shots', player_shots_on_target:'player_shots', player_assists:'player_assists',
  alternate_set_totals:'tennis_sets_total', alternate_set_spreads:'tennis_game_handicap',
};
const id = (...parts) => parts.map(v=>encodeURIComponent(String(v??''))).join('|');
const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
function labelOutcome(family, out, event) {
  const side=out.name, person=out.participant, line=out.line;
  if (family==='result_1x2') return side===event.home?'1':side===event.away?'2':side.toLowerCase()==='draw'?'X':side;
  if (family==='anytime_scorer') return `${person||side} ${side==='No'?'nie strzeli':'strzeli'} gola`;
  if (family==='first_scorer'||family==='last_scorer') return `${person||side} — ${family==='first_scorer'?'pierwszy':'ostatni'} gol${side==='No'?' (nie)':''}`;
  if (side==='Over'||side==='Under') {
    const unit=family==='goals_total'?'gola':family==='corners_total'?'rożnych':family==='cards_total'?'kartek':family==='player_shots'?'strzałów':family==='player_assists'?'asyst':family==='tennis_sets_total'?'setów':'gemów';
    return `${person?person+' · ':''}${side==='Over'?'Powyżej':'Poniżej'} ${line} ${unit}`;
  }
  if(side==='Yes'||side==='No')return `${person?person+' · ':''}${side==='Yes'?'Tak':'Nie'}`;
  return `${side}${line!==undefined?` (${line>0?'+':''}${line})`:''}`;
}
// Provider-neutral input: fixture -> bookmakers -> canonical market family -> outcomes.
function normalizeFixture(input, { provider='custom', now=Date.now(), staleMs=300000 }={}) {
  if(!input||!input.id||!input.home||!input.away||!timestamp(input.start))throw new Error('Nieprawidłowy mecz dostawcy.');
  const start=timestamp(input.start), verified=['scheduled','live','completed','cancelled','suspended'].includes(input.status);
  const status=verified?input.status:Date.parse(start)>now?'scheduled':'started_unverified';
  const event={id:String(input.id),sport:input.sport||'unknown',competition:input.competition||input.sport||'',home:input.home,away:input.away,start,status,
    statusVerified:verified,provider,scores:input.scores||null,markets:[]};
  for(const book of input.bookmakers||[])for(const raw of book.markets||[]){
    if(!Object.hasOwn(marketCatalog,raw.family))continue;
    const updatedAt=timestamp(raw.updatedAt||book.updatedAt);
    const suspended=raw.suspended===true||!updatedAt||now-Date.parse(updatedAt)>staleMs||['completed','cancelled','suspended','started_unverified'].includes(status);
    const groups=new Map();
    for(const out of raw.outcomes||[]){
      if(typeof out.name!=='string'||out.line!==undefined&&!Number.isFinite(out.line))continue;
      const groupLine=raw.family.includes('handicap')?Math.abs(out.line??0):out.line;
      const marketId=id(event.id,book.id,raw.key||raw.family,raw.period||'full',groupLine,out.participant);
      const group=groups.get(marketId)||{id:marketId,family:raw.family,label:marketCatalog[raw.family],providerKey:raw.key||raw.family,
        period:raw.period||'full',line:groupLine,participant:out.participant||null,bookmaker:{id:book.id,name:book.name||book.id},updatedAt,suspended,outcomes:[]};
      const price=out.price, invalid=typeof price!=='number'||!Number.isFinite(price)||price<=1||price>10000;
      group.outcomes.push({id:id(marketId,out.name,out.line,out.participant),label:labelOutcome(raw.family,out,event),name:out.name,line:out.line,participant:out.participant||null,
        price:invalid?null:price,suspended:suspended||out.suspended===true||invalid,updatedAt});
      groups.set(marketId,group);
    }
    event.markets.push(...groups.values());
  }
  event.availableFamilies=[...new Set(event.markets.filter(m=>m.outcomes.some(o=>!o.suspended)).map(m=>m.family))];
  return event;
}
function adaptOddsEvent(raw, context={}) {
  const tennis=String(raw.sport_key).startsWith('tennis');
  const input={id:raw.id,sport:raw.sport_key,competition:raw.sport_title,home:raw.home_team,away:raw.away_team,start:raw.commence_time,status:raw.completed?'completed':raw.status,scores:raw.scores,
    bookmakers:(raw.bookmakers||[]).map(b=>({id:b.key,name:b.title,updatedAt:b.last_update,markets:(b.markets||[]).map(m=>{
      let family=providerMarkets[m.key],period='full';
      if(/^h2h_s\d+$/.test(m.key)){family='tennis_set_winner';period=m.key.slice(4)}
      if(/^h2h_s\d+_g\d+$/.test(m.key)){family='tennis_game_winner';period=m.key.slice(4)}
      if(/^(alternate_)?totals_s\d+$/.test(m.key)){family='tennis_games_total';period=m.key.split('_').at(-1)}
      if(/^spreads_s\d+$/.test(m.key)){family='tennis_game_handicap';period=m.key.split('_').at(-1)}
      if(tennis&&family==='result_1x2')family='match_winner';
      if(tennis&&family==='goals_total')family='tennis_games_total';
      if(tennis&&family==='asian_handicap')family='tennis_game_handicap';
      return {key:m.key,family,period,updatedAt:m.last_update,suspended:m.suspended,
        outcomes:(m.outcomes||[]).map(o=>({name:o.name,price:o.price,line:o.point,participant:o.description,suspended:o.suspended}))};
    })}))};
  return normalizeFixture(input,{...context,provider:'the-odds-api'});
}
function accumulator(stake,selections) {
  validateStake(stake);
  if(!Array.isArray(selections)||selections.length<1||selections.length>12)throw new Error('Wybierz 1–12 zdarzeń.');
  let combinedOdds=1;
  const exact=new Set(),semantic=new Set(),eventCounts=new Map();
  for(const s of selections){
    if(!s||typeof s.eventId!=='string'||!s.eventId||s.suspended||typeof s.price!=='number'||!Number.isFinite(s.price)||s.price<=1)throw new Error('Kurs jest zawieszony lub niedostępny.');
    if(s.id){
      const key=id(s.eventId,s.id);
      if(exact.has(key))throw new Error('Ten sam wynik został wybrany dwukrotnie.');
      exact.add(key);
    }
    if(s.family&&s.name){
      const key=id(s.eventId,s.family,s.metric,s.period||'full',s.participant,s.name,s.line);
      if(semantic.has(key))throw new Error('Ten sam wynik jest już na kuponie, także z innego źródła kursu.');
      semantic.add(key);
    }
    eventCounts.set(s.eventId,(eventCounts.get(s.eventId)||0)+1);
    combinedOdds*=s.price;
  }
  for(let i=0;i<selections.length;i++)for(let j=i+1;j<selections.length;j++){
    const a=selections[i],b=selections[j];
    if(a.eventId!==b.eventId||!a.family||a.family!==b.family||(a.period||'full')!==(b.period||'full'))continue;
    const sameSubject=(a.participant||'')===(b.participant||'')&&(a.metric||'')===(b.metric||'');
    const exclusive=['result_1x2','match_winner','btts','draw_no_bet','correct_score','tennis_set_winner','tennis_game_winner','clean_sheet','team_to_score','anytime_scorer','first_scorer','last_scorer'];
    if(sameSubject&&exclusive.includes(a.family)&&a.name!==b.name)throw new Error('Sprzeczne wyniki w tym samym rynku. Usuń jeden z typów.');
    if(['first_scorer','last_scorer'].includes(a.family)&&a.name==='Yes'&&b.name==='Yes'&&a.participant!==b.participant)throw new Error('Nie można łączyć dwóch różnych pierwszych lub ostatnich strzelców.');
    if(sameSubject&&['goals_total','team_total','corners_total','cards_total','player_shots','player_assists','tennis_games_total','tennis_sets_total'].includes(a.family)){
      const over=a.name==='Over'?a:b.name==='Over'?b:null,under=a.name==='Under'?a:b.name==='Under'?b:null;
      if(over&&under&&Number.isFinite(over.line)&&Number.isFinite(under.line)&&over.line>=under.line)throw new Error('Sprzeczne linie powyżej/poniżej. Taka kombinacja nie ma wspólnego wygrywającego zakresu.');
    }
  }
  if(!Number.isFinite(combinedOdds)||combinedOdds>1e6)throw new Error('Łączny kurs przekracza limit demo 1 000 000.');
  const sameMatchGroups=[...eventCounts].filter(([,count])=>count>1).map(([eventId,count])=>({eventId,count}));
  const estimated=sameMatchGroups.length>0;
  return {combinedOdds,potentialReturn:Math.floor(stake*combinedOdds+1e-8),stake,virtualOnly:true,
    sameMatchGroups,pricing:{method:estimated?'estimated_same_match_product':'independent_legs_product',estimated,providerCalculated:false,correlationAdjusted:false,
      explanation:estimated?'Estymata demo: iloczyn kursów pojedynczych typów. The Odds API nie wycenia tej kombinacji same-match; korelacje nie zostały uwzględnione. To nie jest oferowany przez bukmachera kurs same-game.':'Iloczyn zweryfikowanych kursów pojedynczych typów z różnych meczów; nie jest ofertą bukmachera.'}};
}
function demoFeed(now) {
  const iso=new Date(now).toISOString(),start=new Date(now+3600000).toISOString();
  const markets=[
    {key:'h2h',outcomes:[{name:'FC Barcelona',price:1.65},{name:'Draw',price:4.1},{name:'Valencia',price:5.2}]},
    {key:'alternate_totals',outcomes:[{name:'Over',point:1.5,price:1.25},{name:'Under',point:1.5,price:3.8},{name:'Over',point:2.5,price:1.8},{name:'Under',point:2.5,price:2.1}]},
    {key:'btts',outcomes:[{name:'Yes',price:1.85},{name:'No',price:1.95}]},
    {key:'double_chance',outcomes:[{name:'1X',price:1.15},{name:'X2',price:2.5},{name:'12',price:1.2}]},
    {key:'draw_no_bet',outcomes:[{name:'FC Barcelona',price:1.3},{name:'Valencia',price:3.2}]},
    {key:'spreads',outcomes:[{name:'FC Barcelona',point:-1,price:1.9},{name:'Valencia',point:1,price:1.9}]},
    {key:'correct_score',outcomes:[{name:'2:0',price:7.5},{name:'2:1',price:8.5}]},
    {key:'player_goal_scorer_anytime',outcomes:[{name:'Yes',description:'Raphinha',price:2.6}]},
    {key:'player_first_goal_scorer',outcomes:[{name:'Yes',description:'Raphinha',price:6}]},
    {key:'player_last_goal_scorer',outcomes:[{name:'Yes',description:'Raphinha',price:6.5}]},
    {key:'player_shots',outcomes:[{name:'Over',description:'Raphinha',point:2.5,price:1.8},{name:'Under',description:'Raphinha',point:2.5,price:2}]},
    {key:'player_assists',outcomes:[{name:'Over',description:'Raphinha',point:.5,price:3.5}]},
    ...['corners','cards'].map((kind)=>({key:`alternate_totals_${kind}`,outcomes:[{name:'Over',point:kind==='cards'?4.5:9.5,price:1.9},{name:'Under',point:kind==='cards'?4.5:9.5,price:1.9}]})),
  ].map(m=>({...m,last_update:iso}));
  const raw=[{id:'demo-barca',sport_key:'soccer_spain_la_liga',sport_title:'DEMO · Piłka nożna',home_team:'FC Barcelona',away_team:'Valencia',commence_time:start,
    bookmakers:[{key:'demo-house',title:'Fikcyjne kursy demo',markets}]},
    {id:'demo-tennis',sport_key:'tennis_demo',sport_title:'DEMO · Tenis',home_team:'Zawodnik A',away_team:'Zawodnik B',commence_time:start,
      bookmakers:[{key:'demo-house',title:'Fikcyjne kursy demo',markets:[{key:'h2h',last_update:iso,outcomes:[{name:'Zawodnik A',price:1.8},{name:'Zawodnik B',price:2.1}]},{key:'h2h_s1',last_update:iso,outcomes:[{name:'Zawodnik A',price:1.9},{name:'Zawodnik B',price:1.95}]},{key:'totals_s1',last_update:iso,outcomes:[{name:'Over',point:9.5,price:1.8},{name:'Under',point:9.5,price:2}]}]}]}];
  const events=raw.map(r=>({...adaptOddsEvent(r,{now}),provider:'demo'}));
  return {provider:'demo',source:'demo',fetchedAt:iso,message:'Brak ODDS_API_KEY — fikcyjne mecze i kursy demonstracyjne, nie transmisja live.',events};
}
function createOddsProvider({env=process.env,fetchImpl=fetch,now=Date.now}={}) {
  // Keep injected test transports single-call deterministic; production uses
  // the broader configured league list from .env.
  const defaultSports=fetchImpl===fetch?'soccer_epl,soccer_spain_la_liga,soccer_uefa_champs_league':'soccer_spain_la_liga';
  const key=env.ODDS_API_KEY, sports=(env.ODDS_API_SPORTS||defaultSports).split(',').filter(s=>/^[a-z0-9_]+$/.test(s)).slice(0,6);
  const regions=env.ODDS_API_REGIONS||'eu,us';
  const staleMs=Math.max(1000,Number(env.ODDS_API_STALE_MS)||300000), ttl=Math.max(1000,Number(env.ODDS_API_CACHE_MS)||60000);
  let cache=null,loadedAt=0,pending=null;
  async function api(path,markets){
    const url=new URL(`https://api.the-odds-api.com/v4/sports/${path}`);
    url.searchParams.set('regions',regions);url.searchParams.set('markets',markets);url.searchParams.set('oddsFormat','decimal');url.searchParams.set('dateFormat','iso');
    const response=await fetchImpl(url.toString(),{headers:{'x-api-key':key},signal:AbortSignal.timeout(10000)});
    if(!response.ok){const error=new Error('Dostawca kursów niedostępny.');error.httpStatus=response.status;throw error}
    return response.json();
  }
  async function load(){
    if(cache&&now()-loadedAt<ttl)return cache;
    if(pending)return pending;
    pending=(async()=>{
      if(!key){cache={...demoFeed(now()),staleAfterMs:staleMs};loadedAt=now();return cache}
      try{
        const responses=await Promise.allSettled(sports.map(s=>api(`${s}/odds`,'h2h,totals,spreads')));
        const arrays=responses.filter(r=>r.status==='fulfilled'&&Array.isArray(r.value)).map(r=>r.value);
        const events=arrays.flat().map(raw=>adaptOddsEvent(raw,{now:now(),staleMs}));
        if(!events.length){
          const failure=responses.find(r=>r.status==='rejected');
          throw (failure&&failure.reason) || new Error('No live fixtures');
        }
        cache={provider:'the-odds-api',source:'live',fetchedAt:new Date(now()).toISOString(),message:'Kursy od The Odds API. Status rozpoczęcia bez potwierdzonego wyniku oznaczony osobno.',events};
      }catch(error){
        const providerStatus=Number.isInteger(error.httpStatus)?`HTTP_${error.httpStatus}`:'NETWORK_OR_SCHEMA_ERROR';
        cache={...demoFeed(now()),targetProvider:'the-odds-api',providerStatus,message:`The Odds API niedostępne (${providerStatus}). Pokazujemy wyłącznie fikcyjny katalog DEMO, bez wyników live.`};
      }
      cache.staleAfterMs=staleMs;loadedAt=now();return cache;
    })();
    try{return await pending}finally{pending=null}
  }
  async function event(eventId){
    const feed=await load(),base=feed.events.find(e=>e.id===eventId);
    if(!base)throw new Error('Mecz niedostępny.');
    if(feed.source==='demo')return {source:feed.source,provider:feed.provider,fetchedAt:feed.fetchedAt,event:base};
    try{
      const markets=env.ODDS_API_EVENT_MARKETS||(base.sport.startsWith('tennis')?'h2h,h2h_s1,totals_s1,alternate_set_totals':'h2h,totals,spreads,alternate_totals,btts,draw_no_bet,double_chance,correct_score,player_goal_scorer_anytime,player_first_goal_scorer,player_last_goal_scorer,player_shots,player_assists,alternate_totals_corners,alternate_totals_cards');
      const raw=await api(`${encodeURIComponent(base.sport)}/events/${encodeURIComponent(eventId)}/odds`,markets);
      const enriched=adaptOddsEvent(raw,{now:now(),staleMs});
      cache.events=cache.events.map(e=>e.id===eventId?enriched:e);
      return {source:'live',provider:feed.provider,fetchedAt:new Date(now()).toISOString(),event:enriched};
    }catch{throw new Error('Dodatkowe rynki niedostępne u dostawcy. Nie utworzono zastępczych kursów.')}
  }
  async function quote(body){
    if(!body||Object.keys(body).some(k=>!['stake','selections'].includes(k)))throw new Error('Nieprawidłowy kupon.');
    if(!Array.isArray(body.selections)||body.selections.length<1||body.selections.length>12)throw new Error('Wybierz 1–12 zdarzeń.');
    const feed=await load();
    if(feed.source==='unavailable')throw new Error('Kursy niedostępne.');
    const selections=body.selections.map(pick=>{
      if(!pick||typeof pick!=='object'||Array.isArray(pick)||Object.keys(pick).some(k=>!['id','eventId','price'].includes(k))||typeof pick.id!=='string'||typeof pick.eventId!=='string')throw new Error('Nieprawidłowy typ na kuponie.');
      const fixture=feed.events.find(e=>e.id===pick.eventId);
      const market=fixture?.markets.find(m=>m.outcomes.some(o=>o.id===pick.id));
      const outcome=market?.outcomes.find(o=>o.id===pick.id);
      if(!outcome||outcome.suspended||!outcome.updatedAt||now()-Date.parse(outcome.updatedAt)>staleMs||Date.parse(fixture.start)<=now()&&fixture.status!=='live')throw new Error('Typ zniknął, rozpoczął się lub został zawieszony. Odśwież kursy.');
      if(pick.price!==outcome.price)throw new Error('Kurs zmienił się. Usuń typ i wybierz aktualny kurs.');
      return {...outcome,eventId:fixture.id,event:`${fixture.home} — ${fixture.away}`,market:market.label,marketId:market.id,family:market.family,metric:market.providerKey==='player_shots_on_target'?'shots_on_target':market.family,period:market.period,bookmaker:market.bookmaker};
    });
    const result=accumulator(body.stake,selections);
    return {...result,selections,source:feed.source,quoteSource:result.pricing.estimated?'demo-estimate':feed.source,provider:feed.provider,fetchedAt:feed.fetchedAt,quoteId:crypto.randomUUID()};
  }
  return {load,event,quote};
}
module.exports={marketCatalog,normalizeFixture,adaptOddsEvent,accumulator,demoFeed,createOddsProvider};

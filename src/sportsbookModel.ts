export type Outcome = { id:string; label:string; price:number|null; suspended:boolean; updatedAt:string|null }
export type Market = { id:string; family:string; label:string; period:string; providerKey?:string; line?:number; participant?:string|null; bookmaker:{id:string;name:string}; updatedAt:string|null; suspended:boolean; outcomes:Outcome[] }
export type Fixture = { id:string; sport:string; competition:string; home:string; away:string; start:string; status:string; markets:Market[]; availableFamilies:string[] }
export type Feed = { source:'live'|'demo'|'unavailable';provider:string;fetchedAt:string;message:string;providerStatus?:string;staleAfterMs?:number;events:Fixture[] }
export type Pick = { id:string;eventId:string;event:string;label:string;market:string;price:number;suspended:boolean;bookmaker:string }
export type Pricing = { method:string;estimated:boolean;providerCalculated:boolean;correlationAdjusted:boolean;explanation:string }
export type Quote = { combinedOdds:number;potentialReturn:number;stake:number;source:string;quoteSource?:string;pricing?:Pricing;id?:string;createdAt?:string;coinsDebited?:number }
export const marketTabs = [
  {id:'popular',label:'Popularne',families:['result_1x2','match_winner','goals_total','btts','anytime_scorer','tennis_set_winner','tennis_games_total']},
  {id:'result',label:'Wynik',families:['result_1x2','match_winner','double_chance','draw_no_bet','asian_handicap','european_handicap','tennis_set_winner','tennis_game_winner','tennis_game_handicap']},
  {id:'goals',label:'Gole',families:['goals_total','team_total','btts','correct_score','team_to_score','clean_sheet','tennis_games_total','tennis_sets_total']},
  {id:'players',label:'Gracze',families:['anytime_scorer','first_scorer','last_scorer','player_shots','player_assists']},
  {id:'corners',label:'Rogi',families:['corners_total']},
  {id:'cards',label:'Kartki',families:['cards_total']},
  {id:'special',label:'Specjalne',families:['correct_score','clean_sheet','team_to_score','double_chance','draw_no_bet']},
] as const
export type MarketTab = typeof marketTabs[number]['id']
export const statuses:Record<string,string>={scheduled:'Nadchodzący',live:'Na żywo · potwierdzony',started_unverified:'Rozpoczęty · status niepotwierdzony',completed:'Zakończony',suspended:'Zawieszony',cancelled:'Odwołany'}
export function countLabel(count:number,one:string,few:string,many:string){const last=count%10,teen=count%100;return `${count} ${count===1?one:last>=2&&last<=4&&(teen<12||teen>14)?few:many}`}
export function sportKey(sport:string){return sport.startsWith('soccer')?'soccer':sport.startsWith('tennis')?'tennis':sport.split('_')[0]}
export function sportLabel(sport:string){return ({soccer:'Piłka nożna',tennis:'Tenis',basketball:'Koszykówka',icehockey:'Hokej',americanfootball:'Futbol amerykański'} as Record<string,string>)[sportKey(sport)]||sportKey(sport)}
export type Filters = {query:string;sport:string;league:string;status:'all'|'live'|'upcoming'}
export function filterFixtures(events:Fixture[],filters:Filters,now=Date.now()){
  const q=filters.query.trim().toLocaleLowerCase('pl')
  return events.filter(e=>(filters.sport==='all'||sportKey(e.sport)===filters.sport)&&(filters.league==='all'||e.sport===filters.league)&&
    (filters.status==='all'||filters.status==='live'&&e.status==='live'||filters.status==='upcoming'&&e.status==='scheduled'&&Date.parse(e.start)>now)&&
    (!q||`${e.home} ${e.away} ${e.competition}`.toLocaleLowerCase('pl').includes(q)))
    .sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)||a.id.localeCompare(b.id))
}
export function togglePick(picks:Pick[],pick:Pick){
  if(picks.some(p=>p.id===pick.id&&p.eventId===pick.eventId))return picks.filter(p=>p.id!==pick.id||p.eventId!==pick.eventId)
  if(picks.length>=12)throw new Error('Maksymalnie 12 typów na kuponie, łącznie ze wszystkimi typami z jednego meczu.')
  return [...picks,pick]
}
export function groupPicks(picks:Pick[]){
  const groups=new Map<string,{eventId:string;event:string;picks:Pick[]}>()
  for(const pick of picks){const group=groups.get(pick.eventId)||{eventId:pick.eventId,event:pick.event,picks:[]};group.picks.push(pick);groups.set(pick.eventId,group)}
  return [...groups.values()]
}
export function visibleMarkets(fixture:Fixture,tab:MarketTab,book:string){
  const families:readonly string[]=marketTabs.find(t=>t.id===tab)!.families
  let markets=fixture.markets.filter(m=>families.includes(m.family))
  if(book==='auto'){
    const first=markets.find(m=>m.outcomes.some(o=>!o.suspended))?.bookmaker.id||markets[0]?.bookmaker.id
    markets=markets.filter(m=>m.bookmaker.id===first)
  }else if(book!=='all')markets=markets.filter(m=>m.bookmaker.id===book)
  return markets
}
export function groupMarkets(markets:Market[]){
  const groups=new Map<string,{id:string;label:string;markets:Market[]}>()
  for(const m of markets){const key=`${m.family}:${m.period}`,group=groups.get(key)||{id:key,label:`${m.label}${m.period!=='full'?` · ${m.period}`:''}`,markets:[]};group.markets.push(m);groups.set(key,group)}
  return [...groups.values()]
}
export function outcomeAvailable(fixture:Fixture,outcome:Outcome,now=Date.now(),staleMs=300000){
  return !outcome.suspended&&typeof outcome.price==='number'&&Number.isFinite(outcome.price)&&outcome.price>1&&
    !!outcome.updatedAt&&Number.isFinite(Date.parse(outcome.updatedAt))&&now-Date.parse(outcome.updatedAt)<=staleMs&&
    (fixture.status==='live'||fixture.status==='scheduled'&&Date.parse(fixture.start)>now)
}

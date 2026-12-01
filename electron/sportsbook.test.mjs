import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import sportsbook from './sportsbook.cjs';
import server from './server.cjs';
const { normalizeFixture,adaptOddsEvent,marketCatalog,accumulator,createOddsProvider,demoFeed }=sportsbook;
const now=Date.parse('2026-11-13T14:00:00Z'),stamp=new Date(now).toISOString(),future=new Date(now+3600000).toISOString();
const fixture=(markets=[{key:'h2h',outcomes:[{name:'Home',price:2},{name:'Draw',price:3},{name:'Away',price:4}]}])=>({
  id:'fixture-1',sport_key:'soccer_test',home_team:'Home',away_team:'Away',commence_time:future,
  bookmakers:[{key:'book-1',title:'Test book',markets:markets.map(m=>({last_update:stamp,...m}))}],
});
const openServers=[],directories=[];
async function open(options={}) {
  const instance=await server.startApi({port:0,dbPath:':memory:',oddsProvider:createOddsProvider({env:{},now:()=>now}),...options});
  openServers.push(instance);
  const base=`http://127.0.0.1:${instance.address().port}`;
  return {instance,get:route=>fetch(base+route).then(r=>r.json()),post:async(route,body)=>{
    const response=await fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    return {status:response.status,data:await response.json()};
  }};
}
async function close(instance){await new Promise(resolve=>{instance.close(resolve);instance.closeAllConnections()})}
afterEach(async()=>{for(const instance of openServers.splice(0))if(instance.listening)await close(instance);for(const dir of directories.splice(0))fs.rmSync(dir,{recursive:true})});
describe('provider-neutral market normalization',()=>{
  it('normalizes 1X2 with stable IDs independent of changing prices',()=>{
    const raw=fixture(),event=adaptOddsEvent(raw,{now});
    expect(event).toMatchObject({id:'fixture-1',status:'scheduled',provider:'the-odds-api',scores:null});
    expect(event.markets[0].outcomes.map(o=>o.label)).toEqual(['1','X','2']);
    raw.bookmakers[0].markets[0].outcomes[0].price=2.2;
    expect(adaptOddsEvent(raw,{now}).markets[0].outcomes[0].id).toBe(event.markets[0].outcomes[0].id);
    expect(event.markets[0].bookmaker).toEqual({id:'book-1',name:'Test book'});
  });
  it('retains supplied 1.5-goal lines and BTTS but does not invent missing markets',()=>{
    const event=adaptOddsEvent(fixture([{key:'alternate_totals',outcomes:[{name:'Over',point:1.5,price:1.3},{name:'Under',point:1.5,price:3.4}]},{key:'btts',outcomes:[{name:'Yes',price:1.9},{name:'No',price:2}]}]),{now});
    expect(event.markets[0].outcomes.map(o=>o.label)).toEqual(['Powyżej 1.5 gola','Poniżej 1.5 gola']);
    expect(event.availableFamilies).toEqual(['goals_total','btts']);
    expect(adaptOddsEvent(fixture(),{now}).availableFamilies).not.toContain('btts');
    expect(event.availableFamilies).not.toContain('anytime_scorer');
  });
  it.each([
    ['double_chance','double_chance'],['draw_no_bet','draw_no_bet'],['spreads','asian_handicap'],['spreads_3_way','european_handicap'],
    ['correct_score','correct_score'],['team_totals','team_total'],['clean_sheet','clean_sheet'],['team_to_score','team_to_score'],
    ['alternate_totals_corners','corners_total'],['alternate_totals_cards','cards_total'],['player_shots','player_shots'],['player_assists','player_assists'],
    ['player_first_goal_scorer','first_scorer'],['player_last_goal_scorer','last_scorer'],
  ])('maps %s to stable family %s only if supplied',(key,family)=>{
    expect(adaptOddsEvent(fixture([{key,outcomes:[{name:'Yes',price:2}]}]),{now}).markets[0].family).toBe(family);
  });
  it('normalizes player identity and Polish anytime labels',()=>{
    const event=adaptOddsEvent(fixture([{key:'player_goal_scorer_anytime',outcomes:[{name:'Yes',description:'Raphinha',price:2.6}]}]),{now});
    expect(event.markets[0].outcomes[0]).toMatchObject({label:'Raphinha strzeli gola',participant:'Raphinha',price:2.6});
  });
  it('preserves different bookmakers rather than silently selecting best odds',()=>{
    const raw=fixture();raw.bookmakers.push({...raw.bookmakers[0],key:'book-2',title:'Another book'});
    const result=adaptOddsEvent(raw,{now});
    expect(result.markets).toHaveLength(2);expect(result.markets[0].id).not.toBe(result.markets[1].id);
  });
  it('supports tennis winner, set and game markets without a soccer draw',()=>{
    const raw=fixture([{key:'h2h',outcomes:[{name:'Home',price:2}]},{key:'h2h_s1',outcomes:[{name:'Home',price:2}]},{key:'h2h_s1_g1',outcomes:[{name:'Home',price:2}]},{key:'totals_s1',outcomes:[{name:'Over',point:9.5,price:2}]}]);
    raw.sport_key='tennis_test';
    expect(adaptOddsEvent(raw,{now}).availableFamilies).toEqual(['match_winner','tennis_set_winner','tennis_game_winner','tennis_games_total']);
  });
  it('accepts a different provider through canonical fixtures',()=>{
    const event=normalizeFixture({id:'other',home:'A',away:'B',start:future,bookmakers:[{id:'b',updatedAt:stamp,markets:[{family:'btts',outcomes:[{name:'Yes',price:2}]}]}]},{provider:'another-provider',now});
    expect(event.provider).toBe('another-provider');expect(event.markets[0].label).toBe(marketCatalog.btts);
  });
  it('suspends stale, missing-timestamp, explicitly suspended and invalid odds',()=>{
    const raw=fixture([{key:'h2h',last_update:new Date(now-600000).toISOString(),outcomes:[{name:'Home',price:2}]}]);
    expect(adaptOddsEvent(raw,{now}).markets[0].outcomes[0].suspended).toBe(true);
    const invalid=adaptOddsEvent(fixture([{key:'h2h',outcomes:[{name:'Home',price:NaN},{name:'Away',price:1},{name:'Draw',price:3,suspended:true}]}]),{now});
    expect(invalid.availableFamilies).toEqual([]);expect(invalid.markets[0].outcomes.every(o=>o.suspended)).toBe(true);
    raw.bookmakers[0].markets[0].last_update=undefined;
    expect(adaptOddsEvent(raw,{now}).availableFamilies).toEqual([]);
  });
  it('does not fabricate live scores or status from elapsed start time',()=>{
    const raw=fixture();raw.commence_time=new Date(now-10000).toISOString();
    expect(adaptOddsEvent(raw,{now})).toMatchObject({status:'started_unverified',statusVerified:false,scores:null,availableFamilies:[]});
    raw.completed=true;expect(adaptOddsEvent(raw,{now}).status).toBe('completed');
  });
  it('ignores unsupported markets and rejects malformed fixtures',()=>{
    expect(adaptOddsEvent(fixture([{key:'h2h_lay',outcomes:[{name:'Home',price:2}]}]),{now}).markets).toEqual([]);
    expect(()=>adaptOddsEvent({},{now})).toThrow();
  });
});
describe('accumulator safety and provider fallback',()=>{
  it('multiplies odds and floors gross virtual returns',()=>{
    expect(accumulator(100,[{eventId:'a',price:1.5},{eventId:'b',price:2.2}])).toMatchObject({potentialReturn:330,virtualOnly:true});
    expect(accumulator(11,[{eventId:'a',price:1.95}]).potentialReturn).toBe(21);
  });
  it('rejects exact duplicates, suspended prices, invalid stakes and excessive combined odds',()=>{
    expect(()=>accumulator(100,[{eventId:'a',id:'same',price:2},{eventId:'a',id:'same',price:2}])).toThrow('dwukrotnie');
    expect(()=>accumulator(100,[{eventId:'a',price:2,suspended:true}])).toThrow();
    expect(()=>accumulator(100,[{eventId:'a',price:Infinity}])).toThrow();
    expect(()=>accumulator(9,[{eventId:'a',price:2}])).toThrow();
    expect(()=>accumulator(100,[{eventId:'a',price:1e4},{eventId:'b',price:1e4}])).toThrow();
  });
  it('allows distinct same-match legs only as explicitly unadjusted demo estimates',()=>{
    const result=accumulator(100,[{eventId:'a',id:'home',price:2},{eventId:'a',id:'goals',price:1.5}]);
    expect(result).toMatchObject({combinedOdds:3,potentialReturn:300,sameMatchGroups:[{eventId:'a',count:2}],
      pricing:{method:'estimated_same_match_product',estimated:true,providerCalculated:false,correlationAdjusted:false}});
    expect(result.pricing.explanation).toContain('korelacje nie zostały uwzględnione');
  });
  it('keeps ordinary multi-match accumulator math compatible',()=>{
    expect(accumulator(100,[{eventId:'a',price:2},{eventId:'b',price:1.5}])).toMatchObject({
      combinedOdds:3,potentialReturn:300,sameMatchGroups:[],pricing:{method:'independent_legs_product',estimated:false,providerCalculated:false}});
  });
  it('rejects obvious mutually exclusive outcomes and conflicting total lines',()=>{
    const base={eventId:'a',family:'result_1x2',period:'full',price:2};
    expect(()=>accumulator(100,[{...base,id:'home',name:'Home'},{...base,id:'away',name:'Away'}])).toThrow('Sprzeczne');
    expect(()=>accumulator(100,[{...base,family:'btts',id:'yes',name:'Yes'},{...base,family:'btts',id:'no',name:'No'}])).toThrow('Sprzeczne');
    expect(()=>accumulator(100,[{...base,family:'goals_total',id:'over',name:'Over',line:2.5},{...base,family:'goals_total',id:'under',name:'Under',line:1.5}])).toThrow('Sprzeczne linie');
    expect(accumulator(100,[{...base,family:'goals_total',id:'over',name:'Over',line:1.5},{...base,family:'goals_total',id:'under',name:'Under',line:2.5}]).pricing.estimated).toBe(true);
  });
  it('does not multiply identical logical selections from different bookmakers',()=>{
    const base={eventId:'a',family:'goals_total',name:'Over',line:1.5,price:1.5};
    expect(()=>accumulator(100,[{...base,id:'book1'},{...base,id:'book2'}])).toThrow('innego źródła');
  });
  it('limits all legs, including repeated fixtures, to twelve selections',()=>{
    const legs=Array.from({length:13},(_,i)=>({id:`o${i}`,eventId:'a',price:1.1}));
    expect(()=>accumulator(100,legs)).toThrow('1–12');
    expect(accumulator(100,legs.slice(0,12)).sameMatchGroups).toEqual([{eventId:'a',count:12}]);
  });
  it('uses a clearly labeled demo without any network call if no key exists',async()=>{
    const fetchImpl=vi.fn();const feed=await createOddsProvider({env:{},fetchImpl,now:()=>now}).load();
    expect(fetchImpl).not.toHaveBeenCalled();expect(feed.source).toBe('demo');expect(feed.message).toContain('Brak ODDS_API_KEY');
    expect(feed.events.every(e=>e.provider==='demo'&&e.scores===null)).toBe(true);
  });
  it('keeps credentials server-side in a header and caches concurrent reads',async()=>{
    const credential=crypto.randomUUID();
    const fetchImpl=vi.fn(async(url,options)=>{expect(url).not.toContain(credential);expect(options.headers['x-api-key']).toBe(credential);return {ok:true,json:async()=>[fixture()]}});
    const provider=createOddsProvider({env:{ODDS_API_KEY:credential},fetchImpl,now:()=>now});
    const [a,b]=await Promise.all([provider.load(),provider.load()]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);expect(a).toEqual(b);expect(a.source).toBe('live');
    expect(JSON.stringify(a)).not.toContain(credential);
  });
  it.each([401,429,500])('falls back explicitly to DEMO on HTTP %i without exposing provider bodies',async(status)=>{
    const feed=await createOddsProvider({env:{ODDS_API_KEY:crypto.randomUUID()},now:()=>now,fetchImpl:async()=>({ok:false,status})}).load();
    expect(feed.source).toBe('demo');expect(feed.providerStatus).toBe(`HTTP_${status}`);expect(feed.message).toContain('DEMO');
    expect(feed.events.some(e=>e.provider==='the-odds-api')).toBe(false);
  });
  it('labels network failure as demo rather than inventing a live result',async()=>{
    const feed=await createOddsProvider({env:{ODDS_API_KEY:crypto.randomUUID()},now:()=>now,fetchImpl:async()=>{throw new Error('no network')}}).load();
    expect(feed.source).toBe('demo');expect(feed.providerStatus).toBe('NETWORK_OR_SCHEMA_ERROR');expect(feed.events.every(e=>!e.scores)).toBe(true);
  });
  it('quotes server-known odds, rejecting changed, unknown and duplicate exact outcomes',async()=>{
    const provider=createOddsProvider({env:{},now:()=>now}),feed=await provider.load();
    const pick=e=>({id:e.markets[0].outcomes[0].id,eventId:e.id,price:e.markets[0].outcomes[0].price});
    expect((await provider.quote({stake:100,selections:feed.events.map(pick)})).potentialReturn).toBe(297);
    const selection=pick(feed.events[0]);
    await expect(provider.quote({stake:100,selections:[{...selection,price:999}]})).rejects.toThrow('Kurs zmienił');
    await expect(provider.quote({stake:100,selections:[{...selection,id:'invented'}]})).rejects.toThrow();
    await expect(provider.quote({stake:100,selections:[selection,selection]})).rejects.toThrow();
    await expect(provider.quote({stake:100,selections:[null]})).rejects.toThrow('Nieprawidłowy');
  });
  it('quotes same-fixture goals, result and scorer selections without changing individual prices',async()=>{
    const provider=createOddsProvider({env:{},now:()=>now}),feed=await provider.load(),event=feed.events[0];
    const choose=(family,name,line)=>{
      const market=event.markets.find(m=>m.family===family&&(line===undefined||m.line===line));
      const o=market.outcomes.find(o=>o.name===name);
      return {id:o.id,eventId:event.id,price:o.price};
    };
    const selections=[choose('result_1x2','FC Barcelona'),choose('goals_total','Over',1.5),choose('anytime_scorer','Yes')];
    const result=await provider.quote({stake:100,selections});
    expect(result.quoteSource).toBe('demo-estimate');expect(result.pricing.estimated).toBe(true);
    expect(result.selections.map(o=>o.price)).toEqual(selections.map(o=>o.price));
    expect(result.sameMatchGroups).toEqual([{eventId:event.id,count:3}]);
    await expect(provider.quote({stake:100,selections:[selections[0],selections[0]]})).rejects.toThrow('dwukrotnie');
    await expect(provider.quote({stake:100,selections:[choose('result_1x2','FC Barcelona'),choose('result_1x2','Valencia')]})).rejects.toThrow('Sprzeczne');
  });
  it('distinguishes live leg source from estimated same-game pricing in live-provider quotes',async()=>{
    const raw=fixture([{key:'h2h',outcomes:[{name:'Home',price:2}]},{key:'btts',outcomes:[{name:'Yes',price:1.9}]}]);
    const provider=createOddsProvider({env:{ODDS_API_KEY:crypto.randomUUID()},now:()=>now,fetchImpl:async()=>({ok:true,json:async()=>[raw]})});
    const feed=await provider.load(),event=feed.events[0];
    const selections=event.markets.map(m=>({id:m.outcomes[0].id,eventId:event.id,price:m.outcomes[0].price}));
    const quote=await provider.quote({stake:100,selections});
    expect(quote).toMatchObject({source:'live',provider:'the-odds-api',quoteSource:'demo-estimate',combinedOdds:3.8,potentialReturn:380,
      pricing:{estimated:true,providerCalculated:false,correlationAdjusted:false}});
    expect(quote.selections.map(o=>o.price)).toEqual([2,1.9]);
  });
  it('still rejects suspended selections within a same-match combination',async()=>{
    const raw=fixture([{key:'h2h',outcomes:[{name:'Home',price:2}]},{key:'btts',outcomes:[{name:'Yes',price:1.9,suspended:true}]}]);
    const provider=createOddsProvider({env:{ODDS_API_KEY:crypto.randomUUID()},now:()=>now,fetchImpl:async()=>({ok:true,json:async()=>[raw]})});
    const feed=await provider.load(),event=feed.events[0];
    await expect(provider.quote({stake:100,selections:event.markets.map(m=>({id:m.outcomes[0].id,eventId:event.id,price:m.outcomes[0].price}))})).rejects.toThrow('zawieszony');
  });
  it('does not mistake total player shots and shots on target for identical outcomes',async()=>{
    const raw=fixture(['player_shots','player_shots_on_target'].map(key=>({key,outcomes:[{name:'Over',description:'Player',point:2.5,price:2}]})));
    const provider=createOddsProvider({env:{ODDS_API_KEY:crypto.randomUUID()},now:()=>now,fetchImpl:async()=>({ok:true,json:async()=>[raw]})});
    const feed=await provider.load(),event=feed.events[0];
    const quote=await provider.quote({stake:100,selections:event.markets.map(m=>({id:m.outcomes[0].id,eventId:event.id,price:m.outcomes[0].price}))});
    expect(quote.selections).toHaveLength(2);expect(quote.pricing.estimated).toBe(true);
  });
});
describe('sportsbook API preserves Coins and casino persistence',()=>{
  it('settles a stacked roulette map against one number while preserving the legacy choice route',async()=>{
    const api=await open({randomInt:()=>1});
    const response=await api.post('/api/games/roulette/play',{stake:300,options:{betMap:{'split:1,2':100,'street:1,2,3':50,'corner:1,2,4,5':50,red:100}}});
    expect(response.status).toBe(200);expect(response.data.win).toBe(3050);
    expect(response.data.details.bets.map(b=>b.win)).toEqual([1800,600,450,200]);
    expect((await api.get('/api/profile')).coins).toBe(12750);
    expect((await api.post('/api/games/roulette/play',{stake:10,options:{choice:'red'}})).data.win).toBe(20);
  });
  it('rejects forged roulette maps and does not mutate accounting',async()=>{
    const api=await open({randomInt:()=>1});
    for(const betMap of [null,[],{'split:3,4':10},{'corner:1,2,4,9':10},{red:-10},{red:10.5},{'split:2,1':10},{red:10,black:10},{'red:1':10}]){
      expect((await api.post('/api/games/roulette/play',{stake:10,options:{betMap}})).status).toBe(400);
    }
    expect((await api.get('/api/profile')).coins).toBe(10000);expect(await api.get('/api/rounds')).toEqual([]);
  });
  it('saves validated simulations, never debits balance, persists and clears on confirmed reset',async()=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'casino-sports-'));directories.push(dir);const dbPath=path.join(dir,'test.sqlite');
    const api=await open({dbPath}),feed=await api.get('/api/sportsbook/events');
    const event=feed.events[0],outcome=event.markets[0].outcomes[0];
    const body={stake:100,selections:[{id:outcome.id,eventId:event.id,price:outcome.price}]};
    const response=await api.post('/api/sportsbook/slips',body);
    expect(response.status).toBe(200);expect(response.data).toMatchObject({status:'simulation',coinsDebited:0,virtualOnly:true});
    expect((await api.get('/api/profile')).coins).toBe(10000);expect(await api.get('/api/rounds')).toEqual([]);
    await close(api.instance);const restored=await open({dbPath});
    expect(await restored.get('/api/sportsbook/slips')).toHaveLength(1);
    await restored.post('/api/demo/reset',{});
    expect(await restored.get('/api/sportsbook/slips')).toEqual([]);expect((await restored.get('/api/profile')).coins).toBe(10000);
  });
  it('rejects malformed virtual slips without consuming Coins or adding rounds',async()=>{
    const api=await open();
    expect((await api.post('/api/sportsbook/quote',{stake:100,selections:[{id:'fake',eventId:'fake',price:2}]})).status).toBe(400);
    expect((await api.get('/api/profile')).coins).toBe(10000);expect(await api.get('/api/sportsbook/slips')).toEqual([]);
  });
  it('persists same-match quote explanations and source metadata without debiting Coins',async()=>{
    const api=await open(),feed=await api.get('/api/sportsbook/events'),event=feed.events[0];
    const resultMarket=event.markets.find(m=>m.family==='result_1x2'),btts=event.markets.find(m=>m.family==='btts');
    const selections=[resultMarket.outcomes[0],btts.outcomes[0]].map(o=>({id:o.id,eventId:event.id,price:o.price}));
    const result=await api.post('/api/sportsbook/slips',{stake:100,selections});
    expect(result.status).toBe(200);expect(result.data).toMatchObject({coinsDebited:0,quoteSource:'demo-estimate',pricing:{estimated:true,providerCalculated:false}});
    const saved=await api.get('/api/sportsbook/slips');
    expect(saved[0].sameMatchGroups).toEqual([{eventId:event.id,count:2}]);
    expect(saved[0].pricing.explanation).toContain('korelacje');
    expect((await api.get('/api/profile')).coins).toBe(10000);
  });
});

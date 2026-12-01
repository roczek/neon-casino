import { describe,expect,it } from 'vitest'
import { countLabel,filterFixtures,groupMarkets,groupPicks,marketTabs,outcomeAvailable,sportKey,sportLabel,togglePick,visibleMarkets,type Fixture,type Market,type Pick } from './sportsbookModel'
const now=Date.parse('2026-11-13T12:00:00Z'),stamp=new Date(now).toISOString(),future=new Date(now+3600000).toISOString()
const outcome={id:'home',label:'1',price:2,suspended:false,updatedAt:stamp}
const market=(family='result_1x2',book='a',id=family):Market=>({id,family,label:family,period:'full',bookmaker:{id:book,name:book},suspended:false,updatedAt:stamp,outcomes:[{...outcome,id:`${id}-${book}`} ]})
const fixture=(id:string,sport='soccer_test',status='scheduled'):Fixture=>({id,sport,competition:sport==='soccer_test'?'Liga Polska':'ATP',home:'Barcelona',away:'Valencia',start:future,status,markets:[market()],availableFamilies:['result_1x2']})
const pick=(id:string,eventId='event-1'):Pick=>({id,eventId,event:eventId,label:id,market:'Wynik',price:2,suspended:false,bookmaker:'a'})
describe('same-match slip state',()=>{
  it('appends selections from the same fixture instead of replacing earlier legs',()=>{
    let picks=togglePick([],pick('home'))
    picks=togglePick(picks,pick('goals'))
    picks=togglePick(picks,pick('scorer'))
    expect(picks.map(p=>p.id)).toEqual(['home','goals','scorer'])
    expect(groupPicks(picks)).toEqual([{eventId:'event-1',event:'event-1',picks}])
  })
  it('toggles only the exact repeated outcome off and preserves other same-match legs',()=>{
    const picks=[pick('home'),pick('goals'),pick('other','event-2')]
    expect(togglePick(picks,pick('home')).map(p=>p.id)).toEqual(['goals','other'])
  })
  it('groups same-match and multi-match selections without changing prices or order',()=>{
    const picks=[pick('home'),pick('away','event-2'),{...pick('goals'),price:1.5}]
    const groups=groupPicks(picks)
    expect(groups.map(g=>g.picks.length)).toEqual([2,1])
    expect(groups[0].picks.map(p=>p.price)).toEqual([2,1.5])
  })
  it('enforces a twelve-leg limit, including same-match picks, but permits toggling off at the limit',()=>{
    const picks=Array.from({length:12},(_,i)=>pick(`pick-${i}`))
    expect(()=>togglePick(picks,pick('new'))).toThrow('12 typów')
    expect(togglePick(picks,pick('pick-0'))).toHaveLength(11)
  })
})
describe('compact market tabs and filters',()=>{
  it('uses readable Polish match counts in the compact slip',()=>{
    expect([0,1,2,5,12,22].map(n=>countLabel(n,'mecz','mecze','meczów'))).toEqual(['0 meczów','1 mecz','2 mecze','5 meczów','12 meczów','22 mecze'])
  })
  it('exposes the seven requested Polish tabs and groups related lines compactly',()=>{
    expect(marketTabs.map(t=>t.label)).toEqual(['Popularne','Wynik','Gole','Gracze','Rogi','Kartki','Specjalne'])
    expect(groupMarkets([market('goals_total','a','line-1'),market('goals_total','a','line-2'),market('btts')]).map(g=>g.markets.length)).toEqual([2,1])
  })
  it('finds player props from the first source available in that tab, not an unrelated match-result source',()=>{
    const f=fixture('one');f.markets=[market(),market('anytime_scorer','b'),market('player_shots','b')]
    expect(visibleMarkets(f,'players','auto').map(m=>m.family)).toEqual(['anytime_scorer','player_shots'])
    expect(visibleMarkets(f,'result','auto').map(m=>m.family)).toEqual(['result_1x2'])
    expect(visibleMarkets(f,'players','a')).toEqual([])
  })
  it('keeps all-bookmaker offers separate and only displays actual supplied markets',()=>{
    const f=fixture('one');f.markets=[market('result_1x2','a'),market('result_1x2','b')]
    expect(visibleMarkets(f,'result','all')).toHaveLength(2)
    expect(visibleMarkets(f,'players','all')).toHaveLength(0)
  })
  it('searches team and league names case-insensitively with sport and league filters',()=>{
    const events=[fixture('soccer'),fixture('tennis','tennis_atp')]
    expect(filterFixtures(events,{query:' BARCELONA ',sport:'soccer',league:'soccer_test',status:'all'},now).map(e=>e.id)).toEqual(['soccer'])
    expect(filterFixtures(events,{query:'liga',sport:'all',league:'all',status:'all'},now)).toHaveLength(1)
    expect(filterFixtures(events,{query:'missing',sport:'all',league:'all',status:'all'},now)).toEqual([])
    expect(sportKey('soccer_spain_la_liga')).toBe('soccer');expect(sportLabel('tennis_atp')).toBe('Tenis')
  })
  it('never treats elapsed kickoff as confirmed live, and separates upcoming fixtures',()=>{
    const events=[fixture('future'),{...fixture('past','soccer_test','started_unverified'),start:new Date(now-1000).toISOString()},fixture('live','soccer_test','live')]
    expect(filterFixtures(events,{query:'',sport:'all',league:'all',status:'live'},now).map(e=>e.id)).toEqual(['live'])
    expect(filterFixtures(events,{query:'',sport:'all',league:'all',status:'upcoming'},now).map(e=>e.id)).toEqual(['future'])
    expect(filterFixtures(events,{query:'',sport:'all',league:'all',status:'all'},now)).toHaveLength(3)
  })
  it('disables stale, suspended and unknown-started odds while honoring configured freshness',()=>{
    const f=fixture('future')
    expect(outcomeAvailable(f,outcome,now)).toBe(true)
    expect(outcomeAvailable(f,{...outcome,suspended:true},now)).toBe(false)
    expect(outcomeAvailable(f,{...outcome,updatedAt:null},now)).toBe(false)
    expect(outcomeAvailable(f,outcome,now+310000)).toBe(false)
    expect(outcomeAvailable(f,outcome,now+310000,600000)).toBe(true)
    expect(outcomeAvailable({...f,status:'started_unverified'},outcome,now)).toBe(false)
  })
})

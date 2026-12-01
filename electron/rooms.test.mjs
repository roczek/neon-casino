import {afterEach,describe,it,expect} from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import serverModule from './server.cjs';
import mines from './mines.cjs';
import engine from './engine.cjs';
const servers=[],dirs=[];
const close=s=>new Promise(resolve=>{s.close(resolve);s.closeAllConnections();});
async function open(options={}) {
  const server=await serverModule.startApi({port:0,dbPath:':memory:',randomInt:n=>n-1,...options});
  servers.push(server);const base=`http://127.0.0.1:${server.address().port}`;
  return {server,base,get:async p=>(await fetch(base+p)).json(),post:async(p,b)=>{
    const r=await fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
    return {status:r.status,data:await r.json()};
  }};
}
function database(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'casino-rooms-'));dirs.push(dir);return path.join(dir,'test.sqlite');}
afterEach(async()=>{for(const s of servers.splice(0))if(s.listening)await close(s);for(const d of dirs.splice(0))fs.rmSync(d,{recursive:true});});
describe('interactive Mines',()=>{
  it('validates stake and 1–24 mines, creates unique hidden layouts',()=>{
    for(const count of [1,3,12,24]){
      const s=mines.startMines(100,count,n=>n-1);
      expect(new Set(s.mines).size).toBe(count);
      expect(mines.publicMines(s,9900)).not.toHaveProperty('mines');
    }
    for(const count of [0,25,1.5,'3',null])expect(()=>mines.startMines(100,count,n=>n-1)).toThrow();
    expect(()=>mines.startMines(1,3,n=>n-1)).toThrow();
  });
  it('debits start once, increases safe return, cashes out once and rejects repeats',async()=>{
    const api=await open();
    const {data:s}=await api.post('/api/mines/start',{stake:100,mineCount:3});
    expect(s).toMatchObject({phase:'active',coins:9900,version:0,revealed:[]});
    expect(s).not.toHaveProperty('mines');
    expect((await api.post('/api/mines/start',{stake:100,mineCount:3})).status).toBe(400);
    const route=`/api/mines/${s.id}/action`;
    expect((await api.post(route,{action:'cashout',version:0})).status).toBe(400);
    const safe=(await api.post(route,{action:'reveal',cell:24,version:0})).data;
    expect(safe.potentialReturn).toBe(109);
    expect(safe).not.toHaveProperty('mines');
    expect((await api.post(route,{action:'reveal',cell:24,version:1})).status).toBe(400);
    expect((await api.post(route,{action:'reveal',cell:23,version:0})).status).toBe(400);
    const settled=(await api.post(route,{action:'cashout',version:1})).data;
    expect(settled).toMatchObject({phase:'cashout',win:109,coins:10009,version:2});
    expect(settled.mines).toEqual([0,1,2]);
    expect((await api.post(route,{action:'cashout',version:2})).status).toBe(400);
    expect((await api.post(route,{action:'reveal',cell:23,version:2})).status).toBe(400);
    expect(await api.get('/api/profile')).toMatchObject({coins:10009,gamesPlayed:1,biggestWin:109});
    expect((await api.get('/api/rounds'))).toHaveLength(1);
  });
  it('loses on a mine, reveals layout and never credits a loss',async()=>{
    const api=await open(),s=(await api.post('/api/mines/start',{stake:100,mineCount:3})).data;
    const lost=await api.post(`/api/mines/${s.id}/action`,{action:'reveal',cell:0,version:0});
    expect(lost.data).toMatchObject({phase:'lost',win:0,coins:9900,mines:[0,1,2],hit:0});
    expect(await api.get('/api/profile')).toMatchObject({coins:9900,gamesPlayed:1});
  });
  it('automatically settles the final safe cell and handles the 24-mine boundary',async()=>{
    const api=await open(),s=(await api.post('/api/mines/start',{stake:100,mineCount:24})).data;
    const last=(await api.post(`/api/mines/${s.id}/action`,{action:'reveal',cell:24,version:0})).data;
    expect(last).toMatchObject({phase:'cashout',win:2400,coins:12300,multiplier:24});
  });
  it('rejects invalid indices, unknown actions, tampered layouts and concurrent versions',async()=>{
    const api=await open(),s=(await api.post('/api/mines/start',{stake:100,mineCount:3})).data,route=`/api/mines/${s.id}/action`;
    for(const cell of [-1,25,1.5,'4',null])expect((await api.post(route,{action:'reveal',cell,version:0})).status).toBe(400);
    expect((await api.post(route,{action:'fake',version:0})).status).toBe(400);
    expect((await api.post(route,{action:'reveal',cell:24,mines:[],version:0})).status).toBe(400);
    const responses=await Promise.all([api.post(route,{action:'reveal',cell:24,version:0}),api.post(route,{action:'reveal',cell:23,version:0})]);
    expect(responses.map(r=>r.status).sort()).toEqual([200,400]);
    expect((await api.get('/api/mines/session')).revealed).toHaveLength(1);
  });
  it('restores hidden active layout and balance after restart, then settles correctly',async()=>{
    const dbPath=database(),api=await open({dbPath}),s=(await api.post('/api/mines/start',{stake:100,mineCount:3})).data;
    await api.post(`/api/mines/${s.id}/action`,{action:'reveal',cell:24,version:0});
    await close(api.server);
    const next=await open({dbPath});
    expect(await next.get('/api/mines/session')).toMatchObject({id:s.id,version:1,revealed:[24],coins:9900});
    expect(await next.get('/api/mines/session')).not.toHaveProperty('mines');
    expect((await next.get('/api/stats')).pendingWager).toBe(100);
    expect((await next.post(`/api/mines/${s.id}/action`,{action:'cashout',version:1})).data.win).toBe(109);
  });
  it('rolls back failed persistence at start, reveal and settlement',async()=>{
    let fail=false;const api=await open({dbPath:database(),writeFile:(...args)=>{if(fail)throw new Error('disk failure');fs.writeFileSync(...args);}});
    fail=true;
    expect((await api.post('/api/mines/start',{stake:100,mineCount:3})).status).toBe(400);
    expect((await api.get('/api/profile')).coins).toBe(10000);
    expect(await api.get('/api/mines/session')).toBeNull();
    fail=false;const s=(await api.post('/api/mines/start',{stake:100,mineCount:3})).data,route=`/api/mines/${s.id}/action`;
    fail=true;expect((await api.post(route,{action:'reveal',cell:24,version:0})).status).toBe(400);
    expect((await api.get('/api/mines/session')).version).toBe(0);
    fail=false;await api.post(route,{action:'reveal',cell:24,version:0});
    fail=true;expect((await api.post(route,{action:'cashout',version:1})).status).toBe(400);
    expect((await api.get('/api/profile')).coins).toBe(9900);
    expect(await api.get('/api/rounds')).toEqual([]);
    fail=false;expect((await api.post(route,{action:'cashout',version:1})).status).toBe(200);
  });
  it('preserves legacy one-click Mines and clears active rounds on demo reset',async()=>{
    const api=await open();
    expect((await api.post('/api/games/mines/play',{stake:10,options:{mineCount:3,picks:[24]}})).status).toBe(200);
    await api.post('/api/mines/start',{stake:100,mineCount:3});
    await api.post('/api/demo/reset',{});
    expect(await api.get('/api/mines/session')).toBeNull();
    expect((await api.get('/api/profile')).coins).toBe(10000);
  });
});
describe('authoritative Plinko batches and expanded boards',()=>{
  it('keeps legacy defaults while producing symmetric 13/17 bucket configurations',()=>{
    expect(engine.resolveRound('plinko',100,{},()=>0).details.path).toHaveLength(8);
    for(const rows of [12,16])for(const risk of ['low','medium','high']){
      const r=engine.resolveRound('plinko',100,{rows,risk},()=>0);
      expect(r.details.payouts).toHaveLength(rows+1);
      expect(r.details.payouts).toEqual([...r.details.payouts].reverse());
      expect(r.details.path).toHaveLength(rows);
      expect(r.win).toBe(100*r.details.payouts[0]);
    }
    for(const rows of [0,8.5,13,'12',null])expect(()=>engine.resolveRound('plinko',100,{rows},()=>0)).toThrow();
  });
  it('settles each ball once and replays a batch idempotently, including after restart',async()=>{
    const dbPath=database(),api=await open({dbPath});
    const b={requestId:'test-batch-0001',stake:100,count:6,options:{rows:12,risk:'medium'}};
    const result=await api.post('/api/plinko/batch',b);
    expect(result.status).toBe(200);expect(result.data.results).toHaveLength(6);
    expect((await api.get('/api/profile')).gamesPlayed).toBe(6);
    expect((await api.post('/api/plinko/batch',b)).data).toEqual(result.data);
    expect((await api.post('/api/plinko/batch',{...b,stake:50})).status).toBe(400);
    await close(api.server);
    const next=await open({dbPath});
    expect((await next.post('/api/plinko/batch',b)).data).toEqual(result.data);
    expect((await next.get('/api/profile')).gamesPlayed).toBe(6);
  });
  it('handles insufficient balance with bounded partial settlement',async()=>{
    let n=0;const api=await open({randomInt:()=>n++%2});
    const b={requestId:'test-low-balance',stake:1000,count:8,options:{rows:12,risk:'high'}};
    const first=await api.post('/api/plinko/batch',b);
    expect(first.data.results).toHaveLength(8);
    const second=await api.post('/api/plinko/batch',{...b,requestId:'test-low-balance-2'});
    expect(second.data).toMatchObject({insufficient:true,coins:0});
    expect(second.data.results).toHaveLength(2);
    expect((await api.get('/api/profile')).gamesPlayed).toBe(10);
  });
  it('rolls back entire batches when persistence fails and rejects unbounded requests',async()=>{
    let fail=false;const api=await open({dbPath:database(),writeFile:(...a)=>{if(fail)throw new Error('disk');fs.writeFileSync(...a);}});
    const b={requestId:'test-batch-failure',stake:100,count:6,options:{rows:16,risk:'low'}};
    fail=true;expect((await api.post('/api/plinko/batch',b)).status).toBe(400);
    expect((await api.get('/api/profile')).gamesPlayed).toBe(0);
    fail=false;expect((await api.post('/api/plinko/batch',b)).data.results).toHaveLength(6);
    for(const count of [0,9,'2',1.5])expect((await api.post('/api/plinko/batch',{...b,count})).status).toBe(400);
  });
  it('offers no API for modifying conversion rates',async()=>{
    const api=await open();
    for(const route of ['/api/settings','/api/currency/rates','/api/profile']){
      const r=await fetch(api.base+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rates:{USD:999}})});
      expect(r.status).toBe(404);
    }
    expect(await api.get('/api/profile')).not.toHaveProperty('rates');
  });
});

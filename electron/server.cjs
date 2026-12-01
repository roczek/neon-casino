const express = require('express');
const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
// Electron does not load .env automatically. Keep the local provider key
// server-only and deliberately do not expose it to the renderer bundle.
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
}
const { resolveRound, validateStake } = require('./engine.cjs');
const { startMines, actMines, publicMines } = require('./mines.cjs');
const { startBlackjack, actBlackjack, publicBlackjack, resolveRouletteBets, rouletteBetMap } = require('./interactive.cjs');
const { createOddsProvider } = require('./sportsbook.cjs');
// Node/Electron only. Never use a VITE_ variable for server credentials.
if (typeof process.loadEnvFile === 'function') {
  try { process.loadEnvFile(path.join(__dirname, '..', '.env')); }
  catch (error) { if (error.code !== 'ENOENT') throw new Error('Nie można załadować lokalnej konfiguracji środowiska.'); }
}

const games = [
  { id: 'neon-fruits', name: 'Neon Fruits', category: 'Sloty', icon: '🍋', accent: '#ffc857', maxWin: 2500, tags: ['POPULAR'], kind: 'slot' },
  { id: 'mystic-temple', name: 'Mystic Temple', category: 'Sloty', icon: '🗿', accent: '#b99aff', maxWin: 5000, tags: ['NEW'], kind: 'slot' },
  { id: 'ocean-treasures', name: 'Ocean Treasures', category: 'Sloty', icon: '🐚', accent: '#4ce0d2', maxWin: 3500, tags: ['NEW'], kind: 'slot' },
  { id: 'cyber-cards', name: 'Cyber Cards', category: 'Sloty', icon: '🃏', accent: '#ff5c8a', maxWin: 4200, tags: ['POPULAR'], kind: 'slot' },
  { id: 'starlight-7s', name: 'Starlight 7s', category: 'Sloty', icon: '✦', accent: '#ffe49a', maxWin: 7000, tags: ['HOT'], kind: 'slot' },
  { id: 'lunar-luxe', name: 'Lunar Luxe', category: 'Sloty', icon: '☾', accent: '#8ea7ff', maxWin: 6000, tags: [], kind: 'slot' },
  { id: 'pixel-pirates', name: 'Pixel Pirates', category: 'Sloty', icon: '⚓', accent: '#54d6c6', maxWin: 4500, tags: [], kind: 'slot' },
  { id: 'synthwave-jackpot', name: 'Synthwave Jackpot', category: 'Sloty', icon: '◈', accent: '#ff6bd6', maxWin: 9000, tags: ['JACKPOT'], kind: 'slot' },
  { id: 'blackjack', name: 'Blackjack', category: 'Stołowe', icon: '♠', accent: '#66e3a4', maxWin: 2000, tags: ['POPULAR'], kind: 'table' },
  { id: 'roulette', name: 'Roulette', category: 'Stołowe', icon: '◉', accent: '#ff786b', maxWin: 3600, tags: [], kind: 'roulette' },
  { id: 'baccarat', name: 'Baccarat', category: 'Stołowe', icon: '♦', accent: '#e5b7ff', maxWin: 1900, tags: [], kind: 'table' },
  { id: 'dragon-tiger', name: 'Dragon Tiger', category: 'Stołowe', icon: '🐉', accent: '#ff9d62', maxWin: 2000, tags: ['FAST'], kind: 'table' },
  { id: 'sic-bo', name: 'Sic Bo', category: 'Stołowe', icon: '⚄', accent: '#ffce67', maxWin: 1800, tags: [], kind: 'table' },
  { id: 'poker-duel', name: 'Poker Duel', category: 'Stołowe', icon: '♣', accent: '#76c7ff', maxWin: 2500, tags: [], kind: 'table' },
  { id: 'crash', name: 'Skyline Multiplier', category: 'Arcade', icon: '↗', accent: '#79a7ff', maxWin: 10000, tags: ['NEW'], kind: 'crash' },
  { id: 'plinko', name: 'Prism Plinko', category: 'Arcade', icon: '⋮', accent: '#7de2ff', maxWin: 8000, tags: ['POPULAR'], kind: 'arcade' },
  { id: 'mines', name: 'Mines', category: 'Arcade', icon: '✹', accent: '#f07b9a', maxWin: 12000, tags: [], kind: 'arcade' },
  { id: 'hilo', name: 'Hi-Lo', category: 'Arcade', icon: '⌃', accent: '#a7f36b', maxWin: 4000, tags: [], kind: 'arcade' },
  { id: 'wheel', name: 'Fortune Wheel', category: 'Arcade', icon: '◎', accent: '#ffb46f', maxWin: 6000, tags: [], kind: 'arcade' },
  { id: 'coinflip', name: 'Double Flip', category: 'Arcade', icon: '◐', accent: '#c4b5fd', maxWin: 2000, tags: ['FAST'], kind: 'arcade' }
];

async function createApi({ dbPath = path.join(__dirname, '..', 'neon-royale.sqlite'), randomInt = crypto.randomInt, writeFile = fs.writeFileSync, oddsProvider = createOddsProvider() } = {}) {
  const SQL = await initSqlJs({ locateFile: file => require.resolve(`sql.js/dist/${file}`) });
  let db = dbPath !== ':memory:' && fs.existsSync(dbPath) ? new SQL.Database(fs.readFileSync(dbPath)) : new SQL.Database();
  function exec(sql, params = []) { db.run(sql, params); }
  function rows(sql, params = []) {
    const result = db.exec(sql, params);
    if (!result.length) return [];
    return result[0].values.map(values => Object.fromEntries(values.map((value, index) => [result[0].columns[index], value])));
  }
  function profile() { return rows('SELECT * FROM profile WHERE id=1')[0]; }
  function jsonProfile() { const value = profile(); return { ...value, sound: Boolean(value.sound), animation: Boolean(value.animation) }; }
  function persist() {
    if (dbPath === ':memory:') return;
    const tempPath = `${dbPath}.${crypto.randomUUID()}.tmp`;
    try {
      writeFile(tempPath, Buffer.from(db.export()), { flag: 'wx', mode: 0o600 });
      fs.renameSync(tempPath, dbPath);
    } finally {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    }
  }
  function transaction(action) {
    // sql.js lives in memory: retain a snapshot so a failed disk write also rolls back.
    const before = db.export();
    try {
      exec('BEGIN IMMEDIATE');
      const result = action();
      exec('COMMIT');
      persist();
      return result;
    } catch (error) {
      db.close();
      db = new SQL.Database(before);
      throw error;
    }
  }
  function history(gameId, delta, label, createdAt) {
    exec('INSERT INTO history(gameId, delta, label, createdAt) VALUES (?, ?, ?, ?)', [gameId, delta, label, createdAt]);
  }
  function playGame(gameId, stake, options) {
    const game = games.find(item => item.id === gameId);
    if (!game) throw new Error('Nieznana gra.');
    validateStake(stake);
    const current = profile();
    if (!Number.isSafeInteger(current.coins) || current.coins < stake) throw new Error('Niewystarczające saldo Coins.');
    const multiRoulette = gameId === 'roulette' && options && (Object.hasOwn(options, 'bets') || Object.hasOwn(options, 'betMap'));
    if (multiRoulette && (Object.keys(options).length !== 1 || !['bets', 'betMap'].includes(Object.keys(options)[0]))) throw new Error('Nieznana opcja gry.');
    const outcome = multiRoulette ? resolveRouletteBets(stake, Object.hasOwn(options, 'betMap') ? rouletteBetMap(options.betMap) : options.bets, randomInt) : resolveRound(gameId, stake, options, randomInt);
    const coins = current.coins - stake + outcome.win;
    if (!Number.isSafeInteger(coins) || !Number.isSafeInteger(current.gamesPlayed + 1)) throw new Error('Osiągnięto limit Coins.');
    const roundId = crypto.randomUUID(), createdAt = new Date().toISOString();
    const result = { game, ...outcome, symbol: game.icon, roundId, stake, coins, createdAt };
    return transaction(() => {
      exec('UPDATE profile SET coins=?, gamesPlayed=gamesPlayed+1, biggestWin=MAX(biggestWin, ?) WHERE id=1', [coins, outcome.win]);
      history(gameId, -stake, `Stawka: ${stake} Coins`, createdAt);
      if (outcome.win) history(gameId, outcome.win, `Wygrana: ${outcome.win} Coins`, createdAt);
      exec('INSERT INTO rounds(id, gameId, stake, win, createdAt, result) VALUES (?, ?, ?, ?, ?, ?)', [roundId, gameId, stake, outcome.win, createdAt, JSON.stringify(result)]);
      return result;
    });
  }
  db.run(`CREATE TABLE IF NOT EXISTS profile (id INTEGER PRIMARY KEY, nickname TEXT, coins INTEGER, level INTEGER, gamesPlayed INTEGER, biggestWin INTEGER, dailyClaimed TEXT, sound INTEGER, animation INTEGER, roundLimit INTEGER)`);
  db.run(`CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY AUTOINCREMENT, gameId TEXT, delta INTEGER, label TEXT, createdAt TEXT)`);
  db.run(`CREATE TABLE IF NOT EXISTS rounds (id TEXT PRIMARY KEY, gameId TEXT NOT NULL, stake INTEGER NOT NULL, win INTEGER NOT NULL, createdAt TEXT NOT NULL, result TEXT NOT NULL)`);
  db.run(`CREATE TABLE IF NOT EXISTS blackjack_sessions (id TEXT PRIMARY KEY, state TEXT NOT NULL, phase TEXT NOT NULL)`);
  db.run(`CREATE TABLE IF NOT EXISTS sportsbook_slips (id TEXT PRIMARY KEY, createdAt TEXT NOT NULL, data TEXT NOT NULL)`);
  db.run(`CREATE TABLE IF NOT EXISTS mines_sessions (id TEXT PRIMARY KEY, state TEXT NOT NULL, phase TEXT NOT NULL)`);
  db.run(`CREATE TABLE IF NOT EXISTS plinko_batches (id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, result TEXT NOT NULL)`);
  if (!profile()) exec('INSERT INTO profile VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)', ['Guest Nova', 10000, 4, 0, 0, '', 1, 1, 50]);
  persist();
  const api = express();
  api.use((_req, res, next) => { res.header('Access-Control-Allow-Origin', '*'); res.header('Access-Control-Allow-Headers', 'Content-Type'); next(); });
  api.use(express.json({ limit: '16kb' }));
  api.get('/api/profile', (_req, res) => res.json(jsonProfile()));
  function saveMines(state, debit=0) {
    return transaction(()=>{
      const coins=profile().coins-debit+state.win;
      if(!Number.isSafeInteger(coins)||coins<0) throw new Error('Niewystarczające saldo lub limit Coins.');
      const createdAt=new Date().toISOString();
      exec('UPDATE profile SET coins=? WHERE id=1',[coins]);
      if(debit) history('mines',-debit,`Stawka: ${debit} Coins`,createdAt);
      if(state.phase!=='active') {
        const result={game:games.find(g=>g.id==='mines'),roundId:state.id,stake:state.stake,win:state.win,
          multiplier:state.win/state.stake,coins,createdAt,symbol:'◆',virtualOnly:true,
          details:{type:'mines',mines:state.mines,picks:state.revealed,mineCount:state.mineCount,phase:state.phase}};
        exec('UPDATE profile SET gamesPlayed=gamesPlayed+1,biggestWin=MAX(biggestWin,?) WHERE id=1',[state.win]);
        if(state.win) history('mines',state.win,`Cash Out: ${state.win} Coins`,createdAt);
        exec('INSERT INTO rounds(id,gameId,stake,win,createdAt,result) VALUES (?,?,?,?,?,?)',
          [state.id,'mines',state.stake,state.win,createdAt,JSON.stringify(result)]);
      }
      exec('INSERT OR REPLACE INTO mines_sessions(id,state,phase) VALUES (?,?,?)',[state.id,JSON.stringify(state),state.phase]);
      return publicMines(state,coins);
    });
  }
  api.get('/api/mines/session',(_req,res)=>{
    const row=rows('SELECT state FROM mines_sessions ORDER BY rowid DESC LIMIT 1')[0];
    res.json(row?publicMines(JSON.parse(row.state),profile().coins):null);
  });
  api.post('/api/mines/start',(req,res)=>{
    try {
      const body=req.body;
      if(!body||Object.keys(body).some(k=>!['stake','mineCount'].includes(k))) throw new Error('Nieprawidłowe dane.');
      if(rows("SELECT id FROM mines_sessions WHERE phase='active'").length) throw new Error('Dokończ aktywną rundę Mines.');
      if(profile().coins<body.stake) throw new Error('Niewystarczające saldo Coins.');
      const state=startMines(body.stake,body.mineCount,randomInt);
      state.id=crypto.randomUUID();
      res.json(saveMines(state,body.stake));
    } catch(error) {res.status(400).json({error:error.message});}
  });
  api.post('/api/mines/:id/action',(req,res)=>{
    try {
      const body=req.body,row=rows('SELECT state FROM mines_sessions WHERE id=?',[req.params.id])[0];
      if(!body||Object.keys(body).some(k=>!['action','version','cell'].includes(k))||!row) throw new Error('Nieprawidłowa akcja.');
      const previous=JSON.parse(row.state);
      if(previous.version!==body.version) throw new Error('Nieaktualna wersja rundy. Odśwież stół.');
      res.json(saveMines(actMines(previous,body.action,body.cell)));
    } catch(error) {res.status(400).json({error:error.message});}
  });
  api.post('/api/plinko/batch',(req,res)=>{
    try {
      const b=req.body;
      if(!b||Object.keys(b).some(k=>!['requestId','stake','count','options'].includes(k))||
        typeof b.requestId!=='string'||!/^[\w-]{8,80}$/.test(b.requestId)||
        !Number.isInteger(b.count)||b.count<1||b.count>8) throw new Error('Nieprawidłowa partia (1–8 kulek).');
      validateStake(b.stake);
      // Validate configuration even when the current balance cannot fund a drop.
      resolveRound('plinko',b.stake,b.options,()=>0);
      const fingerprint=JSON.stringify([b.stake,b.count,b.options?.risk??'medium',b.options?.rows??8]);
      const saved=rows('SELECT * FROM plinko_batches WHERE id=?',[b.requestId])[0];
      if(saved) {
        if(saved.fingerprint!==fingerprint) throw new Error('Identyfikator partii został już użyty.');
        return res.json(JSON.parse(saved.result));
      }
      res.json(transaction(()=>{
        const results=[];
        for(let i=0;i<b.count;i++) {
          const current=profile();
          if(current.coins<b.stake) break;
          const outcome=resolveRound('plinko',b.stake,b.options,randomInt);
          const coins=current.coins-b.stake+outcome.win,createdAt=new Date().toISOString(),roundId=crypto.randomUUID();
          if(!Number.isSafeInteger(coins)) throw new Error('Limit Coins.');
          const result={game:games.find(g=>g.id==='plinko'),...outcome,stake:b.stake,coins,createdAt,roundId,symbol:'●',virtualOnly:true};
          exec('UPDATE profile SET coins=?,gamesPlayed=gamesPlayed+1,biggestWin=MAX(biggestWin,?) WHERE id=1',[coins,outcome.win]);
          history('plinko',-b.stake,`Stawka: ${b.stake} Coins`,createdAt);
          if(outcome.win) history('plinko',outcome.win,`Zwrot: ${outcome.win} Coins`,createdAt);
          exec('INSERT INTO rounds(id,gameId,stake,win,createdAt,result) VALUES (?,?,?,?,?,?)',[roundId,'plinko',b.stake,outcome.win,createdAt,JSON.stringify(result)]);
          results.push(result);
        }
        const result={results,coins:profile().coins,insufficient:results.length<b.count,requestId:b.requestId};
        exec('INSERT INTO plinko_batches(id,fingerprint,result) VALUES (?,?,?)',[b.requestId,fingerprint,JSON.stringify(result)]);
        return result;
      }));
    } catch(error) {res.status(400).json({error:error.message});}
  });
  api.get('/api/balance', (_req, res) => res.json({ coins: profile().coins }));
  api.get('/api/games', (_req, res) => res.json(games));
  api.get('/api/history', (_req, res) => res.json(rows('SELECT * FROM history ORDER BY id DESC LIMIT 20')));
  api.get('/api/rounds', (_req, res) => res.json(rows('SELECT result FROM rounds ORDER BY rowid DESC LIMIT 20').map(row => JSON.parse(row.result))));
  api.get('/api/sportsbook/events', async (_req,res) => {
    try { res.json(await oddsProvider.load()); } catch { res.status(503).json({ error:'Katalog sportowy niedostępny.',source:'unavailable',events:[] }); }
  });
  api.get('/api/sportsbook/events/:id', async (req,res) => {
    try { res.json(await oddsProvider.event(req.params.id)); } catch { res.status(503).json({ error:'Dodatkowe rynki niedostępne. Spróbuj później.' }); }
  });
  api.post('/api/sportsbook/quote', async (req,res) => {
    try { res.json(await oddsProvider.quote(req.body)); } catch(error) { res.status(400).json({ error:error.message }); }
  });
  api.get('/api/sportsbook/slips', (_req,res) => res.json(rows('SELECT data FROM sportsbook_slips ORDER BY rowid DESC LIMIT 20').map(r=>JSON.parse(r.data))));
  api.post('/api/sportsbook/slips', async (req,res) => {
    try {
      const quote=await oddsProvider.quote(req.body);
      const slip={...quote,id:crypto.randomUUID(),createdAt:new Date().toISOString(),status:'simulation',coinsDebited:0,virtualOnly:true};
      res.json(transaction(()=>{exec('INSERT INTO sportsbook_slips(id,createdAt,data) VALUES(?,?,?)',[slip.id,slip.createdAt,JSON.stringify(slip)]);return slip}));
    }catch(error){res.status(400).json({error:error.message})}
  });
  const session = id => {
    const row = rows('SELECT state FROM blackjack_sessions WHERE id=?', [id])[0];
    if (!row) throw new Error('Nieznana sesja.');
    return JSON.parse(row.state);
  };
  function saveBlackjack(state, debit) {
    return transaction(() => {
      const current = profile();
      if (current.coins < debit) throw new Error('Niewystarczające saldo Coins.');
      const createdAt = new Date().toISOString(), settled = state.phase === 'settled';
      const coins = current.coins - debit + (settled ? state.win : 0);
      if (!Number.isSafeInteger(coins)) throw new Error('Osiągnięto limit Coins.');
      exec('UPDATE profile SET coins=? WHERE id=1', [coins]);
      if (debit) history('blackjack', -debit, `Stawka: ${debit} Coins`, createdAt);
      if (settled) {
        const result = { game: games.find(g => g.id === 'blackjack'), roundId: state.id, stake: state.totalStake,
          win: state.win, multiplier: state.win / state.totalStake, result: state.win ? 'WIN' : 'MISS', symbol: '♠',
          coins, createdAt, virtualOnly: true, details: { type: 'blackjack', hands: state.hands, dealer: state.dealer } };
        exec('UPDATE profile SET gamesPlayed=gamesPlayed+1, biggestWin=MAX(biggestWin, ?) WHERE id=1', [state.win]);
        if (state.win) history('blackjack', state.win, `Wygrana: ${state.win} Coins`, createdAt);
        exec('INSERT INTO rounds(id, gameId, stake, win, createdAt, result) VALUES (?, ?, ?, ?, ?, ?)', [state.id, 'blackjack', state.totalStake, state.win, createdAt, JSON.stringify(result)]);
      }
      exec('INSERT OR REPLACE INTO blackjack_sessions(id,state,phase) VALUES (?,?,?)', [state.id, JSON.stringify(state), state.phase]);
      return publicBlackjack(state, coins);
    });
  }
  api.get('/api/blackjack/session', (_req, res) => {
    const row = rows('SELECT state FROM blackjack_sessions ORDER BY rowid DESC LIMIT 1')[0];
    res.json(row ? publicBlackjack(JSON.parse(row.state), profile().coins) : null);
  });
  api.post('/api/blackjack/start', (req, res) => {
    try {
      if (!req.body || Object.keys(req.body).some(k => k !== 'stake')) throw new Error('Nieprawidłowe dane rundy.');
      validateStake(req.body.stake);
      if (rows("SELECT id FROM blackjack_sessions WHERE phase!='settled'").length) throw new Error('Dokończ aktywną rundę.');
      if (profile().coins < req.body.stake) throw new Error('Niewystarczające saldo Coins.');
      const state = startBlackjack(req.body.stake, randomInt);
      state.id = crypto.randomUUID();
      res.json(saveBlackjack(state, req.body.stake));
    } catch (error) { res.status(400).json({ error: error.message }); }
  });
  api.post('/api/blackjack/:id/action', (req, res) => {
    try {
      if (!req.body || Object.keys(req.body).some(k => !['action', 'version'].includes(k))) throw new Error('Nieprawidłowa akcja.');
      const previous = session(req.params.id);
      if (previous.version !== req.body.version) throw new Error('Nieaktualna wersja rundy. Odśwież stół.');
      const next = actBlackjack(previous, req.body.action, profile().coins, randomInt);
      res.json(saveBlackjack(next, next.totalStake - previous.totalStake));
    } catch (error) { res.status(400).json({ error: error.message }); }
  });
  api.get('/api/stats', (req, res) => {
    const since = req.query.since;
    if (since !== undefined && (typeof since !== 'string' || !Number.isFinite(Date.parse(since)))) return res.status(400).json({ error: 'Nieprawidłowy początek sesji.' });
    const all = rows('SELECT result FROM rounds ORDER BY rowid DESC').map(row => JSON.parse(row.result));
    const summarize = rounds => {
      const stats = { wagered: 0, returned: 0, net: 0, rounds: rounds.length, wins: 0, losses: 0, pushes: 0,
        blackjackWins: 0, rouletteSpins: 0, slotsSpins: 0, arcadeRounds: 0, biggestWin: 0, biggestWager: 0, perGame: [] };
      const grouped = new Map();
      for (const round of rounds) {
        const delta = round.win - round.stake;
        stats.wagered += round.stake; stats.returned += round.win;
        stats[delta > 0 ? 'wins' : delta < 0 ? 'losses' : 'pushes']++;
        stats.biggestWin = Math.max(stats.biggestWin, round.win);
        stats.biggestWager = Math.max(stats.biggestWager, round.stake);
        const game = games.find(g => g.id === round.game.id);
        if (game?.id === 'roulette') stats.rouletteSpins++;
        if (game?.category === 'Sloty') stats.slotsSpins++;
        if (game?.category === 'Arcade') stats.arcadeRounds++;
        if (game?.id === 'blackjack') stats.blackjackWins += round.details?.hands ?
          round.details.hands.filter(h => h.status === 'blackjack').length :
          round.multiplier === 2.5 ? 1 : 0;
        const entry = grouped.get(game?.id) || { gameId: game?.id, name: game?.name || round.game.name, rounds: 0, wagered: 0, returned: 0, net: 0 };
        entry.rounds++; entry.wagered += round.stake; entry.returned += round.win; entry.net += delta;
        grouped.set(game?.id, entry);
      }
      stats.net = stats.returned - stats.wagered; stats.perGame = [...grouped.values()];
      return stats;
    };
    const sessionRounds = all.filter(r => !since || Date.parse(r.createdAt) >= Date.parse(since));
    const pending = rows("SELECT state FROM blackjack_sessions WHERE phase!='settled'").map(row => JSON.parse(row.state));
    res.json({ virtualOnly: true, allTime: summarize(all), session: summarize(sessionRounds),
      recent: all.slice(0, 50).map(r => ({ id: r.roundId, gameId: r.game.id, game: r.game.name, stake: r.stake, returned: r.win,
        net: r.win - r.stake, result: r.win > r.stake ? 'WIN' : r.win === r.stake ? 'PUSH' : 'LOSS', multiplier: r.multiplier, timestamp: r.createdAt })),
       pendingWager: pending.reduce((sum, state) => sum + state.totalStake, 0) +
         rows("SELECT state FROM mines_sessions WHERE phase='active'").reduce((sum,row)=>sum+JSON.parse(row.state).stake,0) });
  });
  api.post('/api/bonus/claim', (_req, res) => {
    const createdAt = new Date().toISOString(), today = createdAt.slice(0, 10);
    if (profile().dailyClaimed === today) return res.status(409).json({ error: 'Bonus został już odebrany dzisiaj.' });
    try {
      const result = transaction(() => {
        if (!Number.isSafeInteger(profile().coins + 500)) throw new Error('Osiągnięto limit Coins.');
        exec('UPDATE profile SET dailyClaimed=?, coins=coins+? WHERE id=1', [today, 500]);
        history('bonus', 500, 'Bonus dzienny', createdAt);
        return { coins: profile().coins, amount: 500 };
      });
      res.json(result);
    } catch (error) { res.status(400).json({ error: error.message }); }
  });
  api.post('/api/games/:gameId/play', (req, res) => {
    try {
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Nieprawidłowe dane rundy.');
      // Retain support for numeric strings used by existing API clients, not coercible objects/booleans.
      const stake = typeof body.stake === 'string' && /^\d{1,4}$/.test(body.stake) ? Number(body.stake) : body.stake;
      res.json(playGame(req.params.gameId, stake, body.options));
    } catch (error) { res.status(400).json({ error: error.message }); }
  });
  api.post('/api/demo/reset', (_req, res) => {
    try {
      res.json(transaction(() => {
        exec('DELETE FROM history');
        exec('DELETE FROM rounds');
        exec('DELETE FROM blackjack_sessions');
        exec('DELETE FROM sportsbook_slips');
        exec('DELETE FROM mines_sessions');
        exec('DELETE FROM plinko_batches');
        exec('UPDATE profile SET nickname=?, coins=?, level=?, gamesPlayed=?, biggestWin=?, dailyClaimed=? WHERE id=1', ['Guest Nova', 10000, 4, 0, 0, '']);
        return jsonProfile();
      }));
    } catch (error) { res.status(400).json({ error: error.message }); }
  });
  api.use((error, _req, res, _next) => res.status(error.status === 413 ? 413 : 400).json({ error: 'Nieprawidłowe dane JSON.' }));
  return { api, close: () => db.close() };
}
async function startApi({ port = 4317, ...options } = {}) {
  const { api, close } = await createApi(options);
  return new Promise((resolve, reject) => {
    const server = api.listen(port, '127.0.0.1', () => resolve(server));
    server.once('error', error => { close(); reject(error); });
    server.once('close', close);
  });
}
module.exports = { startApi, createApi, games };

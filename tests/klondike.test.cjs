const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { runInNewContext } = require('node:vm');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const html = readFileSync(resolve(__dirname, '../src/assets/index.html'), 'utf8');
const moduleLike = { exports: {} };
runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], { module: moduleLike });
const G = moduleLike.exports;
const blank = () => ({ stock: [], waste: [], piles: [[], [], [], [], [], [], []], found: [[], [], [], []], moves: 0, score: 0 });
const pile = (i, j) => ({ kind: 'piles', i, j });
const found = i => ({ kind: 'found', i });
test('deals 52 unique cards and reveals exactly the last card in each column', () => {
  const s = G.fresh(() => 0.72);
  assert.equal(s.stock.length, 24);
  assert.equal(new Set([...s.stock, ...s.piles.flatMap(p => p.map(c => c.id))]).size, 52);
  for (const [i, p] of s.piles.entries()) {
    assert.equal(p.length, i + 1);
    assert.equal(p.at(-1).up, true);
    assert.ok(p.slice(0, -1).every(c => !c.up));
  }
});
test('moves an alternating sequence onto an empty pile only from a king', () => {
  const s = blank();
  s.piles[0] = [{ id: 9, up: false }, { id: 12, up: true }, { id: 24, up: true }];
  assert.equal(G.move(s, pile(0, 2), pile(1)), null);
  const next = G.move(s, pile(0, 1), pile(1));
  assert.equal(next.piles[0][0].up, true);
  assert.equal(s.piles[0][0].up, false);
  assert.equal(next.piles[1].length, 2);
});
test('one-card draw, recycling, suit checks and a legal hint', () => {
  const s = blank();
  s.stock = [0, 13];
  const one = G.draw(s);
  assert.equal(one.waste.at(-1), 13);
  assert.equal(G.hint(one)[1].i, 0);
  for (let i = 0; i < 4; i++) assert.ok(G.move(one, { kind: 'waste', i: 0 }, found(i)));
  assert.equal(String(G.draw(G.draw(one)).stock), '0,13');
});

test('any Ace can choose a foundation; the next card must match its suit and rank', () => {
  const s = blank();
  const waste = { kind: 'waste', i: 0 };
  s.waste = [15, 1, 14, 13];
  let n = G.move(s, waste, found(3));
  assert.equal(n.score, 10);
  assert.equal(String(n.found[3]), '13');
  assert.equal(G.hint(n)[1].i, 3);
  assert.equal(G.move(n, waste, found(0)), null);
  n = G.move(n, waste, found(3));
  assert.equal(String(n.found[3]), '13,14');
  assert.equal(G.move(n, waste, found(3)), null);
  n.waste.pop();
  assert.ok(G.move(n, waste, found(3)));
});
test('existing foundations remain valid and can return to the tableau', () => {
  const s = blank();
  s.found[1] = [13];
  s.piles[2] = [{ id: 1, up: true }];
  s.waste = [15];
  assert.equal(G.move(s, { kind: 'waste', i: 0 }, found(1)), null);
  const n = G.move(s, found(1), pile(2));
  assert.equal(String(n.piles[2].map(card => card.id)), '1,13');
  assert.equal(n.found[1].length, 0);
  assert.equal(s.found[1].length, 1);
});

test('foundation returns only its top card to a legal tableau column at a cost of 5', () => {
  const s={...blank(),score:35,moves:8};
  s.found[0]=[13,14];
  s.piles[1]=[{id:2,up:true}]; // black three
  s.piles[2]=[{id:15,up:true}]; // red three: wrong color
  s.piles[3]=[{id:3,up:true}]; // black four: wrong rank
  s.piles[4]=[{id:28,up:false}]; // covered
  s.found[3]=[0];
  const before=JSON.stringify(s);
  for(const dest of [pile(0),pile(2),pile(3),pile(4),found(1),found(3),{kind:'waste',i:0},{kind:'stock',i:0}])
    assert.equal(G.move(s,found(0),dest),null);
  assert.equal(G.move(s,{...found(0),j:0},pile(1)),null);
  assert.equal(G.tapDestination(s,found(0)),null);
  assert.equal(JSON.stringify(s),before);
  const back=G.recordScore(s,G.move(s,found(0),pile(1)));
  assert.deepEqual(Array.from(back.found[0]),[13]);
  assert.deepEqual(Array.from(back.piles[1],c=>c.id),[2,14]);
  assert.equal(back.moves,9);
  assert.equal(back.score,30);
  assert.equal(back.scoreDelta,-5);
  assert.equal(JSON.stringify(s),before);
  const saved=G.hydrateScores(JSON.parse(JSON.stringify({state:back,past:[s],future:[]})));
  assert.equal(saved.state.score,30);
  assert.equal(saved.state.scoreDelta,-5);
  const undone=G.undoScore(saved.state,saved.past[0]);
  assert.deepEqual(Array.from(undone.state.found[0]),[13,14]);
  assert.equal(undone.state.score,0);
  assert.equal(G.redoScore(undone.state,undone.redo).score,0);
  const king={...blank(),score:3};
  king.found[2]=Array.from({length:13},(_,i)=>i);
  const moved=G.move(king,found(2),pile(5));
  assert.equal(moved.score,0);
  assert.equal(moved.found[2].length,12);
  assert.deepEqual(Array.from(moved.piles[5],c=>c.id),[12]);
});

test('recycling costs 100; undo costs 50 and redo never refunds or charges again', () => {
  const before={...blank(),waste:[0,1],score:180};
  const recycle=G.recordScore(before,G.draw(before),100);
  assert.equal(recycle.score,80);
  assert.equal(String(recycle.stock),'1,0');
  const undone=G.undoScore(recycle,before);
  assert.equal(undone.state.score,30);
  assert.equal(String(undone.state.waste),'0,1');
  let redone=G.redoScore(undone.state,undone.redo);
  assert.equal(redone.score,30);
  for(let i=0;i<4;i++){
    const round=G.undoScore(redone,undone.state);
    redone=G.redoScore(round.state,round.redo);
    assert.equal(redone.score,0);
  }
});
test('undo reverses points from a move before charging 50; redo restores only its reversible points', () => {
  const before={...blank(),score:90,waste:[13]};
  const go=G.recordScore(before,G.move(before,{kind:'waste',i:0},found(2)));
  assert.equal(go.score,100);
  const undo=G.undoScore(go,before);
  assert.equal(undo.state.score,40);
  assert.equal(G.redoScore(undo.state,undo.redo).score,50);
  const clipped=G.undoScore({...go,score:5},before);
  assert.equal(G.redoScore(clipped.state,clipped.redo).score,5);
});
test('old and new undo/redo stacks retain only reversible scoring on refresh', () => {
  const old=G.hydrateScores({state:{score:100},past:[{score:90}],future:[{score:95},{score:100}]});
  assert.equal(old.state.scoreDelta,10);
  assert.equal(old.future[0].scoreDelta,-5);
  assert.equal(old.future[1].scoreDelta,0);
  const recycled=G.recordScore({score:180},{score:180},100);
  const restored=G.hydrateScores(JSON.parse(JSON.stringify({state:recycled,past:[{score:180,scoreDelta:0}],future:[]})));
  assert.equal(restored.state.score,80);
  assert.equal(restored.state.scoreDelta,0);
  assert.equal(G.undoScore(restored.state,restored.past[0]).state.score,30);
});

test('illustrated deck ships every face and the WebP reverse', () => {
  const deck = resolve(__dirname, '../src/assets/cards');
  const suits = ['paus','copas','espadas','ouros'];
  const ranks = ['as','2','3','4','5','6','7','8','9','10','J','Q','K'];
  const art = [...suits.flatMap(suit => ranks.map(rank => `${suit}/${rank}.webp`)), 'verso.webp'];
  for (const name of art) {
    const card = readFileSync(resolve(deck, name));
    assert.equal(card.toString('ascii', 0, 4), 'RIFF', name);
    assert.equal(card.toString('ascii', 8, 12), 'WEBP', name);
  }
});

test('a loaded Miau Luar face uses its complete printed artwork instead of HTML pips or ranks', () => {
  const styles = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.match(styles, /\.card\.illustrated>:is\(\.value,\.mid\)\{visibility:hidden\}/);
  assert.match(styles, /\.card-art\{[^}]*width:100%;height:100%;object-fit:contain/);
  assert.match(html, /img\.addEventListener\("load",\(\)=>b\.classList\.add\("illustrated"\)/);
});

test('quick foundation lookup only accepts exposed single cards and returns the first legal slot', () => {
  const s=blank();
  s.piles[0]=[{id:0,up:false},{id:14,up:true}];
  assert.equal(G.foundationFor(s,pile(0,0)),null);
  assert.equal(G.foundationFor(s,pile(0,1)),null);
  s.found[3]=[13];
  assert.equal(G.foundationFor(s,pile(0,1)).i,3);
  assert.equal(G.foundationFor(s,found(3)),null);
  s.piles[1]=[{id:13,up:true},{id:0,up:true}];
  assert.equal(G.foundationFor(s,pile(1,0)),null);
  s.waste=[39,26];
  assert.equal(G.foundationFor(s,{kind:'waste',i:0}).i,0);
  s.found[0]=[0];
  assert.equal(G.foundationFor(s,{kind:'waste',i:0}).i,1);
});
test('automatic finish plans only a complete set of legal foundation moves without mutating the board', () => {
  const s = blank();
  s.found = Array.from({length: 4}, (_, suit) => Array.from({length: 13}, (_, i) => suit * 13 + i));
  s.piles[0].push({id: s.found[0].pop(), up: true});
  s.piles[1].push({id: s.found[1].pop(), up: true});
  s.waste.push(s.found[2].pop());
  const before = JSON.stringify(s);
  const plan = G.finishPlan(s);
  assert.equal(plan.length, 3);
  assert.equal(G.won(plan.reduce((state, [a,b]) => G.move(state,a,b), s)),true);
  assert.equal(JSON.stringify(s),before);
  s.piles[1][0].up=false;
  assert.equal(G.finishPlan(s).length,0);
  s.piles[1][0].up=true;
  s.stock.push(s.waste.pop());
  assert.equal(G.finishPlan(s).length,0);
  s.waste.push(s.stock.pop(),s.found[3].pop());
  assert.equal(G.finishPlan(s).length,0);
  s.waste.pop();
  // Being able to move some exposed cards is not enough if the rest cannot finish.
  s.piles[0].unshift({id:s.found[0].pop(),up:true});
  assert.equal(G.finishPlan(s).length,0);
});
test('a completed game is added once and a new game is kept separately', () => {
  const win={id:"first",score:500};
  const results=G.addResult([],win);
  assert.equal(results.length,1);
  assert.equal(G.addResult(results,{...win,score:300}),results);
  assert.equal(G.addResult(results,{...win,id:"second"}).length,2);
});
test('retro sprite contains four rows of 13 faces and a fifth row for the back, served offline by Android', () => {
  const atlas = readFileSync(resolve(__dirname, '../src/assets/cards/retro.png'));
  assert.equal(atlas.readUInt32BE(16), 42*13);
  assert.equal(atlas.readUInt32BE(20), 60*5);
  assert.match(readFileSync(resolve(__dirname, '../src/java/MainActivity.java'), 'utf8'), /"\/cards\/retro\.png"\.equals\(path\)\) mime = "image\/png"/);
});
test('sheet import maps the 52 faces in clubs, diamonds, hearts, spades order', () => {
  for (const [suit, row] of [0,2,3,1].entries()) {
    for(let r=0;r<13;r++) assert.equal(G.xpSpriteTile(suit*13+r).join(','),r+','+row);
  }
});
test("reads a ZIP with 52 named PNGs and multiple numbered backs; ignores unrelated files", () => {
  const {zipSync,unzipSync}=require('../src/assets/vendor/fflate.js');
  const D=require('../src/assets/vendor/deck-import.js');
  const bytes=new Uint8Array([1,2,3]);
  const entries={"Windows XP/Card Back 1.png":bytes,"Windows XP/Card Back 12.png":bytes,".hidden.png":bytes,"Other/background.png":bytes};
  for(const s of ["paus","copas","espadas","ouros"]){
    for(const r of ["ás",2,3,4,5,6,7,8,9,10,"J","Q","K"])entries[s+"/"+r+".png"]=bytes;
  }
  const files=D.decompose(zipSync(entries),unzipSync);
  assert.equal(files.size,54);
  assert.deepEqual([...files.keys()].filter(Number.isInteger).sort((a,b)=>a-b),Array.from({length:52},(_,i)=>i));
  assert.deepEqual(files.get("back-12"),bytes);
  assert.equal(D.canonical("extra/card_spades_A.png"),26);
  assert.equal(D.canonical("pasta/../card_spades_A.png"),null);
  assert.throws(()=>D.decompose(zipSync({"a/cards.png":bytes,"b/cards.png":bytes}),unzipSync),/repetidos/);
  assert.throws(()=>D.decompose(zipSync({"cards.png":new Uint8Array(1048577)}),unzipSync),/grandes demais/);
  assert.throws(()=>D.pngDimensions(bytes),/PNG válido/);
});
test('landscape sizing fits both long revealed columns and mixed 19-card columns', () => {
  const cases=[Array.from({length:7},(_,i)=>({up:i===6})),Array.from({length:8},()=>({up:true})),Array.from({length:19},(_,i)=>({up:i>=6}))];
  const widths=cases.map(p=>G.landscapeCardWidth([p],840,284,5));
  assert.ok(widths[0]>widths[1]&&widths[1]>widths[2]);
  for(const [i,p] of cases.entries()){
    const w=widths[i],weight=p.slice(0,-1).reduce((sum,c)=>sum+(c.up?.23:.08),0);
    assert.ok(w*(2/.70+weight)<=284);
    assert.ok(w*7+30<=840);
  }
});

test('XP back cleanup masks only exact magenta in the 2×2 corner blocks', () => {
  const w = 71, h = 96, pixels = new Uint8ClampedArray(w * h * 4);
  const set = (x, y, rgba) => pixels.set(rgba, (y * w + x) * 4);
  const alpha = (x, y) => pixels[(y * w + x) * 4 + 3];
  const marker = [255, 0, 255, 255];
  for (const [x, y] of [[0, 0], [70, 0], [0, 95], [70, 95], [1, 0], [70, 1], [1, 95], [35, 40], [17, 0]]) {
    set(x, y, marker);
  }
  set(1, 1, [255, 60, 200, 255]);
  assert.equal(G.clearLegacyBackCorners(pixels, w, h), true);
  for (const [x, y] of [[0, 0], [70, 0], [0, 95], [70, 95], [1, 0], [70, 1], [1, 95]]) {
    assert.equal(alpha(x, y), 0);
  }
  for (const [x, y] of [[35, 40], [17, 0], [1, 1]]) assert.equal(alpha(x, y), 255);
});

test('single-pink-corner art and non-XP dimensions are unchanged', () => {
  const pixels = new Uint8ClampedArray(71 * 96 * 4);
  pixels.set([255, 0, 255, 255]);
  assert.equal(G.clearLegacyBackCorners(pixels, 71, 96), false);
  assert.equal(G.clearLegacyBackCorners(pixels, 70, 96), false);
  assert.equal(pixels[3], 255);
});

test('old 2× imports clear only corner-connected magenta, leaving neighboring artwork', () => {
  const w=142,h=192,pixels=new Uint8ClampedArray(w*h*4);
  const colors=[[255,0,255,255],[255,10,255,255]];
  const set=(x,y,c=0)=>pixels.set(colors[c],(y*w+x)*4);
  const alpha=(x,y)=>pixels[(y*w+x)*4+3];
  for(const [x,y] of [[0,0],[w-1,0],[0,h-1],[w-1,h-1],[1,0],[2,0],[3,0],[0,1],[0,2],[0,3],[3,3],[25,0],[42,42]])set(x,y);
  set(1,1,1);
  assert.equal(G.clearLegacyBackCorners(pixels,w,h),true);
  for(const [x,y] of [[0,0],[3,0],[0,3],[w-1,h-1]])assert.equal(alpha(x,y),0);
  for(const [x,y] of [[1,1],[3,3],[25,0],[42,42]])assert.equal(alpha(x,y),255);
});

test('stock flip plays exactly once after a successful draw, not when recycling or queued', () => {
  const source = html.slice(html.indexOf('let stockFlipAudio;'), html.indexOf('function tryFoundation('));
  class Audio {
    constructor(src) { assert.equal(src, 'sounds/stock-flip.wav'); }
    play() { sounds++; return Promise.resolve(); }
  }
  let sounds = 0;
  const state = blank();
  const outcome = runInNewContext(source + `
    state.stock = [12];
    requestDraw();
    requestDraw(); // recycling
    flight = { isDraw: true };
    requestDraw(); // queues, but doesn't play early
    flight = null;
    state.stock = []; state.waste = [];
    requestDraw();
    ({ queuedDraws, moves: state.moves });
  `, { Audio, Game: G, state, paused: false, pendingFinish: false, lastTap: null, flight: null,
        queuedDraws: 0, status() {}, animateFlight() {}, visualCard: () => ({}),
        apply(next) { Object.assign(state, next); return true; },
        $: () => ({ children: [{ getBoundingClientRect: () => ({}) }, {}] }) });
  assert.equal(sounds, 1);
  assert.equal(outcome.queuedDraws, 1);
  assert.equal(outcome.moves, 2);
});

test('Android routes stock sound to native playback without calling WebView Audio', async () => {
  const source = html.slice(html.indexOf('let stockFlipAudio;'), html.indexOf('function requestDraw('));
  const requests = [];
  runInNewContext(source + 'playStockFlip();', {
    location: { origin: 'https://appassets.androidplatform.net' },
    fetch(url, options) { requests.push([url, options.method]); return Promise.resolve(); },
    Audio: class { constructor() { assert.fail('WebView Audio must not be called'); } },
  });
  assert.deepEqual(requests, [['/native-stock-flip', 'POST']]);
});

test('Android gesture protection applies only to visible active gameplay', () => {
  const active = {hasGame:true,paused:false,menu:false,dialogOpen:false,hidden:false};
  assert.equal(G.protectGameGestures(active),true);
  assert.equal(G.protectGameGestures({...active,hasGame:false}),false);
  for (const field of ['paused','menu','dialogOpen','hidden']) {
    assert.equal(G.protectGameGestures({...active,[field]:true}),false,field);
  }
});

test('gesture bridge unblocks actual touch edges only while Android confirms protection', () => {
  const start = html.indexOf('window.setMiauGestureSideInsets=');
  const end = html.indexOf('function clearDrag()', start);
  assert.ok(start >= 0 && end > start);
  const calls = [];
  const sandbox = {
    window:{MiauGestures:{setPlaying:active=>calls.push(active)}},
    document:{hidden:false,body:{classList:{contains:()=>sandbox.menu}},querySelector:()=>sandbox.modal?{}:null,querySelectorAll:()=>[]},
    MutationObserver:class { observe(){} },
    Game:G,devicePixelRatio:2,innerWidth:400,leftEdge:10,rightEdge:10,
    hasGame:true,paused:false,menu:false,modal:false
  };
  runInNewContext(html.slice(start,end),sandbox);
  assert.equal(sandbox.nearEdge({pointerType:'touch',clientX:4}),true);
  sandbox.window.setMiauGestureSideInsets(30,30,true);
  assert.equal(sandbox.nearEdge({pointerType:'touch',clientX:4}),false);
  assert.equal(sandbox.nearEdge({pointerType:'touch',clientX:397}),false);
  sandbox.window.setMiauGestureSideInsets(30,30,false);
  assert.equal(sandbox.nearEdge({pointerType:'touch',clientX:397}),true);
  sandbox.window.syncMiauGameGestures();
  sandbox.paused=true; sandbox.window.syncMiauGameGestures();
  sandbox.paused=false; sandbox.modal=true; sandbox.window.syncMiauGameGestures();
  sandbox.modal=false; sandbox.window.syncMiauGameGestures();
  sandbox.menu=true; sandbox.window.syncMiauGameGestures();
  assert.deepEqual(calls,[true,false,false,true,false]);
});

test('tap chooses legal foundation, occupied column and then an empty column, without mutating the game', () => {
  const s = blank();
  const waste = { kind: 'waste', i: 0 };
  s.waste = [13];
  const snapshot = JSON.stringify(s);
  assert.equal(G.tapDestination(s, waste).kind, 'found');
  assert.equal(G.tapDestination(s, waste).i, 0);
  assert.equal(JSON.stringify(s), snapshot);
  s.waste = [14]; // red two, no compatible foundation
  s.piles[4] = [{ id: 2, up: true }];
  assert.equal(G.tapDestination(s, waste).i, 4);
  assert.ok(G.move(s,waste,G.tapDestination(s,waste)));
  s.piles[4] = [{ id: 15, up: true }];
  assert.equal(G.tapDestination(s, waste), null);
  s.waste = [25]; // king can only move to empty column
  assert.equal(G.tapDestination(s, waste).i, 0);
});

test('tap moves legal sequences, rejects covered or invalid stacks, and leaves foundations alone', () => {
  const s=blank();
  s.piles[0]=[{id:6,up:false},{id:11,up:true},{id:23,up:true}];
  s.piles[3]=[{id:25,up:true}];
  assert.equal(G.tapDestination(s,pile(0,0)),null);
  const dest=G.tapDestination(s,pile(0,1));
  assert.equal(dest.i,3);
  assert.deepEqual(Array.from(G.move(s,pile(0,1),dest).piles[3],c=>c.id),[25,11,23]);
  s.piles[0][2].id=24; // no longer alternating descending
  assert.equal(G.tapDestination(s,pile(0,1)),null);
  s.found[0]=[0];
  s.piles[1]=[{id:14,up:true}];
  assert.equal(G.tapDestination(s,found(0)),null);
});

test('controls are independent and default to traditional drag; disabling both is rejected', () => {
  const plain=x=>JSON.parse(JSON.stringify(x));
  assert.deepEqual(plain(G.controlPreferences()),{slide:true,tap:false});
  assert.deepEqual(plain(G.controlPreferences({slide:false,tap:false})),{slide:true,tap:false});
  assert.deepEqual(plain(G.toggleControl({slide:true,tap:false},"tap",true)),{slide:true,tap:true});
  assert.deepEqual(plain(G.toggleControl({slide:true,tap:true},"slide",false)),{slide:false,tap:true});
  assert.equal(G.toggleControl({slide:false,tap:true},"tap",false),null);
  assert.deepEqual(plain(G.toggleControl({slide:false,tap:true},"slide",true)),{slide:true,tap:true});
  assert.match(html,/miau-paciencia-controls-v1/);
  assert.match(html,/localStorage\.setItem\(CONTROLS_KEY,JSON\.stringify\(controls\)\)/);
});

test('tap-only rejects drags; single activation moves once; drag mode retains double tap foundation', () => {
  const callbacks={};
  const source={};
  let moves=0,foundation=0,drags=0;
  const context={window:{addEventListener:(name,fn)=>callbacks[name]=fn},
    drag:null,lastTap:null,touches:new Set(),controls:{slide:false,tap:true},
    performance:{now:()=>100},nearEdge:()=>false,
    clearDrag(){context.drag=null},key:r=>r.kind+":"+r.i+":"+r.j,
    tryTapMove(){moves++},tryFoundation(){foundation++},status(){},
    document:{elementFromPoint:()=>({closest:s=>s==="[data-ref]"?source:null}),querySelectorAll:()=>[]},
    apply(){drags++},Game:G};
  const segment=html.slice(html.indexOf('window.addEventListener("pointermove",'),html.indexOf('window.addEventListener("pointercancel",'));
  runInNewContext(segment, context);
  function reset(){context.drag={pointer:1,x:20,y:20,time:1,ref:pile(0,0),ids:[13],sources:[source],proxy:null}}
  const event={pointerId:1,clientX:20,clientY:20,pointerType:"touch"};
  reset();callbacks.pointermove({...event,clientX:45});assert.equal(context.drag,null);callbacks.pointerup({...event,clientX:45});assert.equal(moves,0);
  reset();callbacks.pointerup(event);assert.equal(moves,1);assert.equal(context.lastTap,null);
  context.controls={slide:true,tap:true};
  reset();callbacks.pointerup(event);assert.equal(moves,2);assert.equal(foundation,0);
  context.controls={slide:true,tap:false};
  reset();callbacks.pointerup(event);assert.equal(moves,2);assert.equal(foundation,0);
  reset();callbacks.pointerup(event);assert.equal(foundation,1);
  assert.equal(drags,0);
});

test('settings use distinct accessible disclosures and both switches, preserve deck and update controls', () => {
  const options=html.match(/<dialog id="options"[\s\S]*?<\/dialog>/)[0];
  assert.match(options,/<summary>Controles e acessibilidade<\/summary>/);
  assert.match(options,/<summary>Aparência<\/summary>/);
  assert.match(options,/<summary>Baralho e versos<\/summary>/);
  assert.match(options,/id="slideEnabled" type="checkbox" role="switch"/);
  assert.match(options,/id="tapEnabled" type="checkbox" role="switch"/);
  for(const id of ['deckClassic','deckLocal','importDeck','backStyle','importBack','checkAppUpdate','closeOptions'])assert.equal((options.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id);
});

test('actual pointer handlers return a foundation card only with slide and a valid drop', () => {
  const callbacks={}, boardCallbacks={};
  const makeNode=()=>({style:{},classList:{add(){},remove(){}},setAttribute(){},append(){},remove(){},
    getBoundingClientRect(){return {top:10,left:20,width:50,height:70}}});
  const ref=found(0), source=makeNode();
  source.dataset={ref:JSON.stringify(ref)};
  source.closest=sel=>sel==="[data-ref]"?source:null;
  const initial={...blank(),score:80,moves:3};
  initial.found[0]=[13,14]; initial.piles[1]=[{id:2,up:true}];
  const original=JSON.stringify(initial);
  let destination=pile(1), hit=source, saves=0;
  const context={
    window:{addEventListener:(name,fn)=>callbacks[name]=fn},
    board:{addEventListener:(name,fn)=>boardCallbacks[name]=fn},
    touches:new Set(),controls:{slide:true,tap:true},paused:false,pendingFinish:false,flight:null,
    drag:null,lastTap:null,state:initial,past:[],future:[initial],selected:null,clue:null,autoStartRemaining:0,
    performance:{now:()=>100},nearEdge:()=>false,key:r=>r.kind+":"+r.i,
    clearDrag(){context.drag=null},status(){},el:makeNode,card:makeNode,
    requestAnimationFrame:()=>1,
    document:{elementFromPoint:()=>hit,querySelectorAll:()=>[],body:{append(){}}},
    renderMove(){},renderCounters(){},scheduleFinish(){},hideNoMoves(){},queueNoMoveCheck(){},save(){saves++},Game:G,
  };
  const script=html.slice(html.indexOf('function apply(n,refs,'),html.indexOf('const board=$("piles")'));
  runInNewContext(script,context);
  const handlers=html.slice(html.indexOf('function tryTapMove(ref,source)'),html.indexOf('window.addEventListener("blur",'));
  runInNewContext(handlers,context);
  const begin={pointerId:1,clientX:20,clientY:20,pointerType:"touch",button:0,isPrimary:true,target:source};
  const end={...begin,clientX:50,clientY:50};
  function start(){hit=source;callbacks.pointerdown(begin);boardCallbacks.pointerdown(begin)}
  function drop(dest){destination=dest;hit={closest:s=>s==="[data-dest]"?{dataset:{dest:JSON.stringify(destination)}}:null};callbacks.pointerup(end)}
  function unchanged(){assert.equal(JSON.stringify(context.state),original);assert.equal(context.past.length,0);assert.equal(context.future.length,1);assert.equal(saves,0)}
  start();callbacks.pointerup(begin);unchanged(); // touch
  context.tryTapMove(ref,source);unchanged(); // keyboard activation reaches same handler
  context.controls={slide:false,tap:true};start();callbacks.pointermove(end);drop(pile(1));unchanged();
  context.controls={slide:true,tap:true};start();callbacks.pointermove(end);callbacks.pointercancel(end);drop(pile(1));unchanged();
  start();callbacks.pointermove(end);drop(pile(0));unchanged(); // non-king onto empty
  start();callbacks.pointermove(end);drop(found(1));unchanged();
  start();callbacks.pointermove(end);drop(pile(1));
  assert.equal(context.state.score,75);
  assert.equal(context.state.scoreDelta,-5);
  assert.equal(context.state.moves,4);
  assert.equal(context.state.found[0].length,1);
  assert.deepEqual(Array.from(context.state.piles[1],c=>c.id),[2,14]);
  assert.equal(context.past.length,1);assert.equal(context.future.length,0);assert.equal(saves,1);
  callbacks.pointerup(end);assert.equal(saves,1);
});

test('availability distinguishes useful moves, draw-one reachability and cycling', () => {
  const s=blank();
  s.piles[0]=[{id:12,up:true}]; // relocating an entire king pile is not progress
  assert.equal(G.moveAvailability(s).kind,'blocked');
  s.stock=[0,14]; // first draw is red two; later black ace is playable
  const before=JSON.stringify(s);
  assert.equal(G.moveAvailability(s).kind,'draw');
  assert.equal(JSON.stringify(s),before);
  s.stock=[];s.waste=[0,14]; // playable black ace only after recycle
  const key=G.noMoveKey(s);
  assert.equal(G.moveAvailability(s).kind,'draw');
  const recycled=G.draw(s);
  assert.equal(G.noMoveKey(recycled),key);
  s.waste=[14,16];s.stock=[];
  assert.equal(G.moveAvailability(s).kind,'cycle');
  s.piles[1]=[{id:2,up:true}]; // red two becomes reachable after recycling
  assert.equal(G.moveAvailability(s).kind,'draw');
  s.waste=[14];
  assert.equal(G.moveAvailability(s).kind,'move');
  assert.equal(G.moveAvailability(s).hint[0].kind,'waste');
  s.waste=[];s.stock=[];s.found[0]=[13,14];
  assert.equal(G.moveAvailability(s).kind,'loop'); // returning then re-adding the same card would repeat
  s.found[0]=[];
  s.piles[2]=[{id:8,up:false},{id:25,up:true}]; // king can uncover a card
  assert.equal(G.moveAvailability(s).kind,'move');
  assert.equal(G.moveAvailability(s).hint[0].i,2);
  const won={...blank(),found:Array.from({length:4},(_,i)=>Array.from({length:13},(_,j)=>13*i+j))};
  assert.equal(G.moveAvailability(won).kind,'won');
});

test('no useful move suggestion waits for active board and never changes the game', () => {
  const s={...blank(),moves:10,score:100,waste:[14,16]};
  const before=JSON.stringify(s);
  const nodes={noMoves:{hidden:true},noMovesText:{},stuckUndo:{},hint:{focus(){}},new:{click(){newRequests++}},undo:{click(){undoRequests++},focus(){}},stuckContinue:{},stuckNew:{}};
  let newRequests=0,undoRequests=0,queued=[],modal=false,menu=false;
  const ctx={performance,Game:G,state:s,hasGame:true,paused:false,pendingFinish:false,flight:null,drag:null,
    past:[s],noMovePending:false,noMoveTimer:null,dismissedNoMoveKey:null,activeNoMoveKey:null,$:id=>nodes[id],
    document:{hidden:false,body:{classList:{contains:()=>menu}},querySelector:()=>modal?{}:null},
    setTimeout(fn){queued.push(fn);return queued.length}};
  runInNewContext(html.slice(html.indexOf('function hideNoMoves()'),html.indexOf('function nearEdge(e)')),ctx);
  runInNewContext(html.slice(html.indexOf('$("stuckContinue").onclick'),html.indexOf('$("pause").onclick')),ctx);
  function flush(){while(queued.length)queued.shift()()}
  ctx.drag={};ctx.queueNoMoveCheck();flush();assert.equal(nodes.noMoves.hidden,true);
  ctx.drag=null;ctx.flight={};ctx.queueNoMoveCheck();flush();assert.equal(nodes.noMoves.hidden,true);
  ctx.flight=null;ctx.pendingFinish=true;ctx.queueNoMoveCheck();flush();assert.equal(nodes.noMoves.hidden,true);
  ctx.pendingFinish=false;modal=true;ctx.queueNoMoveCheck();flush();assert.equal(nodes.noMoves.hidden,true);
  modal=false;ctx.state={...s,moves:0};ctx.queueNoMoveCheck();flush();assert.equal(nodes.noMoves.hidden,true);
  ctx.state=s;ctx.queueNoMoveCheck();flush();assert.equal(nodes.noMoves.hidden,false);
  assert.match(nodes.noMovesText.textContent,/virando ou reciclando/);
  assert.equal(JSON.stringify(ctx.state),before);
  nodes.stuckContinue.onclick();assert.equal(nodes.noMoves.hidden,true);
  ctx.state=G.draw(s);ctx.queueNoMoveCheck();flush();assert.equal(nodes.noMoves.hidden,true); // same cycle
  ctx.offerNoMoves(G.moveAvailability(ctx.state),true);assert.equal(nodes.noMoves.hidden,false);
  nodes.stuckNew.onclick();assert.equal(newRequests,1);assert.equal(ctx.state.score,100); // existing confirmation is requested
  nodes.stuckUndo.onclick();assert.equal(undoRequests,1);assert.equal(nodes.noMoves.hidden,true);
  ctx.paused=true;ctx.queueNoMoveCheck();flush();assert.equal(nodes.noMoves.hidden,true);
  assert.match(html,/\$\("new"\)\.onclick=\(\)=>\{stopMotion\(\);show\(\$\("reset"\)\)\}/);
});

test('hint marks selected source and destination and clears accessibility labels', () => {
  const make=label=>{
    const classes=new Set(),attrs={'aria-label':label};
    return {dataset:{},classes,attrs,classList:{add:(...xs)=>xs.forEach(x=>classes.add(x)),remove:(...xs)=>xs.forEach(x=>classes.delete(x))},
      getAttribute:k=>attrs[k],setAttribute:(k,v)=>attrs[k]=v};
  };
  const from=make('Dois de copas'),to=make('Três de paus');
  const ctx={clue:[{kind:'waste',i:0},{kind:'piles',i:1}],document:{querySelectorAll:()=>[from,to]}};
  runInNewContext(html.slice(html.indexOf('function markHint('),html.indexOf('function container(ref)')),ctx);
  ctx.markHint(from,'source');ctx.markDestination({lastElementChild:to},{kind:'piles',i:1});
  assert.equal(from.classes.has('hint-source'),true);assert.equal(to.classes.has('hint-dest'),true);
  assert.match(from.attrs['aria-label'],/origem sugerida/);assert.match(to.attrs['aria-label'],/destino sugerido/);
  ctx.clearHintVisuals();assert.equal(from.classes.size,0);assert.equal(to.classes.size,0);
  assert.equal(from.attrs['aria-label'],'Dois de copas');assert.equal(to.attrs['aria-label'],'Três de paus');
  assert.doesNotMatch(html,/\.hinted\.hint-(?:source|dest)::after/);
});

test('restored blocked game rechecks on Continue without requiring a hint', () => {
  const state={...blank(),moves:12,score:83,waste:[14,16]};
  const initial=JSON.stringify(state);
  const nodes={paused:{},noMoves:{hidden:true},noMovesText:{},stuckUndo:{}};
  let queued=[],saved=0;
  const ctx={performance,Game:G,state,hasGame:true,paused:true,pendingFinish:false,flight:null,drag:null,
    past:[state],noMovePending:false,noMoveTimer:null,dismissedNoMoveKey:null,activeNoMoveKey:null,$:id=>nodes[id],
    document:{hidden:false,body:{classList:{contains:()=>false}},querySelector:()=>null},
    setTimeout(fn){queued.push(fn);return queued.length},close(){},syncMiauGameGestures(){},
    save(){saved++},tick(){},scheduleFinish(){assert.fail('unexpected auto-finish')},start:null};
  runInNewContext(html.slice(html.indexOf('function hideNoMoves()'),html.indexOf('function nearEdge(e)')),ctx);
  runInNewContext(html.slice(html.indexOf('function resumeGame()'),html.indexOf('function key(a)')),ctx);
  ctx.resumeGame();
  assert.equal(ctx.paused,false);
  assert.equal(queued.length,1);
  while(queued.length)queued.shift()();
  assert.equal(nodes.noMoves.hidden,false);
  assert.equal(JSON.stringify(ctx.state),initial);
  assert.equal(saved,1);
  // Do not dismantle the layout under a drag or a modal.
  assert.match(html,/body:has\(dialog\[open\]\) #noMoves,body:has\(\.drag-layer\) #noMoves\{visibility:hidden;pointer-events:none\}/);
});

test('hint declines a two-position reversal without claiming insolubility', () => {
  const a={...blank(),moves:5,score:80};
  a.piles[0]=[{id:3,up:true},{id:15,up:true}];
  a.piles[1]=[{id:29,up:true}];
  const b=G.move(a,pile(0,1),pile(1)),again=G.move(b,pile(1,1),pile(0));
  assert.ok(b&&again);
  assert.equal(G.positionKey(a),G.positionKey(again));
  assert.equal(G.moveAvailability(a).kind,'loop');
  assert.equal(G.moveAvailability(again,[a,b]).kind,'loop');
  assert.equal(G.moveAvailability(again,[a,b]).hint,undefined);
  const restored=G.hydrateScores(JSON.parse(JSON.stringify({state:again,past:[a,b],future:[]})));
  assert.equal(G.moveAvailability(restored.state,restored.past).kind,'loop');
  const undone=G.undoScore(restored.state,restored.past.at(-1));
  assert.equal(G.moveAvailability(undone.state,[a]).kind,'loop');
  assert.equal(G.moveAvailability(G.fresh(()=>0.31)).kind,'move');
});

test('search recognizes a four-position cycle and prefers real alternatives', () => {
  const a=blank();
  a.piles[0]=[{id:3,up:true},{id:15,up:true}];
  a.piles[1]=[{id:29,up:true}];
  a.piles[2]=[{id:21,up:true},{id:7,up:true}];
  a.piles[3]=[{id:47,up:true}];
  const b=G.move(a,pile(0,1),pile(1));
  const c=G.move(b,pile(2,1),pile(3));
  const d=G.move(c,pile(1,1),pile(0));
  const again=G.move(d,pile(3,1),pile(2));
  assert.equal(G.positionKey(a),G.positionKey(again));
  assert.equal(G.moveAvailability(again,[a,b,c,d]).kind,'loop');
  const draw={...again,stock:[0,27],waste:[]};
  assert.equal(G.moveAvailability(draw,[a,b,c,d]).kind,'draw');
  const before=G.positionKey(draw),reversed={...draw,stock:[27,0]};
  assert.notEqual(before,G.positionKey(reversed)); // order is meaningful
  assert.notEqual(before,G.positionKey({...draw,stock:[],waste:[0,27]}));
  const reveal={...blank(),moves:3};
  reveal.piles[0]=[{id:5,up:false},{id:15,up:true}];
  reveal.piles[1]=[{id:29,up:true}];
  reveal.piles[2]=[{id:21,up:true},{id:7,up:true}];
  reveal.piles[3]=[{id:47,up:true}];
  const revealBefore=G.positionKey(reveal);
  const suggestion=G.moveAvailability(reveal);
  assert.equal(suggestion.kind,'move');
  assert.equal(suggestion.hint[0].i,0);
  assert.equal(G.move(reveal,...suggestion.hint).piles[0][0].up,true);
  assert.equal(G.positionKey(reveal),revealBefore); // no mutation
});

test('hint selects exactly the movable tail and actual destination without badges', () => {
  const ctx={};
  runInNewContext(html.slice(html.indexOf('function hintSourceMatches('),html.indexOf('function markHint(')),ctx);
  const clue=[pile(2,3),pile(4)];
  assert.equal(ctx.hintSourceMatches(clue,pile(2,2)),false);
  assert.equal(ctx.hintSourceMatches(clue,pile(2,3)),true);
  assert.equal(ctx.hintSourceMatches(clue,pile(2,4)),true);
  assert.equal(ctx.hintSourceMatches(clue,pile(2,5)),true);
  assert.equal(ctx.hintSourceMatches(clue,pile(4,3)),false);
  assert.equal(ctx.hintSourceMatches([found(0),pile(4)],found(0)),true);
  assert.match(html,/markHint\(col\.lastElementChild,"dest"\)/);
  assert.match(html,/hintSourceMatches\(clue,ref\)/);
  assert.doesNotMatch(html,/\.hinted\.hint-(?:source|dest)::after/);
  assert.doesNotMatch(html,/animation:hint-glow/);
});

test('bounded lookahead returns a foundation card to unlock actual progress instead of reversing it', () => {
  const s=blank();
  s.found[1]=[13,14,15,16,17]; // red five on foundation
  s.piles[0]=[{id:8,up:false},{id:3,up:true}]; // black four needs red five
  s.piles[1]=[{id:5,up:true}]; // black six accepts the red five
  const previous=G.positionKey(s);
  const first=G.moveAvailability(s);
  assert.equal(first.kind,'move');
  assert.equal(first.hint[0].kind,'found');
  assert.equal(first.hint[0].i,1);
  const rearranged=G.move(s,...first.hint);
  assert.equal(rearranged.found[1].length,4);
  const advance=G.moveAvailability(rearranged,[s]);
  assert.equal(advance.kind,'move');
  assert.equal(advance.hint[0].kind,'piles');
  assert.equal(advance.hint[0].i,0);
  assert.equal(G.move(rearranged,...advance.hint).piles[0][0].up,true);
  assert.equal(G.positionKey(s),previous);
});

test('actual Dica button offers the loop notice instead of highlighting reverse moves', () => {
  const state={...blank(),moves:9,score:88};
  state.piles[0]=[{id:3,up:true},{id:15,up:true}];
  state.piles[1]=[{id:29,up:true}];
  const first=G.move(state,pile(0,1),pile(1)),next=G.move(first,pile(1,1),pile(0));
  const before=JSON.stringify(next),nodes={hint:{},stuckContinue:{},stuckNew:{},stuckUndo:{}};
  let offered=null,message='',renders=0,queued=[];
  const ctx={performance,Game:G,hasGame:true,noMovePending:false,noMoveTimer:null,state:next,past:[state,first],selected:null,clue:null,paused:false,pendingFinish:false,drag:null,flight:null,
    controls:{slide:true,tap:false},document:{hidden:false,body:{classList:{contains:()=>false}},querySelector:()=>null},$:id=>nodes[id],
    setTimeout(fn){queued.push(fn);return queued.length},
    render(){renders++},status(s){message=s},offerNoMoves(a,explicit){offered={a,explicit}}};
  runInNewContext(html.slice(html.indexOf('let availabilityJob=null'),html.indexOf('function nearEdge(e)')),ctx);
  ctx.canCheckNoMoves=()=>true;
  runInNewContext(html.slice(html.indexOf('function canCheckHint()'),html.indexOf('$("stuckContinue").onclick')),ctx);
  nodes.hint.onclick();
  assert.match(message,/Buscando/);
  while(queued.length)queued.shift()();
  assert.equal(ctx.clue,null);
  assert.equal(offered.a.kind,'loop');
  assert.equal(offered.explicit,true);
  assert.equal(renders,1);
  assert.match(message,/Não encontrei/);
  assert.equal(JSON.stringify(ctx.state),before);
  // A newly reachable card in stock is a real alternative; do not offer reset.
  ctx.state={...next,stock:[0]};offered=null;
  nodes.hint.onclick();while(queued.length)queued.shift()();
  assert.equal(ctx.clue[0].kind,'stock');assert.equal(offered,null);
});

test('seed 12 and 15 suggestions stop after sustained reversals, without claiming insolubility', () => {
  for (const seed of [12,15]) {
    let x=seed, state=G.fresh(()=>((x=(1664525*x+1013904223)>>>0)/2**32)), past=[];
    let outcome;
    for(let i=0;i<120;i++){
      outcome=G.moveAvailability(state,past);
      const next=outcome.kind==='move'?G.move(state,...outcome.hint):outcome.kind==='draw'?G.draw(state):null;
      if(!next)break;
      past.push(state);state=next;
      if(past.length>120)past.shift();
    }
    assert.ok(['stalled','uncertain','loop','cycle','blocked','won'].includes(outcome.kind), 'seed '+seed);
    assert.ok(state.moves<120, 'do not keep proposing speculative reversals for seed '+seed);
    assert.equal(outcome.hint,undefined);
  }
});
test('availability is shared, yields between UI turns, and stale jobs never publish after undo/reset',()=>{
  let queued=[],starts=0,work=0,results=[],t=0;
  const start={...blank(),moves:6},next={...blank(),moves:5};
  const Game={...G,*availabilitySteps(s){
    starts++;
    for(let i=0;i<12;i++){work++;yield;}
    return {kind:'move',hint:['test',s.moves]};
  }};
  const ctx={Game,state:start,past:[],noMovePending:false,noMoveTimer:null,
    canCheckNoMoves:()=>true,canCheckHint:()=>true,
    performance:{now:()=>t++},
    setTimeout(fn){queued.push(fn);return queued.length},
    offerNoMoves(a){results.push(['auto',a.hint[1]])},showHintResult(a){results.push(['explicit',a.hint[1]])}};
  runInNewContext(html.slice(html.indexOf('let availabilityJob=null'),html.indexOf('function nearEdge(e)')),ctx);
  ctx.queueNoMoveCheck();ctx.queueNoMoveCheck(true);ctx.queueNoMoveCheck(true);
  assert.equal(queued.length,1);assert.equal(work,0);
  queued.shift()();assert.equal(work,4);assert.equal(starts,1);assert.equal(results.length,0);
  ctx.state=next;ctx.queueNoMoveCheck();
  while(queued.length)queued.shift()();
  assert.deepEqual(results,[['auto',5]]);assert.equal(starts,2);
  ctx.queueNoMoveCheck(true);while(queued.length)queued.shift()();
  assert.deepEqual(results,[['auto',5],['explicit',5]]);assert.equal(starts,2);
  ctx.state={...blank(),moves:3};ctx.queueNoMoveCheck(true);queued.shift()();
  runInNewContext('availabilityJob=null;noMovePending=false;state={moves:0};past=[];',ctx);
  ctx.canCheckNoMoves=()=>false;
  while(queued.length)queued.shift()();
  assert.deepEqual(results,[['auto',5],['explicit',5]]);assert.equal(starts,3);
});

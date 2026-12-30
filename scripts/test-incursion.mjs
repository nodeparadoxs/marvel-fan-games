import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDb,makeEnv,loadWorker,installCacheStub} from './local-harness.mjs';
installCacheStub();
const worker=await loadWorker();
const origin='http://localhost';
function fixture(ip='198.51.100.10'){
  const db=makeDb(),env=makeEnv(db);
  async function raw(body,headers={},method='POST'){
    const opts={method,headers:{'Content-Type':'application/json','Origin':origin,'CF-Connecting-IP':ip,...headers}};
    if(method==='POST')Object.assign(opts,{body,duplex:'half'});
    const res=await worker.fetch(new Request(origin+'/api/incursion',opts),env,{waitUntil(){}});
    return {status:res.status,...await res.json()};
  }
  const request=(token,data={})=>raw(JSON.stringify({token,...data}));
  async function call(token,data={},status=200){
    const r=await request(token,data);
    assert.equal(r.status,status,JSON.stringify(r));
    return r;
  }
  const create=(token=crypto.randomUUID(),nonce=crypto.randomUUID())=>call(token,{create:nonce});
  const state=id=>JSON.parse(db.prepare('SELECT state FROM incursions WHERE id=?').get(id).state);
  const update=(id,s)=>db.prepare('UPDATE incursions SET state=?,version=version+1 WHERE id=?').run(JSON.stringify(s),id);
  return {db,env,raw,request,call,create,state,update};
}
test('two agents share all ten rounds, break ties, reveal once and score once per round',async()=>{
 const f=fixture(),host=crypto.randomUUID(),guest=crypto.randomUUID();
 const {id}=await f.create(host);
 const deck=f.state(id).deck;
 assert.deepEqual(deck.map(q=>q.game),['Trivia','Frame Guess','Blurry Hero','Box Office Duel','Finish the Quote','Assemble 4×4','Sacred Timeline','Who Said It?','Emoji Plot','Cast the Hero']);
 const op=crypto.randomUUID();
 let expected=0;
 for(let round=0;round<deck.length;round++){
   const q=deck[round];
   assert.ok(q.options.length>=2&&q.options.length<=4);
   assert.equal(new Set(q.options).size,q.options.length);
   assert.ok(q.key>=0&&q.key<q.options.length);
   const vote=round===0?(q.key+1)%q.options.length:q.key;
   const first=await f.call(host,{id,round,vote});
   assert.equal(first.key,undefined);assert.equal(first.host,true);
   const other=await f.call(guest,{id,round,vote:(vote+1)%q.options.length,...(!round?{text:'Ready',op}:{})});
   assert.equal(other.key,undefined);assert.equal(other.leader,-1);assert.equal(other.host,false);
   if(!round){
     const replay=await f.call(guest,{id,round,text:'Ready',op});
     assert.equal(replay.chat.length,1);
     await f.call(guest,{id,round,text:'Too quick',op:crypto.randomUUID()},429);
   }
   assert.equal((await f.call(host,{id,round,action:'resolve'})).key,undefined);
   await f.call(guest,{id,round,vote});
   assert.equal((await f.call(guest,{id,round,action:'resolve'})).key,undefined);
   const result=await f.call(host,{id,round,action:'resolve'});
   expected+=vote===q.key?1:-1;
   assert.equal(result.score,expected);
   assert.equal(result.key,q.key);
   assert.equal(result.chat.length,round===0?1:0);
   assert.equal(result.counts[vote],2);
   assert.equal((await f.call(host,{id,round,action:'resolve'})).score,expected);
   const next=await f.call(host,{id,round,action:'next'});
   assert.equal(next.round,Math.min(9,round+1));
 }
 assert.equal(f.db.prepare('SELECT finished FROM incursions WHERE id=?').get(id).finished,1);
});
test('all selected database clues avoid current ±1 UTC daily content',async()=>{
 const f=fixture();
 const {id}=await f.create();
 const questions=f.state(id).deck;
 const schedule=f.db.prepare("SELECT * FROM daily_schedule WHERE puzzle_date BETWEEN date('now','-1 day') AND date('now','+1 day')").all();
 const ids=(field)=>new Set(schedule.flatMap(x=>field.endsWith('_json')?JSON.parse(x[field]):[x[field]]));
 const answer=(index)=>questions[index].options[questions[index].key];
 const movieIds=f.db.prepare('SELECT id FROM content_movies WHERE title=?').all(answer(1)).map(x=>x.id);
 assert.ok(!movieIds.some(x=>ids('frame_movie_id').has(x)));
 const frameUrl=f.db.prepare('SELECT source_url FROM image_proxy_tokens WHERE token=?').get(questions[1].picture.split('/').at(-1)).source_url;
 const movie=f.db.prepare('SELECT * FROM content_movies WHERE title=?').get(answer(1));
 assert.ok((movie.frame1_url===frameUrl&&!movie.frame1_contains_title_character)||(movie.frame2_url===frameUrl&&movie.frame2_contains_title_character===0)||f.db.prepare('SELECT id FROM content_frame_scenes WHERE movie_id=? AND image_url=?').get(movie.id,frameUrl));
 const heroIds=f.db.prepare('SELECT id FROM content_characters WHERE name=?').all(answer(2)).map(x=>x.id);
 assert.ok(!heroIds.some(x=>ids('blur_char_id').has(x)||ids('zoom_char_id').has(x)));
 const triviaIds=f.db.prepare('SELECT id FROM content_trivia WHERE question=?').all(questions[0].prompt).map(x=>x.id);
 assert.ok(!triviaIds.some(x=>ids('trivia_ids_json').has(x)));
 for(const row of f.db.prepare('SELECT * FROM content_quotes').all()){
  if(ids('quote_ids_json').has(row.id)){
   assert.notEqual(questions[4].prompt,row.prefix+' ___ '+row.suffix);
   assert.notEqual(questions[7].prompt,row.prefix+' '+row.missing_phrase+' '+row.suffix);
  }
 }
 assert.match(questions[1].picture,/^\/api\/img\/[a-f0-9]+$/);
 assert.match(questions[2].picture,/^\/api\/img\/[a-f0-9]+$/);
 assert.equal(f.db.prepare('SELECT variant FROM image_proxy_tokens WHERE token=?').get(questions[2].picture.split('/').at(-1)).variant,'blur');
});
test('rejects cross-origin, malformed identifiers, missing nonce, invalid body and oversized streamed JSON',async()=>{
 const f=fixture(),host=crypto.randomUUID(),valid=JSON.stringify({token:host,create:crypto.randomUUID()});
 assert.equal((await f.raw(valid,{'Origin':'https://elsewhere.test'})).status,403);
 assert.equal((await f.raw(valid,{'Sec-Fetch-Site':'cross-site'})).status,403);
 assert.equal((await f.raw(valid,{},'GET')).status,405);
 assert.equal((await f.raw(valid,{'Content-Type':'text/plain'})).status,400);
 assert.equal((await f.raw('null')).status,400);
 assert.equal((await f.request('------------------------------------',{create:crypto.randomUUID()})).status,400);
 assert.equal((await f.request(host)).status,400);
 assert.equal((await f.request(host,{id:'bad',create:crypto.randomUUID()})).status,400);
 const stream=new ReadableStream({start(c){for(let i=0;i<24;i++)c.enqueue(new Uint8Array(128));c.close()}});
 assert.equal((await f.raw(stream)).status,400);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM incursions').get().n,0);
 const {id}=await f.create(host);
 assert.equal((await f.call(host,{id,round:0,vote:4},400)).status,400);
 assert.equal((await f.call(host,{id,vote:0},400)).status,400);
 assert.equal((await f.call(host,{id,round:0,text:'hello'},400)).status,400);
});
test('room creation is idempotent and a creator cannot reserve unlimited rooms',async()=>{
 const f=fixture(),host=crypto.randomUUID(),nonce=crypto.randomUUID();
 const first=await f.create(host,nonce),second=await f.create(host,nonce);
 assert.equal(first.id,second.id);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM incursions').get().n,1);
 await f.create(host);await f.create(host);
 await f.call(host,{create:crypto.randomUUID()},429);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM incursions').get().n,3);
});
test('room limits to sixteen agents, releases disconnected leases and transfers host',async()=>{
 const f=fixture(),host=crypto.randomUUID(),guest=crypto.randomUUID();
 const {id}=await f.create(host);
 const g=await f.call(guest,{id,round:0,vote:0});
 assert.equal(g.agent,2);assert.equal(g.host,false);
 await f.call(host,{id,round:0,vote:1});
 let state=f.state(id);
 state.players[0].seen=Date.now()-40_000;
 f.update(id,state);
 const promoted=await f.call(guest,{id});
 assert.equal(promoted.host,true);assert.equal(promoted.players,1);
 assert.equal(promoted.counts[1],0);
 assert.equal((await f.call(host,{id})).host,false);
 for(let i=0;i<14;i++)await f.call(crypto.randomUUID(),{id});
 const extra=crypto.randomUUID();
 await f.call(extra,{id},409);
 state=f.state(id);state.players.at(-1).seen=Date.now()-100_000;f.update(id,state);
 const joined=await f.call(extra,{id});
 assert.equal(joined.seats,16);
 f.db.prepare('UPDATE incursions SET expires=? WHERE id=?').run(Date.now()-1,id);
 await f.call(guest,{id},404);
});
test('missing eligible content returns graceful 503 and frees creation reservation',async()=>{
 const f=fixture();
 f.db.prepare('UPDATE content_trivia SET active=0').run();
 const r=await f.call(crypto.randomUUID(),{create:crypto.randomUUID()},503);
 assert.equal(r.code,'busy');
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM incursions').get().n,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDb,makeEnv,loadWorker,installCacheStub} from './local-harness.mjs';
installCacheStub();
const worker=await loadWorker(),origin='http://localhost';
function fixture(){
 const db=makeDb(),env=makeEnv(db);
 async function call(token,data={},expected=200,originHeader=origin){
  const response=await worker.fetch(new Request(origin+'/api/incursion/v2',{method:'POST',headers:{'Content-Type':'application/json',Origin:originHeader,'CF-Connecting-IP':'198.51.100.44'},body:JSON.stringify({token,...data})}),env,{waitUntil(){}});
  const result=await response.json();assert.equal(response.status,expected,JSON.stringify(result));return result;
 }
 const state=id=>JSON.parse(db.prepare('SELECT state FROM incursions WHERE id=?').get(id).state);
 const save=(id,s)=>db.prepare('UPDATE incursions SET state=?,version=version+1 WHERE id=?').run(JSON.stringify(s),id);
 const advance=id=>{const s=state(id);s.deadline=Date.now()-1;save(id,s)};
 return {db,call,state,save,advance};
}
test('private friend lobby, join any Earth, public switch, real ready/start, chat and hidden key',async()=>{
 const f=fixture(),tokens=Array.from({length:5},()=>crypto.randomUUID()),nonce=crypto.randomUUID();
 const host=await f.call(tokens[0],{create:nonce,team:2,open:false});
 const id=host.id;
 assert.match(id,/^v2r-/);assert.equal(host.me.team,2);assert.equal(host.public,false);
 assert.equal((await f.call(tokens[0],{create:nonce,team:2,open:false})).id,id);
 assert.equal((await f.call(tokens[1],{action:'find'})).id,null);
 const peek=await f.call(tokens[1],{id});assert.equal(peek.me,null);assert.equal(peek.question,null);
 let friend=await f.call(tokens[1],{id,action:'join',team:0});assert.equal(friend.me.team,0);
 assert.equal((await f.call(tokens[1],{id,action:'public',open:true})).public,false);
 await f.call(tokens[0],{id,action:'public',open:true});
 assert.equal((await f.call(tokens[2],{action:'find'})).id,id);
 await f.call(tokens[2],{id,action:'join',team:1});
 await f.call(tokens[3],{id,action:'join',team:3});
 await f.call(tokens[0],{id,action:'start'},409);
 for(let n=0;n<4;n++)await f.call(tokens[n],{id,action:'ready',ready:true});
 assert.equal((await f.call(tokens[0],{id})).canStart,true);
 const r=await f.call(tokens[0],{id,action:'start'});
 assert.equal(r.phase,'question');assert.equal(r.public,false);assert.equal(r.question.key,undefined);
 assert.equal(new Set(f.state(id).deck.map(q=>q.game)).size,10);
 assert.equal((await f.call(tokens[4],{action:'find'})).id,null);
 assert.equal((await f.call(tokens[4],{id})).question,null);
 await f.call(tokens[4],{id,action:'join',team:1},409);
 const op=crypto.randomUUID();
 const c=await f.call(tokens[1],{id,action:'chat',text:'Good luck',op});assert.equal(c.chat.length,1);
 assert.equal((await f.call(tokens[1],{id,action:'chat',text:'Good luck',op})).chat.length,1);
 const vote=f.state(id).deck[0].key;
 await f.call(tokens[1],{id,action:'vote',round:0,vote});
 const v=await f.call(tokens[1],{id,action:'vote',round:0,vote:(vote+1)%r.question.options.length});
 assert.equal(v.vote,vote);assert.equal(v.question.key,undefined);
 assert.deepEqual(Object.keys(v.players[0]).sort(),['agent','answered','online','ready','team']);
});
test('first actual contact destroys only two, round accuracy normalized across team sizes, 2 remain and sudden death finishes',async()=>{
 const f=fixture(),tokens=Array.from({length:5},()=>crypto.randomUUID()),id=(await f.call(tokens[0],{create:crypto.randomUUID(),team:0})).id;
 for(let n=1;n<5;n++)await f.call(tokens[n],{id,action:'join',team:n===4?0:n});
 for(const t of tokens)await f.call(t,{id,action:'ready',ready:true});
 await f.call(tokens[0],{id,action:'start'});
 let s=f.state(id);
 // Earth 0 has two players (one right); Earths 1 and 2 miss; Earth 3 is perfect.
 let pair;
 for(let round=0;round<8;round++){
  s=f.state(id);const q=s.deck[s.round%s.deck.length],wrong=(q.key+1)%q.options.length;
  for(let n=0;n<tokens.length;n++)await f.call(tokens[n],{id,action:'vote',round:s.round,vote:n===0||n===3?q.key:wrong});
  f.advance(id);
  const reveal=await f.call(tokens[0],{id});assert.equal(reveal.phase,'reveal');assert.equal(reveal.question.key,q.key);
  assert.equal(reveal.teams[0].last,.5);assert.equal(reveal.teams[3].last,1);
  const replay=await f.call(tokens[1],{id});assert.deepEqual(replay.teams,reveal.teams);
  if(reveal.collision.length){
    assert.deepEqual(reveal.collision,[1,2]);assert.equal(reveal.teams.filter(x=>x.eliminated).length,2);
    const [a,b]=reveal.collision.map(i=>reveal.teams[i]);assert.ok(Math.abs(Math.hypot(a.x-b.x,a.y-b.y)-15.5)<.001);
    pair=reveal.finalPair;f.advance(id);
    const intro=await f.call(tokens[0],{id});assert.equal(intro.sudden,true);assert.equal(intro.phase,'intermission');assert.equal(intro.question,null);assert.ok(intro.deadline-intro.serverNow>=3500);assert.deepEqual(pair,[0,3]);assert.equal(intro.teams[0].damage,0);
    const other=await f.call(tokens[3],{id});assert.equal(other.phase,'intermission');assert.equal(other.deadline,intro.deadline);assert.equal(other.question,null);
    f.advance(id);const sudden=await f.call(tokens[0],{id});assert.equal(sudden.phase,'question');assert.equal(sudden.sudden,true);assert.ok(sudden.deadline-sudden.serverNow>=14900);break;
  }
  f.advance(id);await f.call(tokens[0],{id});
 }
 assert.ok(pair,'expected a collision');
 s=f.state(id);let q=s.deck[s.round%s.deck.length];let wrong=(q.key+1)%q.options.length;
 // Attempt from eliminated agent is ignored.
 const eliminated=await f.call(tokens[1],{id,action:'vote',round:s.round,vote:q.key});assert.equal(eliminated.vote,undefined);
 // Both finalists tie: do not eliminate both.
 for(const n of [0,3,4])await f.call(tokens[n],{id,action:'vote',round:s.round,vote:wrong});
 f.advance(id);let r=await f.call(tokens[0],{id});assert.equal(r.winner,null);assert.equal(r.teams.filter(x=>x.eliminated).length,2);
 f.advance(id);await f.call(tokens[0],{id});
 s=f.state(id);q=s.deck[s.round%s.deck.length];wrong=(q.key+1)%q.options.length;
 for(const n of [0,3,4])await f.call(tokens[n],{id,action:'vote',round:s.round,vote:n===3?q.key:wrong});
 f.advance(id);r=await f.call(tokens[0],{id});assert.equal(r.winner,3);
 f.advance(id);r=await f.call(tokens[0],{id});assert.equal(r.phase,'finished');assert.equal(r.winner,3);assert.equal(r.teams.filter(x=>!x.eliminated).length,1);
});
test('practice isolated, no fake agents in live rooms, limits, host promotion and invalid origins',async()=>{
 const f=fixture(),host=crypto.randomUUID(),other=crypto.randomUUID();
 const p=await f.call(host,{create:crypto.randomUUID(),team:0,practice:true,open:true});assert.equal(p.practice,true);assert.equal(p.public,false);
 await f.call(other,{id:p.id},403);
 assert.equal((await f.call(other,{action:'find'})).id,null);
 await f.call(host,{id:p.id,action:'ready',ready:true});const launched=await f.call(host,{id:p.id,action:'start'});
 assert.equal(launched.eligible,4);assert.equal(launched.locked,3);assert.equal(launched.players.length,1);
 const r=await f.call(host,{create:crypto.randomUUID(),team:0});
 for(let n=0;n<3;n++)await f.call(crypto.randomUUID(),{id:r.id,action:'join',team:0});
 await f.call(other,{id:r.id,action:'join',team:0},409);
 await f.call(other,{id:r.id,action:'join',team:1});
 let s=f.state(r.id);s.players[0].seen=Date.now()-41_000;f.save(r.id,s);
 const guest=s.players[1];assert.notEqual(guest.hash,s.host);
 await f.call(other,{id:r.id});s=f.state(r.id);assert.equal(s.host,guest.hash);
 await f.call(other,{id:r.id},403,'https://third-party.test');
 await f.call(other,{id:r.id,action:'vote',round:0,vote:7},400);
 const old=await worker.fetch(new Request(origin+'/api/incursion',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify({id:r.id,token:other})}),makeEnv(f.db),{waitUntil(){}});assert.equal(old.status,400);
});
test('public matchmaking starts real search on ready, fills after three seconds and launches automatically',async()=>{
 const f=fixture(),host=crypto.randomUUID();
 const r=await f.call(host,{create:crypto.randomUUID(),team:0,open:true}),id=r.id;
 assert.equal(r.queueAt,0);assert.equal(r.aiFilled,0);
 let q=await f.call(host,{id,action:'ready',ready:true});
 assert.ok(q.queueAt>0);assert.equal(q.aiFilled,0);assert.equal(q.phase,'lobby');
 function elapsed(ms){let s=f.state(id);s.queueAt=Date.now()-ms;f.save(id,s)}
 elapsed(2500);q=await f.call(host,{id});assert.equal(q.aiFilled,0);assert.equal(q.filled.filter(n=>n>0).length,1);
 elapsed(3100);q=await f.call(host,{id});assert.equal(q.aiFilled,1);assert.equal(q.filled.filter(n=>n>0).length,2);
 elapsed(4200);q=await f.call(host,{id});assert.equal(q.aiFilled,2);
 elapsed(5300);q=await f.call(host,{id});assert.equal(q.aiFilled,3);assert.equal(q.filled.filter(n=>n>0).length,4);assert.ok(q.launchAt>q.serverNow);
 assert.equal(q.players.length,1);assert.equal(q.counts.reduce((a,b)=>a+b,0),1);assert.equal(q.phase,'lobby');
 let s=f.state(id);s.launchAt=Date.now()-1;f.save(id,s);
 q=await f.call(host,{id});assert.equal(q.phase,'question');assert.equal(q.eligible,4);assert.equal(q.locked,0);assert.equal(q.question.key,undefined);assert.equal(q.players.length,1);
 s=f.state(id);assert.equal(s.planned.length,3);assert.ok(s.planned.every(v=>v.at>Date.now()&&v.vote>=0&&v.vote<s.deck[0].options.length));
 const first=s.planned[0];s.planned[0].at=Date.now()-1;f.save(id,s);
 q=await f.call(host,{id});assert.equal(q.locked,1);assert.equal(q.vote,undefined);assert.equal(q.question.key,undefined);assert.equal(f.state(id).votes[first.hash],first.vote);
});
test('private waiting stays bot-free; opening after friend joins fills empty worlds; real join replaces provisional challenger',async()=>{
 const f=fixture(),host=crypto.randomUUID(),friend=crypto.randomUUID(),guest=crypto.randomUUID();
 const {id}=await f.call(host,{create:crypto.randomUUID(),team:0});
 await f.call(host,{id,action:'ready',ready:true});
 let s=f.state(id);s.queueAt=Date.now()-6000;f.save(id,s);
 let r=await f.call(host,{id});assert.equal(r.aiFilled,0);assert.equal(r.launchAt,0);assert.equal(r.queueAt,0);
 await f.call(friend,{id,action:'join',team:1});await f.call(friend,{id,action:'ready',ready:true});
 r=await f.call(host,{id,action:'public',open:true});assert.ok(r.queueAt>0);assert.equal(r.aiFilled,0);
 s=f.state(id);s.queueAt=Date.now()-5100;f.save(id,s);
 r=await f.call(host,{id});assert.equal(r.aiFilled,2);assert.ok(r.launchAt>r.serverNow);
 r=await f.call(guest,{id,action:'join',team:2});assert.equal(r.aiFilled,1);assert.equal(r.launchAt,0);assert.equal(r.me.team,2);assert.equal(r.players.length,3);assert.equal(r.phase,'lobby');
 await f.call(host,{id,action:'public',open:false});r=await f.call(friend,{id});assert.equal(r.aiFilled,0);assert.equal(r.queueAt,0);assert.equal(r.launchAt,0);
 assert.equal((await f.call(guest,{action:'find'})).id,null);
});

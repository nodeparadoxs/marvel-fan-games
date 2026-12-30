import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDb,makeEnv,loadWorker,installCacheStub } from './local-harness.mjs';
installCacheStub();
const worker=await loadWorker();
const db=makeDb(),env=makeEnv(db),ctx={waitUntil:()=>{}};
const orig=Date.now;let now=orig();
Date.now=()=>now;
const tokens=Array.from({length:7},(_,i)=>(i+1).toString(16).repeat(32));
async function call(action,i=0,data={}){
  const res=await worker.fetch(new Request('http://localhost/api/gauntlet/'+action,{method:action==='presence'?'GET':'POST',headers:{'Content-Type':'application/json','CF-Connecting-IP':'test-'+i},...(action==='presence'?{}:{body:JSON.stringify({token:tokens[i],...data})})}),env,ctx);
  return {status:res.status,...await res.json()};
}
function stored(){return JSON.parse(db.prepare('SELECT rooms_json FROM live_gauntlet_state').get().rooms_json)}
test('five simultaneous real players, same question, no spoilers, shared 2s reveal and ten-round leaderboard',async()=>{
  const result=await Promise.all(tokens.slice(0,5).map((_,i)=>call('join',i)));
  assert.ok(result.every(x=>x.status===200),JSON.stringify(result));
  const all=await Promise.all(tokens.slice(0,5).map((_,i)=>call('sync',i)));
  assert.ok(all.every(r=>r.room.id===all[0].room.id&&r.room.phase==='question'&&r.room.players.length===5));
  assert.equal(stored()[0].players.filter(p=>p.bot).length,0);
  assert.equal(all[0].room.question.correctIndex,undefined);
  assert.equal(all[0].room.question.explanation,undefined);assert.equal(all[0].room.review,null);
  assert.equal((await call('sync',5)).room,null);
  const tiers=stored()[0].questions.map(q=>q.tier);
  assert.deepEqual(tiers,['easy','easy','easy','medium','medium','medium','hard','hard','hard','deep']);
  let room=all[0].room;
  for(let q=0;q<10;q++){
    const question=stored()[0].questions[q];
    const wrong=(question.correctIndex+1)%question.options.length;
    const answers=await Promise.all(tokens.slice(0,5).map((_,i)=>call('answer',i,{room:room.id,index:q,option:i<3?question.correctIndex:wrong})));
    assert.ok(answers.every(x=>x.status===200),JSON.stringify(answers));
    const lock=await call('sync',0);
    assert.equal(lock.room.phase,'lock');
    assert.equal(lock.room.question.correctIndex,undefined);
    assert.equal((await call('answer',0,{room:room.id,index:q,option:wrong})).status,409);
    now+=1999; assert.equal((await call('sync',0)).room.phase,'lock');
    now++;const revealed=await call('sync',0);
    assert.equal(revealed.room.phase,'reveal');assert.equal(revealed.room.question.correctIndex,question.correctIndex);
    assert.equal(revealed.room.leaderboard[0].score,q+1);
    assert.equal(revealed.room.leaderboard[3].score,0);
    assert.equal(revealed.room.leaderboard[1].rank,1);
    now+=5000;room=(await call('sync',0)).room;
    assert.equal(room.phase,q===9?'finished':'question');
  }
  assert.equal(room.players.find(p=>p.you).score,10);assert.equal(room.review.length,10);assert.ok(room.review.every(a=>a.won&&a.picked===a.correct));
});
test('20s fallback uses AI seats, valid delays and errors; missed answer receives zero',async()=>{
  const j=await call('join',5); assert.equal(j.room.phase,'lobby');assert.equal(j.room.players.length,1);
  const snapshot=await call('presence');assert.equal(snapshot.waiting,1);assert.equal(snapshot.remainingMs,20000);
  now+=19999;assert.equal((await call('presence')).remainingMs,1);assert.equal((await call('sync',5)).room.phase,'lobby');
  now++;let room=(await call('sync',5)).room;
  assert.equal(room.phase,'question');assert.equal(room.players.length,5);assert.deepEqual(await call('presence'),{status:200,waiting:0,remainingMs:0});
  const r=stored().find(r=>r.id===room.id);
  assert.equal(r.players.filter(p=>p.bot).length,4);
  assert.ok(r.players.filter(p=>p.bot).every(p=>p.skill>=.49&&p.skill<=.81));
  assert.ok(Object.values(r.botPlans).every(p=>p.at>=r.started+1800&&p.at<r.deadline));
  now+=14000;room=(await call('sync',5)).room;assert.equal(room.phase,'lock');
  now+=2000;room=(await call('sync',5)).room;assert.equal(room.phase,'reveal');assert.equal(room.players.find(p=>p.you).score,0);
  now+=5000;room=(await call('sync',5)).room;
  assert.equal(room.index,1);
  assert.equal((await call('answer',5,{room:room.id,index:0,option:0})).status,409);
  assert.equal((await call('answer',5,{room:'forged',index:1,option:0})).status,409);
  assert.equal((await call('react',5,{room:room.id,text:'Nice!'})).status,200);
  assert.equal((await call('react',5,{room:room.id,text:'<script>bad</script>'})).status,409);
  assert.equal((await call('leave',5)).room,null);
  assert.equal((await call('sync',5)).room,null);
  assert.equal((await call('join',6)).room.phase,'lobby');
  assert.equal((await call('leave',6)).room,null);
  assert.deepEqual(await call('presence'),{status:200,waiting:0,remainingMs:0});
});
test('auth isolation, cross-origin and oversized messages are rejected',async()=>{
  const cross=await worker.fetch(new Request('http://localhost/api/gauntlet/join',{method:'POST',headers:{Origin:'https://elsewhere.example','Content-Type':'application/json'},body:JSON.stringify({token:tokens[0]})}),env,ctx);
  assert.equal(cross.status,403);
  const large=await worker.fetch(new Request('http://localhost/api/gauntlet/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:'x'.repeat(2000)})}),env,ctx);
  assert.equal(large.status,413);
});
test.after(()=>{Date.now=orig});

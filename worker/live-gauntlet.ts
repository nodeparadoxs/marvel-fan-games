import type { Env, UserRow } from './types';
import { sha256Hex, randomId } from './crypto';
import { newRoom, person, advance, choose, startRoom, view, REACTIONS, LEASE, type Room, type Question, type Tier } from '../src/live/engine';
const CAP=16;
const TIERS: [Tier,number][]=[['easy',3],['medium',3],['hard',3],['deep',1]];
interface Row {version:number;rooms_json:string}
const respond=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
async function questionSet(env:Env):Promise<Question[]> {
  // Avoid exposing any Daily trivia from the adjacent timezone dates.
  const dates=[-1,0,1].map(n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10));
  const sched=await env.DB.prepare('SELECT trivia_ids_json FROM daily_schedule WHERE puzzle_date IN (?,?,?)').bind(...dates).all<{trivia_ids_json:string}>();
  const excludes=[...new Set((sched.results||[]).flatMap(r=>JSON.parse(r.trivia_ids_json) as string[]))];
  const parts=await Promise.all(TIERS.map(async ([tier,n])=>{
    const sql='SELECT id,tier,question,options_json,correct_index,explanation,franchise FROM content_trivia WHERE active=1 AND tier=?'+(excludes.length?' AND id NOT IN ('+excludes.map(()=>'?').join(',')+')':'')+' ORDER BY RANDOM() LIMIT '+n;
    const rows=await env.DB.prepare(sql).bind(tier,...excludes).all<any>();
    return (rows.results||[]).map(r=>{
      const options=JSON.parse(r.options_json) as string[];
      const order=options.map((_,i)=>i);
      for(let i=order.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
      return {id:r.id,tier,question:r.question,options:order.map(i=>options[i]),correctIndex:order.indexOf(r.correct_index),explanation:r.explanation,franchise:r.franchise};
    });
  }));
  const qs=parts.flat();
  if(qs.length!==10||qs.some(q=>q.correctIndex<0||q.options.length<2)) throw new Error('Not enough trivia available');
  return qs;
}
// No answer or other room data is delivered before its reveal. The SQL compare-and-swap
// makes joins, submissions and scoring atomic even across Worker isolates.
export async function liveGauntlet(request:Request,env:Env,user:UserRow|null):Promise<Response>{
  const path=new URL(request.url).pathname;
  const action=path.split('/').at(-1);
  if(action==='presence'&&request.method==='GET'){
    const row=await env.DB.prepare('SELECT rooms_json FROM live_gauntlet_state WHERE id=1').first<{rooms_json:string}>();
    if(!row)return respond({waiting:0,remainingMs:0});
    const now=Date.now(), rooms=JSON.parse(row.rooms_json) as Room[];
    const lobby=rooms.find(r=>r.phase==='lobby'&&r.deadline>now);
    const players=lobby?.players.filter(p=>now-p.lastSeen<LEASE)??[];
    const remainingMs=lobby&&players.length?Math.max(0,Math.min(lobby.deadline,...players.map(p=>p.lastSeen+LEASE))-now):0;
    return respond({waiting:remainingMs>0?players.length:0,remainingMs});
  }
  if(request.method!=='POST'||!['join','sync','answer','leave','react'].includes(action||''))return respond({error:'Not found'},404);
  if(request.headers.get('Origin')&&request.headers.get('Origin')!==new URL(request.url).origin)return respond({error:'Cross-origin request'},403);
  if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json')return respond({error:'Expected JSON'},415);
  let body:any;
  try {
    const reader=request.body?.getReader();if(!reader)return respond({error:'Missing body'},400);
    let size=0;const chunks:Uint8Array[]=[];
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1024){await reader.cancel();return respond({error:'Request too large'},413)}chunks.push(value)}
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
    body=JSON.parse(new TextDecoder().decode(bytes));
  } catch {return respond({error:'Invalid JSON'},400)}
  if(!body||typeof body!=='object'||!user&&(!/^[a-f0-9]{32}$/i.test(body.token||'')||typeof body.token!=='string'))return respond({error:'Invalid player session'},400);
  const id=user?'u:'+user.id:'g:'+await sha256Hex(body.token);
  const name=user?.username||'Avenger '+id.slice(-4).toUpperCase();
  let questions:Question[]|undefined;
  for(let attempt=0;attempt<14;attempt++){
    const row=await env.DB.prepare('SELECT version,rooms_json FROM live_gauntlet_state WHERE id=1').first<Row>();
    if(!row)return respond({error:'Live arena is not initialized'},503);
    const now=Date.now();let rooms=JSON.parse(row.rooms_json) as Room[];
    const before=rooms.length;
    // Finish active rooms without clients; expire results after five minutes.
    let dirty=false;
    for(const r of rooms)dirty=advance(r,now)||dirty;
    rooms=rooms.filter(r=>r.phase==='lobby'?r.players.length>0:r.phase==='finished'?now-(r.ended??now)<300000:now-r.started<600000);
    dirty=dirty||before!==rooms.length;
    let room=rooms.find(r=>r.players.some(p=>p.id===id&&!p.left));
    let error: {error:string;status:number}|undefined;
    if(action==='join'){
      if(room?.phase==='finished'){rooms=rooms.filter(r=>r!==room||r.players.some(p=>p.id!==id&&!p.bot&&!p.left));if(rooms.includes(room)){room.players.find(p=>p.id===id)!.left=true}room=undefined;dirty=true}
      if(!room){
        // One open lobby at a time, multiple simultaneous five-seat matches.
        room=rooms.find(r=>r.phase==='lobby'&&r.players.length<5&&r.deadline>now);
        if(room){room.players.push(person(id,name,now));dirty=true}
        else if(rooms.length<CAP){room=newRoom(randomId('live'),person(id,name,now),now);rooms.push(room);dirty=true}
        else error={error:'All arenas are busy. Try again shortly.',status:503};
      }
    }
    if(room){
      const p=room.players.find(p=>p.id===id&&!p.left)!;
      if(room.phase==='lobby'&&now-p.lastSeen>=8000){p.lastSeen=now;dirty=true}
      if(action==='leave'){
        if(room.phase==='lobby'){room.players=room.players.filter(p=>p.id!==id)}
        else p.left=true;
        if(!room.players.some(p=>!p.bot&&!p.left))rooms=rooms.filter(r=>r!==room);
        room=undefined;dirty=true;
      } else if(action==='answer'){
        if(body.room!==room.id||!choose(room,id,body.index,body.option,now))error={error:'Answer is already locked or the round has moved on.',status:409};
        else dirty=true;
      } else if(action==='react'){
        if(body.room!==room.id||!REACTIONS.includes(body.text)||room.reactions.some(r=>r.player===p.name&&now-r.at<2200))error={error:'Reaction unavailable. Try again shortly.',status:409};
        else {room.reactions.push({player:p.name,text:body.text,at:now});room.reactions=room.reactions.slice(-12);dirty=true}
      }
    } else if(action==='answer'||action==='react')error={error:'You are not in that match',status:409};
    // When the lobby reaches 5 or 20 seconds elapse, all seats start together. No fake presence count.
    for(const r of rooms){
      if(r.phase==='lobby'&&r.players.length>0&&r===room&&(r.players.length===5||r.deadline<=now)){
        questions??=await questionSet(env);
        startRoom(r,questions,Date.now());dirty=true;questions=undefined;
      }
    }
    if(dirty){
      const result=await env.DB.prepare('UPDATE live_gauntlet_state SET version=version+1, rooms_json=? WHERE id=1 AND version=?').bind(JSON.stringify(rooms),row.version).run();
      if(result.meta.changes!==1)continue;
    }
    const data={room:room?view(room,id,Date.now()):null,waiting:rooms.find(r=>r.phase==='lobby')?.players.length??0};
    if(error)return respond({...data,error:error.error},error.status);
    return respond(data);
  }
  return respond({error:'Arena is busy. Please retry.'},503);
}

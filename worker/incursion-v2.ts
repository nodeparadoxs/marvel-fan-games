import type { Env } from './types';
import { sha256Hex } from './crypto';
import { deck, type Question } from './incursion';
type ImageIssuer = (url:string,blur:boolean,brightness?:number|null)=>Promise<string>;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const RID=/^v2r-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const TTL=7_200_000, OFFLINE=35_000, LEASE=90_000, ANSWER=20_000, FINAL_ANSWER=15_000, REVEAL=6_000, SEARCH=3_000, FILL_STEP=1_000, LAUNCH=2_200, SUDDEN_INTRO=3_600;
type Team=0|1|2|3;
type Player={hash:string; agent:number; team:Team; seen:number; ready:boolean; lastChat?:number; lastOp?:string};
type Phase='lobby'|'question'|'reveal'|'intermission'|'finished';
type Earth={damage:number; eliminated:boolean; correct:number; total:number; last:number|null};
type State={v:2; practice:boolean; phase:Phase; public:boolean; host:string; players:Player[]; teams:Earth[]; deck:Question[]; round:number; deadline:number; votes:Record<string,number>; roster:{hash:string;team:Team}[]; sudden:boolean; finalPair:number[]; collision:number[]; winner:number|null; chat:{agent:number;team:Team;text:string}[]; lastActivity:number; queueAt?:number; launchAt?:number; aiTeams?:number[]; planned?:{hash:string;vote:number;at:number}[]};
type Input={token:string;id?:string;create?:string;team?:Team;action?:'find'|'join'|'ready'|'public'|'start'|'vote'|'chat'|'leave';open?:boolean;practice?:boolean;ready?:boolean;round?:number;vote?:number;text?:string;op?:string};
const json=(data:unknown,status=200,retry?:number)=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...(retry?{'Retry-After':String(retry)}:{})}});
const err=(error:string,status=400,code='invalid')=>json({error,code},status);
const range=(n:number)=>Array.from({length:n},(_,i)=>i);
const isTeam=(v:unknown):v is Team=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<4;
const occupied=(s:State,now:number)=>range(4).map(i=>s.players.filter(p=>p.team===i&&now-p.seen<LEASE).length);
const activePlayers=(s:State,now:number)=>s.players.filter(p=>now-p.seen<OFFLINE);
const shuffle=<T>(items:T[])=>{for(let i=items.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[items[i],items[j]]=[items[j],items[i]]}return items};
const makeDeck=async(env:Env,image:ImageIssuer)=>shuffle(await deck(env,image));
export function coordinates(team:number,damage:number,sudden=false,pair:number[]=[]){
  if(sudden){const side=pair.indexOf(team)===0?-1:1;return{x:50+side*Math.max(7,35-damage),y:50}}
  const x=team<2?-1:1, y=team===0||team===3?-1:1;
  const radius=Math.max(0,35-damage);
  return{x:50+x*radius,y:50+y*radius};
}
export function scoreRound(s:State){
  const q=s.deck[s.round % s.deck.length];
  const before=s.teams.map((t,i)=>coordinates(i,t.damage));
  const oldDamage=s.teams.map(t=>t.damage);
  s.collision=[];
  const eligible=range(4).filter(i=>!s.teams[i].eliminated);
  for(const i of eligible){
    const team=s.teams[i],members=s.roster.filter(p=>p.team===i);
    const correct=members.filter(p=>s.votes[p.hash]===q.key).length;
    // Players on a team's roster at round start count, even on timeout.
    const attempts=Math.max(1,members.length),rate=correct/attempts;
    team.last=rate;team.correct+=correct;team.total+=attempts;
    team.damage=Math.min(35,team.damage+(1-rate)*(s.sudden?13:9));
  }
  if(s.sudden){
    const [a,b]=eligible,ta=s.teams[a],tb=s.teams[b];
    if(ta.last!==tb.last){
      const loser=ta.last!<tb.last!?a:b;
      s.teams[loser].eliminated=true;s.collision=[loser];s.winner=loser===a?b:a;
    }else{
      // A tied final answer never destroys both teams: maintain a visible near miss.
      for(const i of eligible)s.teams[i].damage=Math.min(27,s.teams[i].damage);
    }
  }else{
    const pairs:{a:number;b:number;t:number;accuracy:number;distance:number}[]=[];
    for(let a=0;a<4;a++)for(let b=a+1;b<4;b++){
      const p=coordinates(a,s.teams[a].damage),q=coordinates(b,s.teams[b].damage);
      const dx=before[a].x-before[b].x,dy=before[a].y-before[b].y;
      const vx=p.x-q.x-dx,vy=p.y-q.y-dy;
      const A=vx*vx+vy*vy,B=2*(dx*vx+dy*vy),C=dx*dx+dy*dy-15.5**2;
      const discr=B*B-4*A*C;
      const t=C<=0?0:A>0&&discr>=0?(-B-Math.sqrt(discr))/(2*A):Infinity;
      if(t>=0&&t<=1)pairs.push({a,b,t,accuracy:s.teams[a].last!+s.teams[b].last!,distance:Math.hypot(p.x-q.x,p.y-q.y)});
    }
    // First physical contact, not whichever pair happens to be closest at round end.
    pairs.sort((a,b)=>a.t-b.t||a.accuracy-b.accuracy||a.distance-b.distance||a.a-b.a||a.b-b.b);
    if(pairs.length){
      const {a,b,t}=pairs[0];
      for(const team of [a,b])s.teams[team].damage=oldDamage[team]+(s.teams[team].damage-oldDamage[team])*t;
      s.teams[a].eliminated=true;s.teams[b].eliminated=true;s.collision=[a,b];
      s.finalPair=eligible.filter(i=>i!==a&&i!==b);
    }
  }
}
async function read(req:Request):Promise<Input|null>{
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')||!req.body)return null;
  const len=req.headers.get('content-length');if(len!==null&&(!/^\d+$/.test(len)||+len>2048))return null;
  const reader=req.body.getReader();let size=0,parts:Uint8Array[]=[];
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){void reader.cancel().catch(()=>{});return null}parts.push(value)}
    const bytes=new Uint8Array(size);let o=0;for(const p of parts){bytes.set(p,o);o+=p.length}
    const b=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(bytes));
    if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['token','id','create','team','action','open','practice','ready','round','vote','text','op'].includes(k)))return null;
    if(typeof b.token!=='string'||!UUID.test(b.token))return null;
    if(b.action!==undefined&&!['find','join','ready','public','start','vote','chat','leave'].includes(b.action))return null;
    if(b.id!==undefined&&(typeof b.id!=='string'||!RID.test(b.id)))return null;
    if(b.create!==undefined&&(typeof b.create!=='string'||!UUID.test(b.create)))return null;
    if(b.team!==undefined&&!isTeam(b.team))return null;
    if(b.open!==undefined&&typeof b.open!=='boolean'||b.practice!==undefined&&typeof b.practice!=='boolean'||b.ready!==undefined&&typeof b.ready!=='boolean')return null;
    if(b.round!==undefined&&(!Number.isSafeInteger(b.round)||b.round<0||b.round>500))return null;
    if(b.vote!==undefined&&(!Number.isInteger(b.vote)||b.vote<0||b.vote>3))return null;
    if(b.text!==undefined&&(typeof b.text!=='string'||!b.text.trim()||b.text.length>160))return null;
    if(b.op!==undefined&&(typeof b.op!=='string'||!UUID.test(b.op)))return null;
    if(b.action==='find')return !b.id&&!b.create?b:null;
    if(!b.id)return b.create&&isTeam(b.team)&&!b.action?b:null;
    if(b.create||b.practice!==undefined)return null;
    if(b.action==='join'&&!isTeam(b.team)||b.action==='public'&&typeof b.open!=='boolean'||b.action==='ready'&&typeof b.ready!=='boolean'||b.action==='vote'&&(b.vote===undefined||b.round===undefined)||b.action==='chat'&&(!b.text||!b.op))return null;
    return b;
  }catch{return null}finally{reader.releaseLock()}
}
function aiTeams(s:State){return s.aiTeams||[]}
function canStart(s:State,now:number){
 const active=activePlayers(s,now);
 if(s.practice)return active.some(p=>p.ready);
 return active.length>0&&active.every(p=>p.ready)&&range(4).every(i=>active.some(p=>p.team===i)||aiTeams(s).includes(i))&&
  (s.public||occupied(s,now).every((c,i)=>c===active.filter(p=>p.team===i).length));
}
function updateQueue(s:State,now:number){
 const active=activePlayers(s,now);
 if(!s.public||s.practice||!active.some(p=>p.ready)){s.queueAt=0;s.launchAt=0;s.aiTeams=[];return}
 s.queueAt ||= now;
 // A real player can take a provisional AI spot before launch. Only empty
 // Earths get one AI challenger, not every spare seat on a human team.
 s.aiTeams=aiTeams(s).filter(i=>!active.some(p=>p.team===i));
 const elapsed=now-s.queueAt;
 const quota=elapsed<SEARCH?0:1+Math.floor((elapsed-SEARCH)/FILL_STEP);
 const empty=range(4).filter(i=>!active.some(p=>p.team===i)&&!aiTeams(s).includes(i));
 for(const i of empty.slice(0,Math.max(0,quota-aiTeams(s).length)))s.aiTeams.push(i);
 if(canStart(s,now))s.launchAt ||= now+LAUNCH;
 else s.launchAt=0;
}
function startRoster(s:State,active:Player[],now:number){
 s.votes={};s.planned=[];
 s.roster=active.filter(p=>!s.teams[p.team].eliminated).map(p=>({hash:p.hash,team:p.team}));
 const q=s.deck[s.round%s.deck.length];
 const simulated=s.practice?range(4):aiTeams(s);
 for(const i of simulated.filter(i=>!s.teams[i].eliminated&&!s.roster.some(p=>p.team===i))){
   const hash=(s.practice?'practice-':'challenger-')+i;
   s.roster.push({hash,team:i as Team});
   const skill=[.54,.43,.63,.49][i]+(q.options.length===2?.06:0);
   const correct=Math.random()<skill;
   const vote=correct?q.key:(q.key+1+Math.floor(Math.random()*(q.options.length-1)))%q.options.length;
   if(s.practice)s.votes[hash]=vote;
   else s.planned.push({hash,vote,at:now+1800+Math.floor(Math.random()*(s.sudden?3800:6300))});
 }
}
function launch(s:State,now:number){
 s.phase='question';s.public=false;s.queueAt=0;s.launchAt=0;
 startRoster(s,activePlayers(s,now),now);s.deadline=now+ANSWER;
}
function view(s:State,id:string,hash:string,now:number){
 const member=s.players.find(p=>p.hash===hash),counts=occupied(s,now),active=activePlayers(s,now),q=s.deck[s.round%s.deck.length];
 const shown=s.phase==='reveal'||s.phase==='finished';
 const synthetic=aiTeams(s);
 const filled=range(4).map(i=>active.filter(p=>p.team===i).length+(synthetic.includes(i)?1:0));
 const canSee=!!member&&(s.phase==='question'||s.phase==='reveal'||s.phase==='finished');
 return {id,practice:s.practice,phase:s.phase,host:s.host===hash,me:member?{agent:member.agent,team:member.team,ready:member.ready}:null,public:s.public,counts,filled,active:filled,aiFilled:synthetic.length,queueAt:s.queueAt||0,launchAt:s.launchAt||0,
   ready:range(4).map(i=>active.filter(p=>p.team===i&&p.ready).length+(synthetic.includes(i)?1:0)), canStart:canStart(s,now),
   players:s.players.map(p=>({agent:p.agent,team:p.team,online:now-p.seen<OFFLINE,ready:p.ready,answered:s.votes[p.hash]!==undefined})),
   teams:s.teams.map((t,i)=>({damage:t.damage,eliminated:t.eliminated,last:shown?t.last:null,accuracy:t.total?Math.round(100*t.correct/t.total):null,...coordinates(i,t.damage,s.sudden,s.finalPair)})),
   round:s.round,deadline:s.deadline,serverNow:now,sudden:s.sudden,finalPair:s.finalPair,collision:s.collision,winner:s.winner,
   question:canSee&&q?{game:q.game,prompt:q.prompt,options:q.options,picture:q.picture,...(shown?{key:q.key}: {})}:null,
   vote:member?s.votes[hash]:undefined,locked:s.roster.filter(p=>s.votes[p.hash]!==undefined).length,eligible:s.roster.length,chat:member?s.chat:[]};
}
export async function incursionV2(req:Request,env:Env,image:ImageIssuer,ip='local'){
 if(req.method!=='POST')return err('Method not allowed',405);
 if(req.headers.get('origin')!==new URL(req.url).origin||req.headers.get('sec-fetch-site')==='cross-site')return err('Invalid origin',403);
 const b=await read(req);if(!b)return err('Invalid request');
 const now=Date.now(),hash=await sha256Hex('v2r:'+b.token);
 if(b.action==='find'){
  const rows=await env.DB.prepare("SELECT id,state FROM incursions WHERE id LIKE 'v2r-%' AND expires>? AND finished=0 AND CASE WHEN json_valid(state) THEN json_extract(state,'$.phase')='lobby' AND json_extract(state,'$.public')=1 AND json_extract(state,'$.lastActivity')>? ELSE 0 END ORDER BY created LIMIT 24").bind(now,now-OFFLINE).all<{id:string,state:string}>();
  for(const row of rows.results){const s:State=JSON.parse(row.state);if(occupied(s,now).some(n=>n<4))return json({id:row.id,counts:occupied(s,now)})}
  return json({id:null});
 }
 let id=b.id;
 if(!id){
  const nonce=await sha256Hex(hash+':'+b.create),net=await sha256Hex('incursion-v2r-network:'+ip.slice(0,80));
  await env.DB.prepare("DELETE FROM incursions WHERE id LIKE 'v2r-%' AND expires<=?").bind(now).run();
  const existing=await env.DB.prepare('SELECT id FROM incursions WHERE creation_key=?').bind(nonce).first<{id:string}>();
  if(existing)id=existing.id;
  else{
   id='v2r-'+crypto.randomUUID();
   const claim=await env.DB.prepare(`INSERT OR IGNORE INTO incursions(id,state,expires,creator,creator_net,creation_key,created) SELECT ?, '', ?, ?, ?, ?, ? WHERE (SELECT count(*) FROM incursions WHERE id LIKE 'v2r-%' AND expires>?)<64 AND (SELECT count(*) FROM incursions WHERE creator=? AND finished=0 AND expires>?)<3 AND (SELECT count(*) FROM incursions WHERE creator_net=? AND created>?)<10`).bind(id,now+60_000,hash,net,nonce,now,now,hash,now,net,now-60_000).run();
   if(!claim.meta.changes){const dupe=await env.DB.prepare('SELECT id FROM incursions WHERE creation_key=?').bind(nonce).first<{id:string}>();if(dupe)id=dupe.id;else return json({error:'Room limit reached. Try joining a room.',code:'capacity'},429,30)}
   else{
    try{
     const s:State={v:2,practice:!!b.practice,phase:'lobby',public:!b.practice&&!!b.open,host:hash,players:[{hash,agent:1,team:b.team!,ready:false,seen:now}],teams:range(4).map(()=>({damage:0,eliminated:false,correct:0,total:0,last:null})),deck:await makeDeck(env,image),round:0,deadline:0,votes:{},roster:[],sudden:false,finalPair:[],collision:[],winner:null,chat:[],lastActivity:now,queueAt:0,launchAt:0,aiTeams:[],planned:[]};
     await env.DB.prepare("UPDATE incursions SET state=?,expires=? WHERE id=? AND state=''").bind(JSON.stringify(s),now+TTL,id).run();
    }catch{await env.DB.prepare("DELETE FROM incursions WHERE id=? AND state=''").bind(id).run();return json({error:'Question pool unavailable. Please try again.',code:'busy'},503,4)}
   }
  }
 }
 for(let i=0;i<8;i++){
  const row=await env.DB.prepare('SELECT state,version FROM incursions WHERE id=? AND expires>?').bind(id,now).first<{state:string,version:number}>();
  if(!row)return err('Room expired. Create another room.',404,'expired');
  if(!row.state)return json({error:'Preparing the arena…',code:'busy'},503,2);
  const s:State=JSON.parse(row.state);if(s.v!==2)return err('Room not found',404,'expired');
  if(s.phase==='lobby')s.players=s.players.filter(p=>p.hash===hash||now-p.seen<LEASE);
  let member=s.players.find(p=>p.hash===hash);
  if(!member){
    if(s.practice)return err('This practice arena is private to its creator.',403,'private');
    if(!b.action)return json(view(s,id!,hash,now));
    if(b.action!=='join'||s.phase!=='lobby')return err('This match has started. Wait for the next lobby.',409,'started');
    if(occupied(s,now)[b.team!]>=4)return err('That Earth is full. Choose another.',409,'full');
    member={hash,agent:range(16).map(n=>n+1).find(n=>!s.players.some(p=>p.agent===n))!,team:b.team!,ready:false,seen:now};
    if(!member.agent)return err('Room full',409,'full');
    s.players.push(member);
  }
  if(s.phase==='lobby'&&b.action==='join'&&member.team!==b.team){
    if(occupied(s,now)[b.team!]>=4)return err('That Earth is full. Choose another.',409,'full');
    member.team=b.team!;member.ready=false;
  }
  if(now-member.seen>=8_000)member.seen=now;
  if(now-s.lastActivity>=8_000)s.lastActivity=now;
  const active=activePlayers(s,now);
  if(!active.some(p=>p.hash===s.host))s.host=active.sort((a,b)=>a.agent-b.agent)[0]?.hash||hash;
  if(s.phase==='lobby'){
    if(b.action==='leave'){s.players=s.players.filter(p=>p.hash!==hash);if(s.host===hash)s.host=s.players[0]?.hash||''}
    if(b.action==='ready')member.ready=b.ready!;
    if(b.action==='public'&&s.host===hash&&!s.practice)s.public=b.open!;
    updateQueue(s,now);
    if(b.action==='start'&&s.host===hash){
      if(!canStart(s,now))return err('Every Earth needs a ready challenger. Keep waiting or open matchmaking.',409,'waiting');
      launch(s,now);
    }else if(s.public&&s.launchAt&&now>=s.launchAt&&canStart(s,now)){
      launch(s,now);
    }
  }
  if(b.action==='chat'&&b.op!==member.lastOp){
    if(member.lastChat&&now-member.lastChat<1200)return json({error:'Please wait before sending another message.',code:'busy'},429,2);
    member.lastChat=now;member.lastOp=b.op;s.chat.push({agent:member.agent,team:member.team,text:b.text!.trim()});s.chat=s.chat.slice(-40);
  }
  if(s.phase==='question'){
    const q=s.deck[s.round%s.deck.length];
    if(b.action==='vote'&&b.round===s.round&&now<s.deadline&&s.roster.some(p=>p.hash===hash)&&!s.teams[member.team].eliminated){
      if(b.vote!>=q.options.length)return err('Invalid answer');if(s.votes[hash]===undefined)s.votes[hash]=b.vote!;
    }
    for(const plan of s.planned||[]){if(plan.at<=now&&plan.at<=s.deadline&&s.votes[plan.hash]===undefined)s.votes[plan.hash]=plan.vote}
    if(s.roster.length>0&&s.roster.every(p=>s.votes[p.hash]!==undefined)&&s.deadline>now+1200)s.deadline=now+1200;
    if(now>=s.deadline){scoreRound(s);s.phase='reveal';s.deadline=now+REVEAL}
  }else if((s.phase==='reveal'||s.phase==='intermission')&&now>=s.deadline){
    if(s.winner!==null){s.phase='finished';s.deadline=0}
    else if(s.phase==='reveal'&&s.collision.length===2&&!s.sudden){
      // A synchronized, answer-free intermission: give every client time to
      // see the two finalists and the sudden-death announcement before the timer.
      s.sudden=true;for(const t of s.finalPair)s.teams[t].damage=0;
      s.collision=[];s.phase='intermission';s.deadline=now+SUDDEN_INTRO;
    }else{
      s.collision=[];s.round++;
      if(s.round%s.deck.length===0){
       try{s.deck=await makeDeck(env,image)}catch{return json({error:'Loading next set of questions. Retrying…',code:'busy'},503,3)}
      }
      startRoster(s,activePlayers(s,now),now);
      s.phase='question';s.deadline=now+(s.sudden?FINAL_ANSWER:ANSWER);
    }
  }
  const serialized=JSON.stringify(s);
  if(serialized!==row.state){
    const result=await env.DB.prepare('UPDATE incursions SET state=?,version=version+1,finished=? WHERE id=? AND version=? AND expires>?').bind(serialized,s.phase==='finished'?1:0,id,row.version,now).run();
    if(!result.meta.changes)continue;
  }
  return json(view(s,id!,hash,now));
 }
 return json({error:'Room updating. Retry shortly.',code:'busy'},409,1);
}

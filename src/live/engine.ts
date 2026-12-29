export type Tier = 'easy' | 'medium' | 'hard' | 'deep';
export interface Question { id: string; tier: Tier; question: string; options: string[]; franchise: string; correctIndex: number; explanation: string }
interface Pick { option: number; at: number }
export interface Player { id: string; name: string; bot: boolean; skill?: number; lastSeen: number; left?: boolean; picks: Record<string, Pick> }
type Phase = 'lobby' | 'question' | 'lock' | 'reveal' | 'finished';
export interface Room { id: string; phase: Phase; players: Player[]; questions: Question[]; index: number; deadline: number; started: number; ended?: number; botPlans: Record<string, Pick>; reactions: {player: string; text: string; at: number}[] }
export const WAIT = 20000, ANSWER = 14000, LOCK = 2000, REVEAL = 5000, LEASE = 30000;
const bots = ['QuantumQuill','HexTheory','StarkFiles','MoonKnighted','CosmicScout','WebSlinger','VibraniumVibe','NovaVerse','PymParticles','WandaWatch','LokiLore','BifrostClub'];
const random = (n: number) => Math.floor(Math.random() * n);
export function person(id: string, name: string, now: number): Player { return {id,name,bot:false,lastSeen:now,picks:{}} }
export function newRoom(id: string, p: Player, now: number): Room {
  return {id,phase:'lobby',players:[p],questions:[],index:0,deadline:now+WAIT,started:now,botPlans:{},reactions:[]};
}
export function fillBots(room: Room, now: number) {
  const names = bots.filter(n => !room.players.some(p => p.name.toLowerCase()===n.toLowerCase()));
  while(room.players.length<5) {
    const name=names.splice(random(names.length),1)[0];
    room.players.push({...person('bot-'+room.players.length,name,now),bot:true,skill:Math.random()*.32+.49});
  }
}
function openQuestion(room: Room, now: number) {
  room.phase='question'; room.started=now; room.deadline=now+ANSWER; room.botPlans={};
  const q=room.questions[room.index];
  for (const p of room.players.filter(p=>p.bot)) {
    const offset={easy:.19,medium:.03,hard:-.18,deep:-.29}[q.tier];
    const correct=Math.random()<Math.max(.15,Math.min(.91,(p.skill??.65)+offset));
    const wrong=q.options.map((_,i)=>i).filter(i=>i!==q.correctIndex);
    room.botPlans[p.id]={option:correct?q.correctIndex:wrong[random(wrong.length)],at:now+1800+random(9300)};
  }
}
export function startRoom(room: Room, questions: Question[], now: number) {
  if(room.phase!=='lobby'||!room.players.length||questions.length!==10) return;
  fillBots(room,now); room.questions=questions; room.index=0; openQuestion(room,now);
}
export function advance(room: Room, now: number): boolean {
  let changed=false;
  if(room.phase==='lobby') {
    const original=room.players.length;
    room.players=room.players.filter(p=>now-p.lastSeen<=LEASE);
    return original!==room.players.length;
  }
  // Deadlines remain authoritative after refresh/sleep. Advance through elapsed phases.
  for(let i=0;i<32;i++) {
    if(room.phase==='question') {
      const key=String(room.index);
      for(const p of room.players) {
        const plan=room.botPlans[p.id];
        if(p.bot&&plan&&plan.at<=now&&!p.picks[key]) {p.picks[key]=plan;changed=true}
      }
      const done=room.players.every(p=>p.left||p.picks[key]);
      if(!done&&now<room.deadline) break;
      const lockAt=done?Math.min(room.deadline,Math.max(room.started,...room.players.map(p=>p.picks[key]?.at??room.started))):room.deadline;
      room.phase='lock';room.started=lockAt;room.deadline=lockAt+LOCK;changed=true;
    } else if(room.phase==='lock'&&now>=room.deadline) {
      room.phase='reveal';room.started=room.deadline;room.deadline+=REVEAL;changed=true;
    } else if(room.phase==='reveal'&&now>=room.deadline) {
      const t=room.deadline;
      if(room.index===9){room.phase='finished';room.ended=t;room.deadline=t;changed=true;break}
      room.index++;openQuestion(room,t);changed=true;
    } else break;
  }
  return changed;
}
export function choose(room: Room, id: string, questionIndex: number, option: number, now: number): boolean {
  const p=room.players.find(p=>p.id===id&&!p.bot&&!p.left);
  if(!p||room.phase!=='question'||now>=room.deadline||questionIndex!==room.index||!Number.isInteger(option)||option<0||option>=room.questions[room.index].options.length||p.picks[String(room.index)]) return false;
  p.picks[String(room.index)]={option,at:now}; advance(room,now);return true;
}
export const REACTIONS=['Nice!','Good luck!','That was tough','GG!','Assemble!'] as const;
export function view(room: Room, id: string, now: number) {
  const revealed=room.phase==='reveal'||room.phase==='finished';
  const count=room.phase==='finished'?10:room.index+(revealed?1:0);
  const q=room.questions[room.index];
  const myPlayer=room.players.find(p=>p.id===id);
  const members=room.players.map((p,i)=>({seat:i,name:p.name,you:p.id===id,left:!!p.left,locked:!!p.picks[String(room.index)],score:room.questions.slice(0,count).reduce((n,q,j)=>n+Number(p.picks[String(j)]?.option===q.correctIndex),0),...(revealed&&q?{correct:p.picks[String(room.index)]?.option===q.correctIndex}:{} )}));
  const sorted=[...members].sort((a,b)=>b.score-a.score||a.seat-b.seat);
  return {id:room.id,phase:room.phase,index:room.index,now,deadline:room.deadline,started:room.started,players:members,leaderboard:sorted.map(p=>({...p,rank:1+sorted.filter(x=>x.score>p.score).length})),question:q?{tier:q.tier,question:q.question,options:q.options,franchise:q.franchise,...(revealed?{correctIndex:q.correctIndex,explanation:q.explanation}:{} )}:null,picked:myPlayer?.picks[String(room.index)]?.option??null,review:room.phase==='finished'?room.questions.map((q,i)=>({question:q.question,tier:q.tier,picked:myPlayer?.picks[String(i)]?q.options[myPlayer.picks[String(i)].option]:null,correct:q.options[q.correctIndex],explanation:q.explanation,won:myPlayer?.picks[String(i)]?.option===q.correctIndex})):null,reactions:room.reactions.slice(-6)};
}
export type RoomView = ReturnType<typeof view>;

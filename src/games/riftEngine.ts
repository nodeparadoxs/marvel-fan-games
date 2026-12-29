// The action game is intentionally isolated from Daily Gauntlet/account state.
// Deterministic fixed-step simulation permits a replayable daily challenge.
export const W = 480;
export const H = 560;
export const DAILY_SECONDS = 75;
export const SEAL_TARGET = 3;
export const DASH_COOLDOWN = 2.8;
export type RiftMode = 'daily' | 'endless';
export type Point = { x: number; y: number };
type Shard = Point & { id: number; hue: number; spin: number };
type Anomaly = Point & { id: number; r: number; speed: number; warn: number; phase: number; hue: number };
type Beam = { axis: 'x' | 'y'; pos: number; warn: number; active: number; width: number };
type Spark = Point & { vx: number; vy: number; life: number; max: number; hue: number };
export type Result = { reason: 'time' | 'health'; score: number; elapsed: number; seals: number; shards: number; combo: number; cleared: boolean };
export type RiftState = {
  mode: RiftMode; seed: number; rng: number; elapsed: number; wave: number;
  player: Point & { vx: number; vy: number; face: number; hp: number; dash: number; cooldown: number; invuln: number };
  score: number; held: number; collected: number; seals: number; combo: number; maxCombo: number; chain: number;
  portal: Point; shards: Shard[]; anomalies: Anomaly[]; beams: Beam[]; sparks: Spark[];
  enemyClock: number; beamClock: number; shardClock: number; seq: number; message: string; messageTime: number; result: Result | null;
};
export type Input = { x: number; y: number; dash: boolean };
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
export function seedForDate(date: string): number {
  let h=2166136261; for(const c of 'rift616:'+date){h=Math.imul(h^c.charCodeAt(0),16777619);}return h>>>0 || 1;
}
function random(s:RiftState):number {
  let x=s.rng; x^=x<<13;x^=x>>>17;x^=x<<5;s.rng=x>>>0||1;return s.rng/4294967296;
}
function pick(s:RiftState,min:number,max:number){return min+random(s)*(max-min);}
function location(s:RiftState, margin=45, avoid=70):Point {
  let p:Point={x:W/2,y:H/2};for(let i=0;i<20;i++){
    p={x:pick(s,margin,W-margin),y:pick(s,margin,H-margin)};
    if(distance(p,s.player)>avoid&&distance(p,s.portal)>55)break;
  }return p;
}
function addShard(s:RiftState,p?:Point){
  const pt=p||location(s,36,46);
  s.shards.push({...pt,id:s.seq++,hue:[188,157,48,282][Math.floor(random(s)*4)],spin:pick(s,0,Math.PI*2)});
}
function pulse(s:RiftState,p:Point,hue:number,count=12){
  for(let i=0;i<count&&s.sparks.length<170;i++){const a=pick(s,0,Math.PI*2),v=pick(s,32,130),life=pick(s,.2,.6);s.sparks.push({...p,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life,max:life,hue});}
}
function announce(s:RiftState,message:string){s.message=message;s.messageTime=1.75;}
export function makeRift(mode:RiftMode,seed:number):RiftState {
  const s:RiftState={mode,seed:seed>>>0||1,rng:seed>>>0||1,elapsed:0,wave:1,
    player:{x:W/2,y:H*.63,vx:0,vy:0,face:-Math.PI/2,hp:3,dash:0,cooldown:0,invuln:0},
    score:0,held:0,collected:0,seals:0,combo:0,maxCombo:0,chain:0,
    portal:{x:W/2,y:112},shards:[],anomalies:[],beams:[],sparks:[],
    enemyClock:2.2,beamClock:17,shardClock:0,seq:1,message:'Collect 3 shards, then seal the rift',messageTime:3.4,result:null};
  addShard(s,{x:W*.25,y:H*.46});addShard(s,{x:W*.70,y:H*.62});
  addShard(s,{x:W*.67,y:H*.25});addShard(s,{x:W*.34,y:H*.24});
  return s;
}
function spawnAnomaly(s:RiftState){
  const side=Math.floor(random(s)*4),r=pick(s,11,15);
  const p=side===0?{x:18,y:pick(s,45,H-45)}:side===1?{x:W-18,y:pick(s,45,H-45)}:side===2?{x:pick(s,45,W-45),y:18}:{x:pick(s,45,W-45),y:H-18};
  s.anomalies.push({...p,id:s.seq++,r,speed:Math.min(94,38+s.wave*6)+pick(s,-6,9),warn:.85,phase:pick(s,0,6.28),hue:random(s)>.6?328:280});
}
function spawnBeam(s:RiftState){
  const axis=random(s)>.5?'x':'y';
  // Telegraph before activation. The player always has room to dodge.
  const pos=axis==='x'?clamp(s.player.x+pick(s,-84,84),36,W-36):clamp(s.player.y+pick(s,-84,84),36,H-36);
  s.beams.push({axis,pos,warn:1.1,active:.38,width:24+Math.min(14,s.wave*2)});
}
function finish(s:RiftState,reason:'time'|'health'){
  if(s.result)return;
  const cleared=reason==='time'&&s.seals>=SEAL_TARGET;
  if(cleared)s.score+=1000;
  s.result={reason,score:Math.round(s.score),elapsed:Math.floor(s.elapsed),seals:s.seals,shards:s.collected,combo:s.maxCombo,cleared};
}
function hurt(s:RiftState){
  const p=s.player;if(p.invuln>0||p.dash>0)return;
  p.hp=Math.max(0,p.hp-1);p.invuln=1.4;s.combo=0;s.chain=0;s.held=Math.max(0,s.held-1);
  pulse(s,p,350,18);announce(s,p.hp?'Hit! Keep moving':'Rift overwhelmed');
  if(p.hp===0)finish(s,'health');
}
export function stepRift(s:RiftState,input:Input,dt:number):void {
  if(s.result || !Number.isFinite(dt) || dt<=0)return;
  dt=Math.min(dt,1/30); // simulation called at fixed 1/60; never tunnel on a stalled tab
  s.elapsed+=dt;
  const wave=Math.min(8,1+Math.floor(s.elapsed/18));
  if(wave!==s.wave){s.wave=wave;announce(s,wave===5?'FINAL WAVE — hold the line':`WAVE ${wave} — pressure rising`);}
  const p=s.player;p.cooldown=Math.max(0,p.cooldown-dt);p.invuln=Math.max(0,p.invuln-dt);p.dash=Math.max(0,p.dash-dt);
  s.chain=Math.max(0,s.chain-dt);if(s.chain===0)s.combo=0;
  s.messageTime=Math.max(0,s.messageTime-dt);
  let ix=clamp(input.x,-1,1),iy=clamp(input.y,-1,1);const m=Math.hypot(ix,iy);if(m>1){ix/=m;iy/=m;}
  if(m>.1&&p.dash<=0)p.face=Math.atan2(iy,ix);
  if(input.dash&&p.cooldown<=0){
    p.dash=.27;p.cooldown=DASH_COOLDOWN;p.invuln=Math.max(p.invuln,.37);
    p.vx=Math.cos(p.face)*445;p.vy=Math.sin(p.face)*445;pulse(s,p,195,10);
  }
  if(p.dash<=0){
    const speed=182,blend=1-Math.exp(-dt*17);
    p.vx+=(ix*speed-p.vx)*blend;p.vy+=(iy*speed-p.vy)*blend;
  }
  p.x=clamp(p.x+p.vx*dt,14,W-14);p.y=clamp(p.y+p.vy*dt,14,H-14);
  if(p.dash>0&&s.sparks.length<130&&Math.floor(s.elapsed*60)%3===0)pulse(s,p,194,2);
  // Pickups award increasing chain points. Carrying three unlocks portal banking.
  for(let i=s.shards.length-1;i>=0;i--){const item=s.shards[i];if(distance(p,item)<24){s.shards.splice(i,1);s.held++;s.collected++;s.combo=Math.min(5,s.combo+1);s.chain=3.4;s.maxCombo=Math.max(s.maxCombo,s.combo);s.score+=100*s.combo;pulse(s,item,item.hue,10);if(s.held>=3)announce(s,'RIFT CHARGED — reach the portal');}}
  if(s.held>=3&&distance(p,s.portal)<35){
    s.held-=3;s.seals++;s.score+=450+s.combo*50;pulse(s,s.portal,43,32);
    s.anomalies=s.anomalies.filter(a=>{if(distance(a,s.portal)<95){s.score+=40;pulse(s,a,290,6);return false;}return true;});
    if(s.seals%2===0&&p.hp<3)p.hp++;
    s.portal=location(s,55,100);announce(s,`RIFT SEALED · ${s.seals}${s.mode==='daily'?'/'+SEAL_TARGET:''}`);
  }
  s.shardClock-=dt;if(s.shards.length<4&&s.shardClock<=0){addShard(s);s.shardClock=.65;}
  s.enemyClock-=dt;if(s.enemyClock<=0){
    const limit=Math.min(15,4+s.wave*2);if(s.anomalies.length<limit)spawnAnomaly(s);
    s.enemyClock=Math.max(.76,2.3-s.wave*.18);
  }
  s.beamClock-=dt;if(s.beamClock<=0){spawnBeam(s);s.beamClock=Math.max(3.5,7.3-s.wave*.4);}
  for(let i=s.anomalies.length-1;i>=0;i--){
    const a=s.anomalies[i];a.phase+=dt*2.8;if(a.warn>0){a.warn-=dt;continue;}
    const dx=p.x-a.x,dy=p.y-a.y,d=Math.max(1,Math.hypot(dx,dy));
    // A little lateral oscillation makes approaches readable rather than homing perfectly.
    a.x=clamp(a.x+(dx/d*a.speed-Math.sin(a.phase)*dy/d*18)*dt,a.r,W-a.r);
    a.y=clamp(a.y+(dy/d*a.speed+Math.sin(a.phase)*dx/d*18)*dt,a.r,H-a.r);
    if(distance(p,a)<a.r+10){
      if(p.dash>0){s.score+=80;s.anomalies.splice(i,1);pulse(s,a,a.hue,12);}
      else{hurt(s);if(s.result)return;}
    }
  }
  for(let i=s.beams.length-1;i>=0;i--){
    const b=s.beams[i];if(b.warn>0){b.warn-=dt;continue;}
    b.active-=dt;if(b.active<=0){s.beams.splice(i,1);continue;}
    if(Math.abs(p[b.axis]-b.pos)<b.width/2+8){hurt(s);if(s.result)return;}
  }
  for(let i=s.sparks.length-1;i>=0;i--){const a=s.sparks[i];a.life-=dt;if(a.life<=0){s.sparks.splice(i,1);continue;}a.x+=a.vx*dt;a.y+=a.vy*dt;}
  if(s.mode==='daily'&&s.elapsed>=DAILY_SECONDS){s.elapsed=DAILY_SECONDS;finish(s,'time');}
}

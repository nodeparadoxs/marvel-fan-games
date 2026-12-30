import {useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Check,ChevronRight,Clock3,Copy,Globe2,Lock,Radio,Send,Shield,Users,Wifi,Orbit,AlertTriangle,Eye,Play,HelpCircle,Gamepad2} from 'lucide-react';
import './incursion-v2.css';
const teams=[
 {name:'Earth-616',title:'The Avengers',color:'#55c7ff',emblem:'shield',hue:0},
 {name:'Earth-1610',title:'The Ultimates',color:'#edb65c',emblem:'rings',hue:135},
 {name:'Earth-838',title:'The Illuminati',color:'#ce8dff',emblem:'gauntlet',hue:69},
 {name:'Earth-199999',title:'The Multiverse',color:'#69e5b0',emblem:'hammer',hue:310},
];
type Phase='lobby'|'question'|'reveal'|'finished';
type Room={id:string;practice:boolean;phase:Phase;host:boolean;me:{agent:number;team:number;ready:boolean}|null;public:boolean;counts:number[];active:number[];ready:number[];canStart:boolean;players:{agent:number;team:number;online:boolean;ready:boolean;answered:boolean}[];teams:{damage:number;eliminated:boolean;last:number|null;accuracy:number|null;x:number;y:number}[]; round:number;deadline:number;serverNow:number;sudden:boolean;finalPair:number[];collision:number[];winner:number|null;question:{game:string;prompt:string;options:string[];picture:string;key?:number}|null;vote?:number;locked:number;eligible:number;chat:{agent:number;team:number;text:string}[]};
const P='/incursion/v2', rid=/^v2-[a-f0-9-]{36}$/;
type ColorStyle=React.CSSProperties&{'--team'?:string;'--hue'?:string;'--px'?:string;'--py'?:string};
function token(){try{const old=localStorage.getItem('incAgentV2');if(old)return old;const fresh=crypto.randomUUID();localStorage.setItem('incAgentV2',fresh);return fresh}catch{return crypto.randomUUID()}}
function Emblem({name,size=28}:{name:string;size?:number}){
 return <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
 {name==='shield'?<><circle cx="20" cy="20" r="16" stroke="currentColor" strokeWidth="2"/><circle cx="20" cy="20" r="10" stroke="currentColor" strokeWidth="2"/><path d="m20 12 2.5 5.5H29l-5 4.1 1.8 6.4-5.8-3.8-5.8 3.8 1.8-6.4-5-4.1h6.5Z" fill="currentColor"/></>:name==='rings'?<>{[0,1,2,3,4].map(i=><ellipse key={i} cx="20" cy={10+i*5} rx="14" ry="4" stroke="currentColor" strokeWidth="1.8" transform={`rotate(${i%2?15:-15} 20 ${10+i*5})`}/>)}</>:name==='gauntlet'?<><path d="M12 17V8q3-3 5 0v9-12q3-3 5 0v12-10q3-2 5 1v12-7q3-2 5 1v12l-5 10H13l-3-9-5-6q-1-4 3-4l4 4Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>{[14,19,24,29].map(x=><circle key={x} cx={x} cy="21" r="1.8" fill="currentColor"/>)}<path d="m20 25 4 4-4 4-4-4Z" fill="currentColor"/></>:<><path d="m12 6 22 12-6 11L6 17Z" stroke="currentColor" strokeWidth="2" fill="currentColor" fillOpacity=".15"/><path d="m20 25-8 12-5-3 8-12M12 7l-5 10M33 18l-5 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/></>}
 </svg>
}
function Planet({idx,compact=false}:{idx:number;compact?:boolean}){const t=teams[idx];return <div className={'iv-planet '+(compact?'compact':'')} style={{'--team':t.color,'--hue':t.hue+'deg'} as ColorStyle}><div className="iv-orbit"/><div className="iv-globe"/><div className="iv-glint"/></div>}
function TeamCard({idx,r,chosen,onClick,disabled}:{idx:number;r?:Room;chosen?:boolean;onClick?:()=>void;disabled?:boolean}){
 const t=teams[idx],count=r?.counts[idx]||0;
 return <button type="button" disabled={disabled} aria-pressed={chosen} className={'iv-team-card '+(chosen?'selected':'')} style={{'--team':t.color} as ColorStyle} onClick={onClick}>
  <div className="team-card-art"><Planet idx={idx} compact/><Emblem name={t.emblem} size={34}/></div>
  <div className="team-card-copy"><b>{t.name}</b><small>{t.title}</small>{r&&<span>{r.practice&&idx!==r.me?.team?'Practice simulation':count===4?'FULL':count+' / 4 agents'}{count>0&&' · '+r.ready[idx]+' ready'}</span>}</div>
  {chosen?<Check className="team-check" size={20}/>:<ChevronRight className="team-check" size={18}/>}
 </button>
}
function Battlefield({r,children}:{r:Room;children?:React.ReactNode}){
 const reveal=r.phase==='reveal'||r.phase==='finished';
 const collision=r.collision.length>0;
 return <section className={'iv-arena '+(reveal?'reveal ':'')+(r.sudden?'sudden ':'')+(collision?'contact':'')} aria-label="Four Earth battle arena">
   <div className="iv-stars"/><div className="iv-grid"/>
   <svg className="iv-trajectories" viewBox="0 0 100 100" aria-hidden="true">
   <circle cx="50" cy="50" r="42"/><circle cx="50" cy="50" r="31"/><circle cx="50" cy="50" r="19"/><circle cx="50" cy="50" r="8"/>
   <path d="M0 50H100M50 0V100M15 15L85 85M15 85L85 15"/>
   {r.teams.map((t,i)=>!t.eliminated&&<line key={i} x1={t.x} y1={t.y} x2="50" y2="50" stroke={teams[i].color}/>)}
   </svg>
   <div className="iv-core"><i/><b>CONVERGENCE</b></div>
   <div className="iv-stage-caption"><span className="iv-dot"/>{r.sudden?'SUDDEN DEATH':reveal?'ORBIT RECALIBRATION':'LIVE BATTLEFIELD'}</div>
   {r.teams.map((t,i)=>{const active=!t.eliminated||r.collision.includes(i);if(!active)return null;return <div key={i} style={{'--team':teams[i].color,'--px':t.x+'%','--py':t.y+'%'} as ColorStyle} className={'iv-world '+(r.collision.includes(i)?'explode ':'')+(r.me?.team===i?'own ':'')+(reveal&&t.last!==null&&t.last<1?'moving ':'')+(r.winner===i?'victor':'')}>
      <Planet idx={i}/><div className="iv-world-title"><Emblem name={teams[i].emblem} size={17}/><b>{teams[i].name}</b>{r.me?.team===i&&<small>YOU</small>}</div>
      {reveal&&t.last!==null&&<div className={'iv-orbit-result '+(t.last===1?'good':'danger')}>{Math.round(t.last*100)}% correct {t.last===1?'· HOLD':'· CLOSING'}</div>}
      {r.collision.includes(i)&&<div key={r.round} className="iv-blast"><i/><i/><i/><i/><i/><i/><b/></div>}
   </div>})}
   {collision&&r.winner===null&&<div key={r.round} className="iv-incursion-alert"><AlertTriangle size={20}/><strong>INCURSION DETECTED</strong><small>{r.collision.map(i=>teams[i].name).join(' + ')} destroyed</small></div>}
   {r.winner!==null&&<div className="iv-incursion-alert victory"><Shield size={21}/><strong>{teams[r.winner].name} SURVIVES</strong><small>Multiverse champion</small></div>}
   {children}
   <span className="iv-coordinate tl">01 / 616</span><span className="iv-coordinate bl">02 / 1610</span><span className="iv-coordinate tr">04 / 199999</span><span className="iv-coordinate br">03 / 838</span>
 </section>
}
export default function IncursionV2(){
 const [r,setRoom]=useState<Room>(), [selected,setSelected]=useState(0),[error,setError]=useState(''),[pending,setPending]=useState(false),[loaded,setLoaded]=useState(false),[clock,tick]=useState(Date.now()),[offset,setOffset]=useState(0),[chat,setChat]=useState(''),[chatOpen,setChatOpen]=useState(false),[copied,copy]=useState(false),[clueError,setClueError]=useState(false),[clueRetry,setClueRetry]=useState(0),[clueLoaded,setClueLoaded]=useState(false);
 const idRef=useRef(new URLSearchParams(location.search).get('room')||''),key=useRef(''),nonce=useRef(''),latest=useRef<Room>(),mounted=useRef(false),busy=useRef<{kind:string;controller:AbortController}>(),timer=useRef<number>(),poll=useRef<()=>void>(),stop=useRef(false),failures=useRef(0),log=useRef<HTMLDivElement>(null),dialog=useRef<HTMLDialogElement>(null),field=useRef<HTMLElement>(null);
 function setId(id:string){idRef.current=id;history.replaceState(null,'',id?P+'?room='+id:P)}
 const schedule=useCallback((ms=1800)=>{clearTimeout(timer.current);if(mounted.current&&!stop.current&&idRef.current&&!document.hidden&&latest.current?.phase!=='finished')timer.current=window.setTimeout(()=>poll.current?.(),ms)},[]);
 const send=useCallback(async(data:Record<string,unknown>={},kind='poll',idOverride?:string):Promise<any>=>{
   if(!mounted.current)return null;
   if(busy.current){if(busy.current.kind==='action'||kind==='poll')return null;busy.current.controller.abort()}
   const req={kind,controller:new AbortController()};busy.current=req;clearTimeout(timer.current);if(kind==='action')setPending(true);
   let delay=1800;const timeout=window.setTimeout(()=>req.controller.abort(),8000);
   try{
     const id=idOverride===undefined?idRef.current:idOverride;
     const resp=await fetch('/api/incursion/v2',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({token:key.current,...(id?{id}:{}),...data}),signal:req.controller.signal});
     const result=await resp.json();if(busy.current!==req||!mounted.current)return null;
     if(!resp.ok){
       const retry=Number(resp.headers.get('Retry-After'));if(retry>0)delay=Math.min(30000,retry*1000);
       if(['expired','started','private'].includes(result.code)&&!latest.current?.me)stop.current=true;
       throw Error(result.error||'Connection failed');
     }
     setError('');failures.current=0;stop.current=false;
     if(data.action==='find')return result;
     if(!rid.test(result.id)||!Array.isArray(result.teams))throw Error('Invalid arena response');
     if(idRef.current!==result.id)setId(result.id);
     latest.current=result;setRoom(result);setLoaded(true);setOffset(result.serverNow-Date.now());tick(Date.now());
     return result;
   }catch(e){if(busy.current===req&&mounted.current){setError(e instanceof Error&&e.name==='AbortError'?'Connection timed out. Try again.':e instanceof Error?e.message:'Network interrupted');setLoaded(true);failures.current++;delay=Math.max(delay,Math.min(12000,1500*2**Math.min(failures.current,3)))}return null}
   finally{clearTimeout(timeout);if(busy.current===req){busy.current=undefined;if(mounted.current){setPending(false);schedule(delay)}}}
 },[schedule]);
 useEffect(()=>{mounted.current=true;document.title='Incursion: Collision • Arcade 616';if(!key.current)key.current=token();if(!nonce.current)nonce.current=crypto.randomUUID();poll.current=()=>void send();
   if(idRef.current)void send();else setLoaded(true);
   const vis=()=>{clearTimeout(timer.current);if(!document.hidden&&idRef.current&&!stop.current)void send()};
   document.addEventListener('visibilitychange',vis);window.addEventListener('online',vis);
   const ticker=window.setInterval(()=>tick(Date.now()),250);
   return()=>{mounted.current=false;busy.current?.controller.abort();busy.current=undefined;clearTimeout(timer.current);clearInterval(ticker);document.removeEventListener('visibilitychange',vis);window.removeEventListener('online',vis)}
 },[send]);
 useEffect(()=>{setClueError(false);setClueRetry(0);setClueLoaded(false)},[r?.round,r?.question?.picture])
 useEffect(()=>{if(r?.phase==='reveal'&&window.innerWidth<=850&&field.current&&field.current.getBoundingClientRect().top<0)field.current.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'})},[r?.phase,r?.round])
 useEffect(()=>{if(log.current)log.current.scrollTop=log.current.scrollHeight},[r?.chat.length,chatOpen])
 const reset=()=>{stop.current=true;busy.current?.controller.abort();busy.current=undefined;clearTimeout(timer.current);setId('');latest.current=undefined;setRoom(undefined);setError('');nonce.current=crypto.randomUUID();setLoaded(true);setPending(false)};
 async function create(open:boolean,practice:boolean){nonce.current ||=crypto.randomUUID();await send({create:nonce.current,team:selected,open,practice},'action','')}
 async function find(){const found=await send({action:'find'},'action','');if(!found)return;if(found.id){setId(found.id);setSelected(Math.max(0,found.counts.indexOf(Math.min(...found.counts))));await send({},'action')}else await create(true,false)}
 async function invite(){try{await navigator.clipboard.writeText(location.origin+P+'?room='+r?.id);copy(true);setTimeout(()=>copy(false),2000)}catch{window.prompt('Copy invite link',location.origin+P+'?room='+r?.id)}}
 async function sendChat(){const text=chat.trim();if(!text)return;const res=await send({action:'chat',text,op:crypto.randomUUID()},'action');if(res)setChat(c=>c.trim()===text?'':c)}
 const time=Math.max(0,Math.ceil(((r?.deadline||0)-(clock+offset))/1000)),isReveal=r?.phase==='reveal'||r?.phase==='finished',playing=r?.phase==='question',myTeam=r?.me?.team,spectating=myTeam!==undefined&&r?.teams[myTeam].eliminated;
 const header=<header className="iv-header"><a className="iv-back" href="/incursion"><ArrowLeft size={18}/><span>ARCADE 616</span></a><div className="iv-brand"><Orbit size={28}/><div><strong>INCURSION</strong><small>COLLISION PROTOCOL <span>V2</span></small></div></div><div className="iv-top-actions">{r?.me&&!r.practice&&<button onClick={invite} className="iv-icon-btn"><Copy size={16}/><span>{copied?'Copied!':'Invite'}</span></button>}<button className="iv-icon-btn" onClick={()=>dialog.current?.showModal()} aria-label="How to play"><HelpCircle size={18}/></button></div></header>;
 const rules=<dialog ref={dialog} className="iv-dialog"><h2>Four Earths. One survivor.</h2><p>Choose any Earth in the lobby. Each Earth can field up to four players. Share your invite, wait for friends, then optionally open the lobby to real strangers. Everyone readies before the host launches.</p><p>Every round uses one of Arcade 616's ten game modes. Each agent gets one locked answer. A team's percentage correct determines how far its Earth is pulled toward convergence. Missed answers count against the team. The first two worlds to touch are destroyed; the other two enter sudden death. In sudden death, the first team with a higher correct percentage wins; ties keep playing.</p><p>Practice is separate and uses clearly labelled simulated opponents. Live matchmaking never adds bots.</p><button className="iv-primary" onClick={()=>dialog.current?.close()}>Understood <Check size={17}/></button></dialog>;
 const errorUi=error&&<div role="alert" className="iv-error"><AlertTriangle size={17}/><span>{error}</span>{idRef.current&&<button onClick={()=>{stop.current=false;void send()}}>Retry</button>}<button onClick={reset}>Lobby</button></div>;
 if(!r){
 return <div className="iv"><div className="iv-shell">{header}{errorUi}<div className="iv-landing"><div className="iv-hero"><div className="iv-hero-overlay"/><span className="iv-eyebrow"><Radio size={15}/> ARCADE 616 / MULTIPLAYER</span><div className="hero-planets">{teams.map((t,i)=><div key={t.name} style={{'--team':t.color} as ColorStyle}><Planet idx={i}/><span>{t.name}</span></div>)}</div><h1>FOUR EARTHS.<br/><em>ONE SURVIVOR.</em></h1><p>Knowledge is the only thing keeping the multiverse apart.</p><div className="iv-hero-meta"><span><Users size={16}/> 4 teams · up to 16</span><span><Gamepad2 size={16}/> 10 modes</span><span><Orbit size={16}/> Real-time collisions</span></div></div>
 <div className="iv-join"><div className="iv-eyebrow">01 / SELECT YOUR EARTH</div><h2>Pick your universe.</h2><div className="iv-team-grid">{teams.map((_,i)=><TeamCard key={i} idx={i} chosen={selected===i} onClick={()=>setSelected(i)} disabled={pending}/>)}</div>
 <div className="iv-join-buttons"><button className="iv-primary" disabled={pending||!loaded} onClick={()=>void create(false,false)}><Lock size={18}/> Create friends lobby <ArrowRight size={18}/></button><button className="iv-secondary" disabled={pending||!loaded} onClick={()=>void find()}><Globe2 size={18}/> Play with strangers <ArrowRight size={18}/></button><button className="iv-ghost" disabled={pending||!loaded} onClick={()=>void create(false,true)}><Play size={16}/> Solo practice · simulated opponents</button>{!loaded&&<p role="status">Connecting to the arena…</p>}</div></div></div>{rules}</div></div>
 }
 const lobby=r.phase==='lobby';
 const chatPanel=<aside className={'iv-chat '+(chatOpen?'open':'')}><div className="iv-panel-heading"><Radio size={17}/> GLOBAL COMMS <span className="iv-dot"/><button className="chat-toggle" onClick={()=>setChatOpen(x=>!x)}>{chatOpen?'Hide':'Show'}</button></div><div className="iv-chat-content"><div className="iv-chat-log" ref={log}><div className="iv-system"><b>COLLISION COMMAND</b><p>{lobby?'Invite allies. Ready up when your Earth is assembled.':r.sudden?'Sudden death is active. Eliminated teams can watch and chat.':'All four Earths share the same questions. Good luck, agents.'}</p></div>{r.chat.map((m,i)=><div className="iv-message" key={i} style={{'--team':teams[m.team].color} as ColorStyle}><Emblem name={teams[m.team].emblem} size={22}/><div><b>Agent {m.agent} · {teams[m.team].name}</b><p>{m.text}</p></div></div>)}</div>{r.me?<form onSubmit={e=>{e.preventDefault();void sendChat()}}><input aria-label="Global chat message" placeholder="Message the multiverse…" value={chat} maxLength={160} onChange={e=>setChat(e.target.value)}/><button aria-label="Send message" disabled={pending||!chat.trim()}><Send size={18}/></button></form>:<small>Join an Earth to chat.</small>}</div></aside>;
 if(lobby)return <div className="iv"><div className="iv-shell">{header}{errorUi}<div className="iv-lobby-bar"><span className="iv-eyebrow"><span className="iv-dot"/> {r.practice?'TRAINING SIMULATION':r.public?'PUBLIC MATCHMAKING':'PRIVATE FRIENDS LOBBY'}</span><button className="iv-ghost" disabled={pending} onClick={async()=>{if(!r.me||await send({action:'leave'},'action'))reset()}}><ArrowLeft size={16}/> Leave lobby</button></div><div className="iv-lobby"><div className="iv-lobby-main"><div className="iv-lobby-hero"><span>COLLISION PROTOCOL / WAITING ROOM</span><h1>ASSEMBLE YOUR EARTH.</h1><p>{r.practice?'Training room: other Earths are simulated. No live matchmaking.':'Choose any team. Each Earth holds up to four agents. Start when all four Earths are ready.'}</p><div className="iv-lobby-stat"><Users size={17}/> {r.counts.reduce((a,b)=>a+b,0)} / 16 players <span/> {r.practice?'Practice':r.counts.filter(n=>n>0).length+' / 4 Earths occupied'}</div></div><div className="iv-team-grid">{teams.map((_,i)=><TeamCard key={i} idx={i} r={r} chosen={myTeam===i} disabled={pending||r.counts[i]>=4&&myTeam!==i||r.practice&&myTeam!==i} onClick={()=>void send({action:'join',team:i},'action')}/>)}</div>
 <div className="iv-lobby-controls">{!r.me?<div className="iv-note">Select an Earth above to claim your seat.</div>:<><button className={r.me.ready?'iv-secondary ready':'iv-primary'} disabled={pending} onClick={()=>void send({action:'ready',ready:!r.me?.ready},'action')}>{r.me.ready?<><Check size={18}/> Ready · click to unready</>:<><Shield size={18}/> Ready up</>}</button>{r.host&&<button className="iv-primary launch" disabled={pending||!r.canStart} onClick={()=>void send({action:'start'},'action')}><Play size={17}/> {r.practice?'Launch practice':'Launch incursion'} <ArrowRight size={17}/></button>}</>}
 {!r.practice&&r.me&&<div className="iv-match-settings"><button className="iv-secondary" onClick={invite}><Copy size={17}/> {copied?'Invite copied':'Copy friend invite'}</button>{r.host?<label className="iv-switch"><input type="checkbox" checked={r.public} disabled={pending} onChange={e=>void send({action:'public',open:e.target.checked},'action')}/><span className="switch-track"/><span><b>Open to strangers</b><small>{r.public?'Real players can find this room.':'Wait for friends first. No public matchmaking yet.'}</small></span></label>:<p>{r.public?'This room is open to other real players.':'Host can open this room to strangers after friends join.'}</p>}</div>}
 <p className="iv-wait"><Clock3 size={16}/> {r.practice?'Ready up and launch to try the collision animation.':r.canStart?'All teams ready. Host can launch.':'Waiting until all four Earths have a ready team. No automatic start or bots.'}</p></div></div>{chatPanel}</div>{rules}</div></div>;
 const q=r.question;
 const question=<article className={'iv-question '+(isReveal?'answer-shown':'')} aria-live={isReveal?'polite':'off'}>
    <div className="iv-question-top"><span>{q?.game||'Question'}</span><span>{spectating?<><Eye size={15}/> Spectating</>:playing?<><Clock3 size={15}/> {time}s</>:<><Check size={15}/> Answer revealed</>}</span></div>
    {q?.picture&&!isReveal&&(clueError?<div className="iv-missing">Visual clue unavailable <button onClick={()=>{setClueError(false);setClueLoaded(false);setClueRetry(n=>n+1)}}>Retry</button></div>:<div className="iv-clue"><img key={r.round+':'+clueRetry} src={q.picture+(clueRetry?'?retry='+clueRetry:'')} alt="Visual question clue" onLoad={()=>setClueLoaded(true)} onError={()=>setClueError(true)}/>{!clueLoaded&&<span role="status">Loading visual clue…</span>}</div>)}
    <h2>{isReveal?'Correct answer':q?.prompt}</h2>
    {isReveal?<div className="iv-answer"><Check size={20}/><strong>{q&&q.key!==undefined?q.options[q.key]:'Calculating…'}</strong>{r.vote!==undefined&&<small>{r.vote===q?.key?'You got it right':'You missed this one'}</small>}</div>:<div className="iv-options">{q?.options.map((o,i)=><button key={i} disabled={pending||r.vote!==undefined||!!spectating||time===0} aria-pressed={r.vote===i} className={r.vote===i?'locked':''} onClick={()=>void send({action:'vote',round:r.round,vote:i},'action')}><b>{r.vote===i?<Check size={16}/>:'ABCD'[i]}</b><span>{o}</span></button>)}</div>}
    <div className="iv-question-foot">{r.phase==='finished'?<button className="iv-primary" onClick={reset}>Back to lobby <ArrowRight size={16}/></button>:isReveal?<><span>{r.collision.length===2?'Sudden death next':r.winner!==null?'Match concluded':'Next round in '+time+'s'}</span><b>{r.collision.length===2?'2 Earths eliminated':'Orbit updated'}</b></>:<><span>{r.vote!==undefined?'Answer locked':spectating?'Watch the remaining Earths':'Choose one answer'}</span><b>{r.locked}/{r.eligible} locked</b></>}</div>
 </article>;
 return <div className="iv"><div className="iv-shell battle">{header}{errorUi}<section className="iv-battlebar"><div><span className="iv-eyebrow"><span className="iv-dot"/>{r.practice?'TRAINING / SIMULATED':r.sudden?'FINAL TWO / SUDDEN DEATH':'LIVE / MULTIVERSE WAR'}</span><strong>ROUND {String(r.round+1).padStart(2,'0')}</strong></div><div className="iv-timer"><span>{r.phase==='finished'?'COMPLETE':isReveal?'COLLISION PHASE':'ANSWER WINDOW'}</span><b>{r.phase==='finished'?'—':String(time).padStart(2,'0')}</b></div><div className="iv-battle-state"><span>{r.teams.filter(t=>!t.eliminated).length} Earths remain</span><small>{r.me?teams[r.me.team].name+' · Agent '+r.me.agent:'Spectating'}</small></div></section>
 <div className="iv-battle-layout"><aside className="iv-roster"><div className="iv-panel-heading"><Shield size={16}/> EARTH STATUS</div>{r.teams.map((t,i)=><div className={'iv-roster-card '+(t.eliminated?'out ':'')+(myTeam===i?'mine':'')} key={i} style={{'--team':teams[i].color} as ColorStyle}><div><Emblem name={teams[i].emblem} size={29}/><div><strong>{teams[i].name}</strong><small>{t.eliminated?'DESTROYED':myTeam===i?'YOUR EARTH':r.practice?'SIMULATION':r.active[i]+(r.active[i]===1?' agent online':' agents online')}</small></div><b>{t.accuracy===null?'—':t.accuracy+'%'}</b></div><div className="iv-pressure"><i style={{width:(t.eliminated?100:Math.round(t.damage/35*100))+'%'}}/></div><small>{t.eliminated?'Collision confirmed':isReveal&&t.last!==null?Math.round(t.last*100)+'% this round':Math.round(t.damage/35*100)+'% convergence'}</small></div>)}<div className="iv-tactical-note"><Orbit size={22}/><p>Missed answers pull your Earth inward. First contact eliminates two worlds.</p></div></aside>
 <main className="iv-field" ref={field}><Battlefield r={r}/>{playing&&<div className="iv-question-overlay">{question}</div>}{isReveal&&<div className="iv-reveal-card">{question}</div>}{r.phase==='reveal'&&r.collision.length===2&&<p className="iv-transition-note">Surviving Earths enter sudden death. One higher accuracy round decides the winner.</p>}</main>{chatPanel}</div>{rules}</div></div>
}

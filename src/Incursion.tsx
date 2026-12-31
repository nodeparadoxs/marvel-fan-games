import {useCallback,useState,useRef,useEffect} from 'react'
import {Orbit,Radio,Users,UserPlus,Send,ChevronRight,Shield,Target,HelpCircle,ScanLine} from 'lucide-react'
import './incursion.css'
interface Room {
 id:string; agent:number; host:boolean; players:number; seats:number; round:number; score:number; game:string; prompt:string; hint:string; picture:string;
 chat:{agent:number;text:string}[]; options:string[]; counts:number[]; leader:number; key?:number; vote?:number
}
type RequestKind = 'poll' | 'action'
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
function agentToken(){
  try {
    const old=localStorage.getItem('incAgent')
    if(old&&uuid.test(old))return old
    const fresh=crypto.randomUUID();localStorage.setItem('incAgent',fresh);return fresh
  }catch{return crypto.randomUUID()}
}
export default function Incursion(){
 const [room,setRoom]=useState<Room>(), [error,warn]=useState(''), [msg,type]=useState(''),[copied,copy]=useState(false)
 const [tower,change]=useState(false),[pending,setPending]=useState(false)
 const [clueFailed,clueError]=useState(false),[clueRetry,retryClue]=useState(0)
 const help=useRef<HTMLDialogElement>(null),log=useRef<HTMLDivElement>(null)
 const token=useRef(''),nonce=useRef(''),mounted=useRef(false)
 const latest=useRef<Room>(),active=useRef<{controller:AbortController;kind:RequestKind}>()
 const timer=useRef<number>(),pollRef=useRef<()=>void>(),stopped=useRef(false),failures=useRef(0)
 const chatAttempt=useRef<{text:string;op:string}>(),copyTimer=useRef<number>()
 const schedule=useCallback((ms:number)=>{
  window.clearTimeout(timer.current)
  if(mounted.current&&!stopped.current&&!document.hidden&&!(latest.current?.round===9&&latest.current.key!==undefined)){
   timer.current=window.setTimeout(()=>pollRef.current?.(),ms)
  }
 },[])
 const send=useCallback(async(data:object={},kind:RequestKind='poll'):Promise<boolean>=>{
  if(!mounted.current||document.hidden&&kind==='poll')return false
  if(active.current){
    // A button supersedes an in-flight poll; a second mutation never queues.
    if(active.current.kind==='action'||kind==='poll')return false
    active.current.controller.abort()
  }
  window.clearTimeout(timer.current)
  const req={controller:new AbortController(),kind}
  active.current=req
  if(kind==='action')setPending(true)
  let delay=2500,ok=false
  const timeout=window.setTimeout(()=>req.controller.abort(),8000)
  try{
    const id=new URLSearchParams(location.search).get('room')
    const body=id?{id,token:token.current,...(kind==='action'?{round:latest.current?.round}:{}),...data}:{token:token.current,create:nonce.current}
    const res=await fetch('/api/incursion',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:req.controller.signal,cache:'no-store'})
    const result=await res.json()
    if(active.current!==req||!mounted.current)return false
    if(!res.ok){
      const retry=Number(res.headers.get('retry-after'))
      if(Number.isFinite(retry)&&retry>0)delay=Math.min(30000,retry*1000)
      stopped.current=['expired','full','capacity'].includes(result.code)||(!latest.current&&res.status===400)
      throw Error(result.error||'Connection failed')
    }
    if(!uuid.test(result.id)||!Array.isArray(result.options)||!Array.isArray(result.counts))throw Error('Invalid room response')
    if(!id)history.replaceState(null,'','/incursion/legacy?room='+result.id)
    latest.current=result
    setRoom(result);warn('');failures.current=0;stopped.current=false;ok=true
  }catch(e){
    if(active.current!==req||!mounted.current)return false
    failures.current++
    delay=Math.max(delay,Math.min(15000,2500*2**Math.min(3,failures.current)))
    warn(e instanceof Error&&e.name==='AbortError'?'Connection timed out. Retrying…':e instanceof Error?e.message:'Connection interrupted')
  }finally{
    window.clearTimeout(timeout)
    if(active.current===req){
      active.current=undefined
      if(mounted.current){setPending(false);schedule(delay)}
    }
  }
  return ok
 },[schedule])
 function retryConnection(){
  stopped.current=false;failures.current=0
  void send()
 }
 useEffect(()=>{
  document.title='Incursion • Arcade 616'
  mounted.current=true
  if(!token.current)token.current=agentToken()
  if(!nonce.current)nonce.current=crypto.randomUUID()
  pollRef.current=()=>void send()
  const visibility=()=>{
    window.clearTimeout(timer.current)
    if(document.hidden){
      if(active.current?.kind==='poll')active.current.controller.abort()
    }else if(!stopped.current&&!(latest.current?.round===9&&latest.current.key!==undefined))void send()
  }
  document.addEventListener('visibilitychange',visibility)
  window.addEventListener('online',visibility)
  void send()
  return ()=>{
    mounted.current=false;active.current?.controller.abort();active.current=undefined
    window.clearTimeout(timer.current);window.clearTimeout(copyTimer.current)
    document.removeEventListener('visibilitychange',visibility);window.removeEventListener('online',visibility)
  }
 },[send])
 useEffect(()=>{if(log.current)log.current.scrollTop=log.current.scrollHeight},[room?.chat.length,room?.round])
 useEffect(()=>{clueError(false);retryClue(0)},[room?.picture,room?.round])
 async function sendChat(){
  const text=msg.trim()
  if(!text||pending)return
  const attempt=chatAttempt.current?.text===text?chatAttempt.current:{text,op:crypto.randomUUID()}
  chatAttempt.current=attempt
  if(await send(attempt,'action')){
    type(value=>value.trim()===text?'':value)
    chatAttempt.current=undefined
  }
 }
 if(!room)return <div className="inc inc-connecting"><div className="console" aria-live="polite"><Orbit size={32}/><strong>INCURSION</strong><p>{error||'Linking to command…'}</p>{error&&<button onClick={retryConnection}>Retry connection</button>}<a href={location.search?'/incursion/legacy':'/'}>{location.search?'Start a new room ↗':'Back to Arcade 616 ↗'}</a></div></div>
 const r=room,total=r.counts.reduce((a,b)=>a+b,0),shown=r.key!==undefined,final=shown&&r.round===9,won=r.key===r.leader
 const distance=50+5*r.score
 const status=final?(distance>50?'Earth saved':'Incursion'):(shown?(won?'Orbit restored +5%':'Closing in −5%'):'Collision risk')
 return <div className="inc"><div className="console">
 <header><Orbit size={33}/><strong>INCURSION</strong><a href="/">ARCADE 616</a><span/>
 <button onClick={()=>help.current?.showModal()} aria-label="How to play"><HelpCircle size={18}/></button>
 <button onClick={async()=>{try{await navigator.clipboard.writeText(location.href);if(mounted.current){copy(true);window.clearTimeout(copyTimer.current);copyTimer.current=window.setTimeout(()=>copy(false),2200)}}catch{prompt('Share room link',location.href)}}}><UserPlus size={17}/>{copied?'Copied':'Invite'}</button>
 </header>
 <section className={'scope '+(tower?'tower':'')}>
 <div className="scene"/>
 <select aria-label="Observation room" value={+tower} onChange={e=>change(!!+e.target.value)}><option value="0">Cerebro chamber</option><option value="1">Avengers Tower</option></select>
 <div className="world" style={{left:(final&&distance<=50?41:30-r.score*1.45)+'%'}}><i/><b>EARTH-616</b></div>
 <div className="world enemy" style={{left:(final&&distance<=50?59:70)+'%'}}><i/><b>EARTH-1610</b></div>
 <div className="readout"><small>SEPARATION</small><strong>{final&&distance<=50?0:distance}%</strong><em>{status}</em></div>
 </section>
 <div className="track"><ScanLine size={18}/> Round {String(r.round+1).padStart(2,'0')} / 10
 <div>{Array.from({length:10},(_,i)=><i key={i} className={i<=r.round?'lit':''}/>)}</div>
 <Users size={16}/>{r.players} {r.players===1?'agent':'agents'}</div>
 {error&&<div className="connection-error" role="status"><span>{error}</span><button disabled={pending} onClick={retryConnection}>Retry</button><a href="/incursion/legacy">New room ↗</a></div>}
 <main>
 <article>
 <label><Target size={17}/>{r.game}<span/>{shown?'Vote closed':total+' / '+r.players+' voted'}</label>
 {r.picture&&(clueFailed?<div className="missing-clue"><small>Visual clue could not load.</small><button onClick={()=>{clueError(false);retryClue(i=>i+1)}}>Retry image</button></div>:<img key={r.round+':'+clueRetry} src={r.picture+(clueRetry?'?retry='+clueRetry:'')} alt="Visual clue" onError={()=>clueError(true)}/>)}
 <h2>{r.prompt}</h2>
 <div className="choices">{r.options.map((o,i)=><button key={i} disabled={shown||pending||stopped.current} aria-pressed={r.vote===i} className={r.key===i?'right':r.vote===i?'picked':''} onClick={()=>void send({vote:i},'action')}>
 <b>{r.key===i?'✓':'ABCD'[i]}</b>{o}<span/>{total>0&&<small>{Math.round(100*r.counts[i]/total)}%</small>}</button>)}</div>
 <footer aria-live="polite"><div>{shown?(won?'Correct! ':'Incorrect. ')+(final?status:'Team chose '+r.options[r.leader]):total&&r.leader<0?'Tie — change a vote':r.vote==null?'Select your vote':'Vote recorded · '+r.options[r.vote]}</div>
 {final?<a href="/incursion/legacy">Play again ↗</a>:r.host?<button disabled={pending||stopped.current||(!shown&&r.leader<0)} onClick={()=>void send({action:shown?'next':'resolve'},'action')}>{shown?'Next round':'Lock team vote'}<ChevronRight size={17}/></button>:<small>Host controls rounds</small>}</footer>
 </article>
 <aside><label><Radio size={18}/> Team comms <span/> <small>● Agent {r.agent}{r.host?' · HOST':''}</small></label>
 <div ref={log} className="log"><div><i className="pilot"/><div><b>Nova</b>{r.hint||'Compare your clues before locking in.'}</div></div>
 <div><i className="bot"/><div><b>Byte</b>{shown?'Answer confirmed — '+r.options[r.key!]: 'Highest vote wins. Get above 50% separation by round 10!'}</div></div>
 {r.chat.map((m,i)=><div key={i}><Shield size={18}/><div><b>Agent {m.agent}</b>{m.text}</div></div>)}</div>
 <form onSubmit={e=>{e.preventDefault();void sendChat()}}><input placeholder={final?'Mission concluded':'Discuss the answer…'} aria-label="Message" maxLength={160} value={msg} disabled={final} onChange={e=>type(e.target.value)}/><button aria-label="Send" disabled={pending||final||!msg.trim()||stopped.current}><Send size={18}/></button></form></aside>
 </main>
 <dialog ref={help}><h2>Defend Earth-616</h2>Play solo or invite up to 15 friends. Each agent can change their vote until the host locks the top answer. Break ties by switching votes. A correct answer adds five points of separation. A miss costs five. Finish ten rounds above 50% to prevent a collision. Rooms last two hours; host controls transfer if the host disconnects.<p>Nova and Byte are automated guides. Your room link lets anyone join.</p><button onClick={()=>help.current?.close()}>Close</button></dialog>
 </div></div>
}

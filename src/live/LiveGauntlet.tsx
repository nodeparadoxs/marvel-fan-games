import React,{useCallback,useEffect,useRef,useState} from 'react';
import { api } from '../lib/api';
import { REACTIONS, type RoomView } from './engine';
import './live.css';
import { MultiversePlanet } from '../components/MultiversePlanet';
export type Action='join'|'sync'|'answer'|'leave'|'react';
export type Transport=(action:Action,data?:Record<string,unknown>)=>Promise<{room:RoomView|null;waiting:number}>;
const guestToken=()=>{
  const key='arcade616-live-player-v1';
  try {const saved=localStorage.getItem(key);if(saved&&/^[a-f0-9]{32}$/.test(saved))return saved; const value=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');localStorage.setItem(key,value);return value}
  catch{return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')}
};
export function LiveGauntlet({transport,onBack,preview=false}:{transport?:Transport;onBack?:()=>void;preview?:boolean}) {
  const [token]=useState(guestToken);
  const [room,setRoom]=useState<RoomView|null>(null),[waiting,setWaiting]=useState(0),[err,setErr]=useState(''),[busy,setBusy]=useState(false),[clock,setClock]=useState(Date.now()),[offset,setOffset]=useState(0);
  const pending=useRef(false), mounted=useRef(true), roomRef=useRef<RoomView|null>(null), lastPoll=useRef(0), queued=useRef(false);
  const send=useCallback<Transport>((action,data={})=>transport?transport(action,data):api('/api/gauntlet/'+action,{method:'POST',body:JSON.stringify({token,...data})}),[token,transport]);
  const act=useCallback(async(action:Action,data?:Record<string,unknown>)=>{
    if(action==='sync'){if(pending.current||queued.current)return;}
    else {
      if(queued.current)return;
      queued.current=true;
      if(mounted.current)setBusy(true);
      // Never drop a tap just because the background state poll is in flight.
      while(pending.current)await new Promise(resolve=>setTimeout(resolve,20));
      if(!mounted.current){queued.current=false;return}
    }
    pending.current=true;
    try{
      const res=await send(action,data);
      if(!mounted.current)return;
      roomRef.current=res.room;setRoom(res.room);setWaiting(res.waiting);
      if(res.room)setOffset(res.room.now-Date.now());
      setErr('');
    }catch(e:any){if(mounted.current)setErr(e.message||'Connection interrupted. Reconnecting…')}
    finally{pending.current=false;if(action!=='sync')queued.current=false;if(mounted.current&&!queued.current)setBusy(false)}
  },[send]);
  useEffect(()=>{mounted.current=true;void act('sync');const timer=setInterval(()=>{if(!document.hidden&&(roomRef.current&&roomRef.current.phase!=='finished'||Date.now()-lastPoll.current>4000)){lastPoll.current=Date.now();void act('sync')}},850);const visibility=()=>{if(!document.hidden)void act('sync')};document.addEventListener('visibilitychange',visibility);return()=>{mounted.current=false;clearInterval(timer);document.removeEventListener('visibilitychange',visibility)}},[act]);
  useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),100);return()=>clearInterval(timer)},[]);
  const now=clock+offset, seconds=room?Math.max(0,Math.ceil((room.deadline-now)/1000)):0;
  const phase=room?.phase,q=room?.question, finished=phase==='finished', lobby=phase==='lobby', locked=phase==='lock', reveal=phase==='reveal', question=phase==='question';
  const answered=room?.players.filter(p=>p.locked||p.left).length||0;
  const me=room?.players.find(p=>p.you);
  const canPick=question&&room?.picked===null&&seconds>0&&!busy;
  const title=finished?'The final standings':lobby?'Assemble your squad':locked?'Answers locked':reveal?'The verdict':question?'Choose your answer':'One arena. Five challengers.';
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{
      if(!canPick||!room||!q||event.altKey||event.ctrlKey||event.metaKey||event.repeat||/^(INPUT|TEXTAREA|SELECT)$/.test((event.target as HTMLElement)?.tagName||''))return;
      const choice=['1','2','3','4'].indexOf(event.key);
      if(choice>=0&&choice<q.options.length){event.preventDefault();void act('answer',{room:room.id,index:room.index,option:choice})}
    };
    window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);
  },[canPick,room,q,act]);
  async function back(){if(room&&phase!=='finished'&&!confirm('Leave the arena? Your active match will continue without you.'))return;await act('leave');onBack?.()}
  return <section className="live-arena">
    <header className="live-title"><div><span className="live-kicker"><i/> ARCADE 616 / LIVE {preview?'DEMO':'ARENA'}</span><h1>GAUNTLET<span> MODE</span></h1><p>Five challengers. Ten questions. One leaderboard.</p></div>{onBack&&<button className="live-quiet" onClick={back}>← Daily games</button>}</header>
    {preview&&<div className="live-demo-note">Playable demonstration · AI opponents · 6-second demo queue · No live account or streak changes</div>}
    {(!room||lobby)&&<section className="multiverse-lobby-banner" aria-label="Arcade 616 multiverse"><MultiversePlanet/><div><div className="multiverse-label">ARCADE 616 / EARTH-616</div><h2>Play Across the <span>Multiverse</span></h2><p>Challenge a new universe of Marvel fans.</p></div></section>}
    {err&&<div role="status" className="live-error">{err} <button onClick={()=>act('sync')}>Retry</button></div>}
    <div className="live-layout">
      <div className="live-stage">
        <div className="live-stage-top"><span>{phase==='finished'?'MATCH COMPLETE':lobby?'MATCHMAKING':room?'ROUND '+String(room.index+1).padStart(2,'0')+' / 10':'OPEN MATCHMAKING'}</span><span className="live-chip">{room&&!finished?lobby?seconds+'s to match':locked?'REVEAL IN '+seconds:reveal?'NEXT IN '+seconds:seconds+'s REMAINING':'✦ EARTH-616'}</span></div>
        {room&&!lobby&&<div className="live-progress" aria-label={`Question ${room.index+1} of 10`}>{Array.from({length:10},(_,i)=><i key={i} className={finished||i<room.index?'past':i===room.index?'current':''}/>)}</div>}
        {!room||lobby?<div className="live-lobby"><div className="live-sigil" aria-hidden="true"><span>616</span><b>⚡</b></div><span className="live-eyebrow">{lobby?'FINDING CHALLENGERS':waiting>0?waiting+' PLAYER'+(waiting===1?'':'S')+' WAITING':'READY WHEN YOU ARE'}</span><h2>{title}</h2><p>{lobby?'Your match starts when five seats are filled or the countdown ends.':'Enter the live trivia arena with other players on Arcade 616. Lock your answer before the clock runs out.'}</p>
          {lobby&&room?<><div className="live-queue"><strong>{room.players.length}/5</strong><div>{Array.from({length:5},(_,i)=><i key={i} className={i<room.players.length?'filled':''}>{i<room.players.length?'✓':'+'}</i>)}</div></div><button className="live-quiet" disabled={busy} onClick={()=>act('leave')}>Cancel queue</button></>:<button className="live-primary" disabled={busy} onClick={()=>act('join')}> {busy?'Connecting…':'⚡ ENTER THE GAUNTLET'} <span>→</span></button>}
          <p className="live-disclosure">Empty seats may be filled by AI challengers after {preview?6:20} seconds. Your daily streak is unaffected.</p>
        </div>:finished?<div className="live-finale"><span className="live-eyebrow">THE GAUNTLET IS COMPLETE</span><div className="live-trophy">♜</div><h2>{me&&room.leaderboard.find(p=>p.you)?.rank===1?'You won the Gauntlet!':'Well played, challenger.'}</h2><p>You got <strong>{me?.score??0}/10</strong> correct. {Number(me?.score)>=6?'S.H.I.E.L.D. clearance granted.':'Time for a Marvel rewatch!'}</p><div className="live-podium">{room.leaderboard.map(p=><div key={p.seat} className={p.you?'you':''}><b>#{p.rank}</b><span>{p.name}{p.you?' (you)':''}</span><strong>{p.score}/10</strong></div>)}</div><button className="live-primary" disabled={busy} onClick={()=>act('join')}>PLAY AGAIN <span>→</span></button><button className="live-quiet" disabled={busy} onClick={()=>act('leave')}>Back to lobby</button><details className="live-review"><summary>Review all 10 answers</summary>{room.review?.map((a,i)=><article key={i} className={a.won?'correct':'wrong'}><span>{a.won?'✓':'✕'} Q{i+1} · {a.tier}</span><strong>{a.question}</strong><small>Your answer: {a.picked??'No answer'}</small>{!a.won&&<small>Correct: {a.correct}</small>}<p>{a.explanation}</p></article>)}</details></div>:q&&<div className="live-question" key={room.index}>
          <div className="live-question-meta"><span className={`tier-badge tier-${q.tier}`}>{q.tier==='deep'?'Deep Knowledge':q.tier}</span><span>{q.franchise} · You: {me?.score??0}/10</span></div><h2>{q.question}</h2>
          <div className="live-timer"><div style={{width:`${Math.max(0,Math.min(100,(room.deadline-now)/Math.max(1,room.deadline-room.started)*100))}%`}} className={locked?'locked':reveal?'revealed':''}/></div>
          <div className="live-lock-strip" aria-label={answered+" of five players locked"}>{room.players.map(p=><span title={p.name} key={p.seat} className={p.locked||p.left?"done":""}><b>{p.name.slice(0,2).toUpperCase()}</b><i>{p.left?"—":p.locked?"✓":"·"}</i></span>)}</div><div className="live-options">{q.options.map((opt,i)=>{const selected=room.picked===i,correct=reveal&&q.correctIndex===i,wrong=reveal&&selected&&!correct;return <button key={i} disabled={!canPick} className={`${selected?'selected':''} ${correct?'correct':''} ${wrong?'wrong':''}`} aria-keyshortcuts={String(i+1)} onClick={()=>act('answer',{room:room.id,index:room.index,option:i})}><b>{String.fromCharCode(65+i)}</b><span>{opt}</span>{correct?'✓':wrong?'✕':selected?'✓':''}</button>})}</div>
          {locked?<div className="live-verdict lock" role="status"><strong>ANSWERS LOCKED</strong><span>Revealing in {seconds}…</span></div>:reveal?<div className={`live-verdict ${room.picked===q.correctIndex?'right':'miss'}`} role="status"><strong>{room.picked===q.correctIndex?'✓ CORRECT · +1 POINT':'CORRECT ANSWER: '+q.options[q.correctIndex??0]}</strong><span>{q.explanation}</span></div>:<div className="live-verdict" role="status"><strong>{room.picked!==null?'ANSWER LOCKED IN':'SELECT ONE ANSWER'}</strong><span>{answered}/5 challengers locked · {room.picked!==null?'Waiting for opponents':'Make your choice · 1–4 on desktop'}</span></div>}
          </div>}
      </div>
      <aside className="live-side">
        <div className="live-panel"><div className="live-panel-head"><span>◈ {lobby||!room?'SQUAD':'LEADERBOARD'}</span><small>{room?room.players.length+'/5':'5 seats'}</small></div>
          <div className="live-roster">{(room?.leaderboard??[]).map(p=><div key={p.seat} className={`live-player ${p.you?'you':''}`}><span className="live-avatar" data-seat={p.seat}>{p.name.substring(0,2).toUpperCase()}</span><div><strong>{p.name}{p.you?' (you)':''}</strong><small>{finished?'#'+p.rank+' overall':p.left?'Left match':lobby?'Ready':reveal?p.correct?'✓ Correct':'✕ Missed':p.locked?'✓ Locked':'Thinking…'}</small></div><b>{p.score}</b></div>)}{Array.from({length:5-(room?.players.length??0)},(_,i)=><div className="live-player empty" key={'empty'+i}><span className="live-avatar">+</span><div><strong>Open seat</strong><small>Waiting for challenger</small></div></div>)}</div>
        </div>
        <div className="live-panel"><div className="live-panel-head"><span>⌁ ROOM FEED</span><small>Live</small></div><div className="live-feed" aria-live="polite"><p><b>ARENA</b> {room?lobby?'Matchmaking is open.':finished?'Final standings are in.':locked?'No more answers.':reveal?'Answer revealed.':'Question is live.':'Join a match to unlock the feed.'}</p>{room?.reactions.map((r,i)=><p key={r.at+'-'+i}><b>{r.player}</b> {r.text}</p>)}</div>{room&&<div className="live-reactions" aria-label="Room reactions">{REACTIONS.map(text=><button disabled={busy} key={text} onClick={()=>act('react',{room:room.id,text})}>{text}</button>)}</div>}</div>
      </aside>
    </div>
    <div className="live-rules"><span><b>01</b> 3 easy · 3 medium · 3 hard · 1 deep</span><span><b>02</b> One point per correct answer</span><span><b>03</b> 2-second reveal after everyone locks</span></div>
  </section>
}

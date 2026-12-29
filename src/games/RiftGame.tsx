import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, CircleHelp, Clock3, Gamepad2, Heart, Infinity, Pause, Play, RotateCcw, Scan, Share2, Shield, Sparkles, Trophy, Zap } from 'lucide-react';
import { getLocalToday } from '../lib/storage';
import { DAILY_SECONDS, DASH_COOLDOWN, H, SEAL_TARGET, W, makeRift, seedForDate, stepRift, type Input, type Point, type Result, type RiftMode, type RiftState } from './riftEngine';
import { drawRift } from './riftDraw';
import './rift.css';

type Phase='ready'|'playing'|'paused'|'finished';
type Best={score:number;seals:number;elapsed:number;cleared:boolean};
const KEY='arcade616.rift.records.v1';
const currentKey=(mode:RiftMode,date:string)=>mode==='daily'?'daily:'+date:'endless';
function readBest(mode:RiftMode,date:string):Best|null{
  try{const obj=JSON.parse(localStorage.getItem(KEY)||'{}');const r=obj[currentKey(mode,date)];return r&&Number.isFinite(r.score)&&r.score>=0?r:null;}catch{return null;}
}
function saveBest(mode:RiftMode,date:string,result:Result):{best:Best;record:boolean}{
  const next:Best={score:result.score,seals:result.seals,elapsed:result.elapsed,cleared:result.cleared};
  const previous=readBest(mode,date);if(previous&&previous.score>=next.score)return {best:previous,record:false};
  try{const obj=JSON.parse(localStorage.getItem(KEY)||'{}')||{};const valid:Record<string,Best>={};for(const k of Object.keys(obj).filter(k=>k==='endless'||/^daily:\d{4}-\d{2}-\d{2}$/.test(k)).sort().slice(-31)){valid[k]=obj[k];}valid[currentKey(mode,date)]=next;localStorage.setItem(KEY,JSON.stringify(valid));}catch{/* storage may be disabled; run remains playable */}
  return {best:next,record:true};
}
const snapshot=(s:RiftState)=>({score:s.score,hp:s.player.hp,held:s.held,seals:s.seals,combo:s.combo,wave:s.wave,seconds:s.mode==='daily'?Math.max(0,Math.ceil(DAILY_SECONDS-s.elapsed)):Math.floor(s.elapsed),cooldown:s.player.cooldown});
const fmt=(n:number)=>n.toLocaleString('en-US');
const duration=(n:number)=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
const randomSeed=()=>{try{return crypto.getRandomValues(new Uint32Array(1))[0]||1;}catch{return (Date.now()>>>0)||1;}};
const keyDirs:Record<string,Point>={ArrowLeft:{x:-1,y:0},a:{x:-1,y:0},ArrowRight:{x:1,y:0},d:{x:1,y:0},ArrowUp:{x:0,y:-1},w:{x:0,y:-1},ArrowDown:{x:0,y:1},s:{x:0,y:1}};

export function RiftGame({onDaily,onBonus,onUnlimited,onArchive}:{onDaily:()=>void;onBonus:()=>void;onUnlimited:()=>void;onArchive:()=>void}){
  const [mode,setMode]=useState<RiftMode>('daily'), [date,setDate]=useState(getLocalToday);
  const state=useRef(makeRift('daily',seedForDate(date))), canvas=useRef<HTMLCanvasElement>(null), arenaRef=useRef<HTMLElement>(null);
  const [phase,setPhase]=useState<Phase>('ready'), phaseRef=useRef<Phase>('ready');
  const [hud,setHud]=useState(()=>snapshot(state.current)), [result,setResult]=useState<Result|null>(null),[best,setBest]=useState<Best|null>(()=>readBest('daily',date)),[newRecord,setNewRecord]=useState(false),[shareMsg,setShareMsg]=useState('');
  const keys=useRef(new Set<string>()),pointer=useRef<{id:number;origin:Point;current:Point}|null>(null),dash=useRef(false),reduced=useRef(false),runDate=useRef(date);
  const clearInput=useCallback(()=>{keys.current.clear();pointer.current=null;dash.current=false;},[]);
  const changePhase=useCallback((next:Phase)=>{phaseRef.current=next;setPhase(next);if(next!=='playing')clearInput();},[clearInput]);
  const complete=useCallback((s:RiftState)=>{
    if(!s.result||phaseRef.current!=='playing')return;const r=s.result;
    const record=saveBest(s.mode,runDate.current,r);setBest(record.best);setNewRecord(record.record);setResult(r);setHud(snapshot(s));changePhase('finished');
  },[changePhase]);
  const start=useCallback((chosen:RiftMode=mode)=>{
    const day=getLocalToday();setDate(day);runDate.current=day;setMode(chosen);setBest(readBest(chosen,day));
    state.current=makeRift(chosen,chosen==='daily'?seedForDate(day):randomSeed());
    clearInput();setHud(snapshot(state.current));setResult(null);setNewRecord(false);setShareMsg('');changePhase('playing');
    requestAnimationFrame(()=>{canvas.current?.focus({preventScroll:true});const rect=arenaRef.current?.getBoundingClientRect();if(innerWidth<680||(rect&&rect.bottom>innerHeight-12))arenaRef.current?.scrollIntoView({block:'start',behavior:'auto'});});
  },[mode,changePhase,clearInput]);
  const choose=useCallback((m:RiftMode)=>{
    if(phaseRef.current==='playing')return;
    const d=getLocalToday();setDate(d);setMode(m);runDate.current=d;setBest(readBest(m,d));state.current=makeRift(m,m==='daily'?seedForDate(d):randomSeed());setHud(snapshot(state.current));setResult(null);setNewRecord(false);changePhase('ready');
  },[changePhase]);
  const pause=useCallback(()=>{if(phaseRef.current==='playing')changePhase('paused');},[changePhase]);
  const resume=useCallback(()=>{if(phaseRef.current==='paused'){changePhase('playing');requestAnimationFrame(()=>canvas.current?.focus({preventScroll:true}));}},[changePhase]);
  useEffect(()=>{
    const el=canvas.current;if(!el)return;const c=el.getContext('2d');if(!c)return;
    let raf=0,last=0,acc=0,lastHud=0;
    const resize=()=>{const rect=el.getBoundingClientRect();const dpr=Math.min(2,window.devicePixelRatio||1);const w=Math.max(1,Math.round(rect.width*dpr)),h=Math.max(1,Math.round(rect.height*dpr));if(el.width!==w||el.height!==h){el.width=w;el.height=h;}};
    const observer=new ResizeObserver(resize);observer.observe(el);resize();
    const mq=matchMedia('(prefers-reduced-motion: reduce)');const media=()=>{reduced.current=mq.matches;};media();mq.addEventListener('change',media);
    const frame=(ms:number)=>{
      const dt=last?Math.min(.05,(ms-last)/1000):0;last=ms;
      const s=state.current;
      if(phaseRef.current==='playing'){
        acc+=dt;
        let x=0,y=0;for(const k of keys.current){const d=keyDirs[k];if(d){x+=d.x;y+=d.y;}}
        if(pointer.current){const p=pointer.current,dx=p.current.x-p.origin.x,dy=p.current.y-p.origin.y,len=Math.hypot(dx,dy);if(len>4){const strength=Math.min(1,len/42);x=dx/len*strength;y=dy/len*strength;}}
        while(acc>=1/60&&!s.result){const input:Input={x,y,dash:dash.current};dash.current=false;stepRift(s,input,1/60);acc-=1/60;}
        if(ms-lastHud>=95||s.result){setHud(snapshot(s));lastHud=ms;}
        if(s.result)complete(s);
      }else{acc=0;}
      c.setTransform(el.width/W,0,0,el.height/H,0,0);drawRift(c,s,phaseRef.current==='playing'?s.elapsed:phaseRef.current==='ready'?ms/1000:s.elapsed,pointer.current,reduced.current);
      raf=requestAnimationFrame(frame);
    };raf=requestAnimationFrame(frame);
    return()=>{cancelAnimationFrame(raf);observer.disconnect();mq.removeEventListener('change',media);};
  },[complete]);
  useEffect(()=>{
    const onKey=(e:KeyboardEvent)=>{
      const k=e.key.length===1?e.key.toLowerCase():e.key;
      if((e.target as HTMLElement|null)?.matches?.('input,textarea,select,[contenteditable]'))return;
      if(phaseRef.current==='playing'){
        if(k in keyDirs){e.preventDefault();keys.current.add(k);}
        else if(k===' '||k==='Shift'){if(k===' '&&(e.target as HTMLElement|null)?.matches('button,a'))return;e.preventDefault();if(!e.repeat)dash.current=true;}
        else if(k==='Escape'||k==='p'){e.preventDefault();pause();}
      }else if(phaseRef.current==='paused'&&(k==='Escape'||k==='p')){e.preventDefault();resume();}
    };
    const up=(e:KeyboardEvent)=>keys.current.delete(e.key.length===1?e.key.toLowerCase():e.key);
    const hidden=()=>{if(document.hidden)pause();};
    const blur=()=>{clearInput();pause();};
    window.addEventListener('keydown',onKey);window.addEventListener('keyup',up);window.addEventListener('blur',blur);document.addEventListener('visibilitychange',hidden);
    return()=>{window.removeEventListener('keydown',onKey);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',hidden);};
  },[pause,resume,clearInput]);
  const point=(e:React.PointerEvent<HTMLCanvasElement>):Point=>{const r=e.currentTarget.getBoundingClientRect();return {x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height};};
  const pointerDown=(e:React.PointerEvent<HTMLCanvasElement>)=>{
    if(phaseRef.current!=='playing'||pointer.current)return;e.preventDefault();e.currentTarget.focus({preventScroll:true});const p=point(e);pointer.current={id:e.pointerId,origin:p,current:p};e.currentTarget.setPointerCapture(e.pointerId);
  };
  const pointerMove=(e:React.PointerEvent<HTMLCanvasElement>)=>{if(pointer.current?.id===e.pointerId)pointer.current.current=point(e);};
  const pointerUp=(e:React.PointerEvent<HTMLCanvasElement>)=>{if(pointer.current?.id===e.pointerId)pointer.current=null;};
  async function shareRun(){
    if(!result)return;const text=`RIFT 616 · ${mode==='daily'?'Daily '+runDate.current:'Endless'}\n${fmt(result.score)} points · ${result.seals} rifts sealed · x${result.combo} chain\n${result.cleared?'Multiverse secured!':duration(result.elapsed)+' survived'}\n${location.origin}/`;
    try{if(navigator.share){await navigator.share({title:'RIFT 616',text});return;}await navigator.clipboard.writeText(text);setShareMsg('Run copied!');}catch(e){if((e as Error).name!=='AbortError')setShareMsg('Could not share. You can screenshot this run.');}
  }
  const playing=phase==='playing',ready=phase==='ready',finished=phase==='finished';
  return <main className="container rift-home">
    <section className="rift-mast">
      <div><span className="rift-overline"><span className="rift-online"/> ARCADE ORIGINAL · ACTION</span><h1>RIFT<span>616</span></h1><p className="rift-subtitle">The multiverse is cracking. You’re the last line of defense.</p></div>
      <div className="rift-mast-aside"><div className="rift-record-label"><Trophy size={16}/> YOUR BEST</div><strong>{best?fmt(best.score):'—'}</strong><small>{mode==='daily'?"Today’s challenge":"Endless survival"}</small></div>
    </section>
    <div className="rift-layout">
      <section ref={arenaRef} className="rift-console" aria-label="Rift 616 game">
        <div className="rift-modebar" role="group" aria-label="Game mode">
          <button type="button" aria-pressed={mode==='daily'} onClick={()=>choose('daily')} disabled={playing||phase==='paused'}><Clock3 size={16}/> Daily Rift <span>75s</span></button>
          <button type="button" aria-pressed={mode==='endless'} onClick={()=>choose('endless')} disabled={playing||phase==='paused'}><Infinity size={17}/> Endless <span>Survival</span></button>
        </div>
        <div className="rift-hud" aria-label="Run status">
          <div className="rift-hud-stat"><small>SCORE</small><strong data-testid="rift-score">{fmt(hud.score)}</strong></div>
          <div className="rift-hud-stat rift-hud-time"><small>{mode==='daily'?'TIME LEFT':'SURVIVED'}</small><strong data-testid="rift-time">{duration(hud.seconds)}</strong></div>
          <div className="rift-hud-stat"><small>WAVE</small><strong>{String(hud.wave).padStart(2,'0')}</strong></div>
          <div className="rift-hud-hearts" aria-label={hud.hp+' hearts'}>{[1,2,3].map(n=><Heart key={n} size={17} fill={n<=hud.hp?'currentColor':'none'} className={n<=hud.hp?'alive':''}/>)}</div>
          <button className="rift-pause" type="button" onClick={phase==='paused'?resume:pause} disabled={!playing&&phase!=='paused'} aria-label={phase==='paused'?'Resume':'Pause'}>{phase==='paused'?<Play size={17}/>:<Pause size={17}/>}</button>
        </div>
        <div className="rift-canvas-wrap">
          <canvas ref={canvas} tabIndex={0} aria-label="Rift arena. Drag to move or use arrow keys or WASD. Space or Shift to phase dash." onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onLostPointerCapture={pointerUp}/>
          {ready&&<div className="rift-overlay">
            <div className="rift-emblem" aria-hidden="true"><span/><span/><Sparkles size={38}/></div>
            <div className="rift-overlay-tag">{mode==='daily'?'DAILY CHALLENGE':'ENDLESS SURVIVAL'}</div>
            <h2>{mode==='daily'?'Seal the breach.':'How long can you last?'}</h2>
            <p>{mode==='daily'?'Collect energy shards, seal 3 rifts, and survive 75 seconds. Every day brings a new pattern.':'The rifts keep opening. Bank shards, dodge anomalies, and beat your own record.'}</p>
            <button className="rift-primary" type="button" onClick={()=>start()}><Play fill="currentColor" size={18}/> {mode==='daily'?'Start Daily Rift':'Start Endless'}</button>
            <div className="rift-overlay-controls"><span>Drag / WASD</span><span>Space · Dash</span></div>
          </div>}
          {phase==='paused'&&<div className="rift-overlay"><div className="rift-overlay-tag">RUN PAUSED</div><h2>Take a breather.</h2><p>Your run is frozen until you’re ready.</p><button className="rift-primary" type="button" onClick={resume}><Play size={18} fill="currentColor"/> Resume</button><button className="rift-link" type="button" onClick={()=>choose(mode)}>Return to menu</button></div>}
          {finished&&result&&<div className="rift-overlay rift-end"><div className="rift-emblem" aria-hidden="true"><span/><Trophy size={36}/></div>
            <div className="rift-overlay-tag">{newRecord?'NEW PERSONAL BEST':result.cleared?'MISSION CLEARED':result.reason==='health'?'RUN OVER':'TIME COMPLETE'}</div>
            <h2>{result.cleared?'Multiverse secured.':result.reason==='time'?'You survived!':'The rift wins this round.'}</h2>
            <strong className="rift-final-score" data-testid="rift-final-score">{fmt(result.score)}</strong><small>POINTS</small>
            <div className="rift-result-grid"><div><strong>{result.seals}</strong><small>Rifts sealed</small></div><div><strong>{result.shards}</strong><small>Shards</small></div><div><strong>x{result.combo}</strong><small>Best chain</small></div></div>
            <button className="rift-primary" type="button" onClick={()=>start()}><RotateCcw size={17}/> Play again</button>
            <button className="rift-link" type="button" onClick={shareRun}><Share2 size={15}/> Share run</button>{shareMsg&&<span role="status" className="rift-share-msg">{shareMsg}</span>}
          </div>}
        </div>
        <div className="rift-controls">
          <div className="rift-charge"><div className="rift-charge-label"><span>RIFT CHARGE</span><strong>{Math.min(3,hud.held)}/3</strong></div><div className="rift-charge-dots">{[1,2,3].map(n=><span key={n} className={n<=hud.held?'charged':''}/>)}</div><small>{hud.held>=3?'Reach the glowing portal!':hud.combo>1?'Chain x'+hud.combo+' · keep collecting':'Collect 3 shards'}</small></div>
          <div className="rift-seals"><strong>{hud.seals}{mode==='daily'?'/'+SEAL_TARGET:''}</strong><span>SEALED</span></div>
          <button className="rift-dash" aria-label="Phase dash" type="button" disabled={!playing||hud.cooldown>0.03} onClick={()=>{dash.current=true;canvas.current?.focus({preventScroll:true});}}><Zap size={19} fill="currentColor"/><span>{hud.cooldown>0.03?hud.cooldown.toFixed(1)+'s':'DASH'}</span><i style={{width:(1-Math.min(1,hud.cooldown/DASH_COOLDOWN))*100+'%'}}/></button>
        </div>
      </section>
      <aside className="rift-sidebar">
        <section className="rift-panel"><div className="rift-panel-heading"><CircleHelp size={19}/><h2>Mission briefing</h2></div>
          <div className="rift-brief-row"><span className="rift-brief-icon cyan"><Sparkles size={20}/></span><div><strong>Collect energy</strong><p>Grab glowing shards. Collect quickly to build up to a ×5 chain.</p></div></div>
          <div className="rift-brief-row"><span className="rift-brief-icon gold"><Scan size={20}/></span><div><strong>Seal the rifts</strong><p>Carry 3 shards to the portal. Every second seal restores a heart.</p></div></div>
          <div className="rift-brief-row"><span className="rift-brief-icon purple"><Shield size={20}/></span><div><strong>Phase through danger</strong><p>Dash through anomalies to clear them. Watch the warning lines and move before they fire.</p></div></div>
          <div className="rift-keyboard"><Gamepad2 size={16}/><span><b>Mobile:</b> Drag anywhere in the arena. Tap DASH.<br/><b>PC:</b> WASD or arrows · Space / Shift · P to pause.</span></div>
        </section>
        <section className="rift-panel rift-gauntlet"><span className="rift-feature-pill"><Bookmark size={14}/> DAILY GAUNTLET</span><h2>Still got Marvel knowledge?</h2><p>The seven daily puzzles are right where you left them. Play for your streaks and bragging rights.</p><button type="button" className="rift-secondary" onClick={onDaily}>Play Daily Gauntlet <ArrowRight size={17}/></button><div className="rift-alt-links"><button type="button" onClick={onUnlimited}>Unlimited</button><button type="button" onClick={onBonus}>Bonus games</button><button type="button" onClick={onArchive}>Archive</button></div></section>
        <p className="rift-note">Rift scores are local personal records, not part of the puzzle streaks or a global leaderboard. Unofficial Marvel-inspired fan game.</p>
      </aside>
    </div>
    <footer className="rift-footer"><button type="button" onClick={onDaily}><ArrowLeft size={15}/> Daily puzzle arcade</button><span>ARCADE 616 · FAN PROJECT · NO AFFILIATION WITH MARVEL OR DISNEY</span></footer>
  </main>;
}
export default RiftGame;

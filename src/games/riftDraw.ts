import { W,H,type RiftState,type Point } from './riftEngine';
const TAU=Math.PI*2;
function circle(c:CanvasRenderingContext2D,x:number,y:number,r:number){c.beginPath();c.arc(x,y,r,0,TAU);}
function line(c:CanvasRenderingContext2D,x:number,y:number,x2:number,y2:number){c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke();}
function poly(c:CanvasRenderingContext2D,x:number,y:number,r:number,n:number,a:number){c.beginPath();for(let i=0;i<n;i++){const t=a+i*TAU/n,xx=x+Math.cos(t)*r,yy=y+Math.sin(t)*r;i?c.lineTo(xx,yy):c.moveTo(xx,yy);}c.closePath();}
const stars=Array.from({length:90},(_,i)=>({x:(i*97+43)%W,y:(i*193+19)%H,a:.12+(i%7)*.04}));
export function drawRift(c:CanvasRenderingContext2D,s:RiftState,clock:number,joystick:{origin:Point;current:Point}|null,reduced:boolean){
  const t=reduced?0:clock;
  const g=c.createLinearGradient(0,0,W,H);g.addColorStop(0,'#0b1030');g.addColorStop(.55,'#12112c');g.addColorStop(1,'#070d20');c.fillStyle=g;c.fillRect(0,0,W,H);
  // Original comic-book arena artwork: abstract skyline, celestial grid and portal runes.
  const glow=c.createRadialGradient(W/2,H*.42,0,W/2,H*.42,300);glow.addColorStop(0,'#32205b66');glow.addColorStop(1,'#18133100');c.fillStyle=glow;c.fillRect(0,0,W,H);
  c.strokeStyle='#8271c913';c.lineWidth=1;
  for(let x=0;x<W;x+=28)line(c,x,0,x,H);
  for(let y=0;y<H;y+=28)line(c,0,y,W,y);
  for(const a of stars){c.fillStyle=`rgba(162,196,255,${a.a})`;c.fillRect(a.x,a.y,1.5,1.5);}
  c.fillStyle='#0a0d20aa';c.strokeStyle='#7661b42d';
  for(let i=0;i<15;i++){const x=i*34-8,hh=25+((i*37)%67);c.fillRect(x,H-hh,29,hh);c.strokeRect(x,H-hh,29,hh);for(let r=H-hh+9;r<H-8;r+=12){c.fillStyle='#bb8c6329';c.fillRect(x+5,r,4,4);c.fillRect(x+16,r,4,4);c.fillStyle='#0a0d20aa';}}
  c.strokeStyle='#7859c747';c.lineWidth=1.2;circle(c,W/2,H*.48,169);c.stroke();circle(c,W/2,H*.48,184);c.stroke();
  c.save();c.setLineDash([4,12]);circle(c,W/2,H*.48,202);c.stroke();c.restore();
  c.strokeStyle='#957ff22e';c.lineWidth=1.5;c.strokeRect(7,7,W-14,H-14);
  for(const b of s.beams){c.save();const warn=b.warn>0;c.fillStyle=warn?'#ff5bc526':'#ff6ae9a8';c.strokeStyle=warn?'#ff78cf99':'#fff0fa';c.lineWidth=warn?1:3;if(b.axis==='x'){c.fillRect(b.pos-b.width/2,0,b.width,H);line(c,b.pos,0,b.pos,H);}else{c.fillRect(0,b.pos-b.width/2,W,b.width);line(c,0,b.pos,W,b.pos);}c.restore();}
  const portal=s.portal,charged=s.held>=3,pr=charged?30:24;
  c.save();c.translate(portal.x,portal.y);
  const pg=c.createRadialGradient(0,0,0,0,0,62);pg.addColorStop(0,charged?'#ffc65d66':'#ad6cff46');pg.addColorStop(1,'#0000');c.fillStyle=pg;circle(c,0,0,62);c.fill();
  c.strokeStyle=charged?'#ffd37b':'#b38bff';c.lineWidth=charged?3:2;c.shadowColor=c.strokeStyle;c.shadowBlur=charged?18:9;circle(c,0,0,pr);c.stroke();circle(c,0,0,pr-8);c.stroke();c.shadowBlur=0;
  c.rotate(t*.6);for(let i=0;i<12;i++){const a=i*TAU/12;c.save();c.rotate(a);c.strokeStyle=charged?'#ffcf80':'#a27ff4';c.lineWidth=1.5;line(c,pr+3,0,pr+10,0);c.restore();}
  c.rotate(-t*1.2);poly(c,0,0,pr-3,6,0);c.stroke();c.restore();
  c.font='700 10px system-ui,sans-serif';c.textAlign='center';c.fillStyle=charged?'#ffe9b5':'#c9b5f9';c.fillText(charged?'SEAL RIFT':'RIFT',portal.x,portal.y+pr+19);
  for(const sh of s.shards){const bob=reduced?0:Math.sin(t*2+sh.spin)*2;const y=sh.y+bob;c.save();c.translate(sh.x,y);c.rotate(reduced?sh.spin:t*.65+sh.spin);c.shadowColor=`hsl(${sh.hue} 95% 65%)`;c.shadowBlur=14;c.fillStyle=`hsl(${sh.hue} 85% 55%)`;poly(c,0,0,11,4,0);c.fill();c.shadowBlur=0;c.strokeStyle='#ffffffc9';c.lineWidth=1.4;c.stroke();c.fillStyle='#ffffffda';poly(c,-2,-2,4,4,0);c.fill();c.restore();}
  for(const a of s.anomalies){c.save();c.translate(a.x,a.y);
    if(a.warn>0){c.strokeStyle='#ff80c4b8';c.lineWidth=1.7;c.setLineDash([4,4]);circle(c,0,0,a.r+10+a.warn*8);c.stroke();c.setLineDash([]);c.globalAlpha=.45;}
    c.rotate(a.phase);c.shadowColor=`hsl(${a.hue} 95% 63%)`;c.shadowBlur=12;c.fillStyle='#301741';c.strokeStyle=`hsl(${a.hue} 90% 66%)`;c.lineWidth=2;poly(c,0,0,a.r,6,0);c.fill();c.stroke();c.shadowBlur=0;c.fillStyle='#fba0d8';poly(c,0,0,a.r*.43,3,Math.PI/2);c.fill();c.restore();
  }
  if(!reduced)for(const p of s.sparks){c.globalAlpha=Math.max(0,p.life/p.max);c.fillStyle=`hsl(${p.hue} 90% 65%)`;circle(c,p.x,p.y,2.4);c.fill();}c.globalAlpha=1;
  const p=s.player;c.save();c.translate(p.x,p.y);
  c.fillStyle='#0007';c.beginPath();c.ellipse(0,12,14,6,0,0,TAU);c.fill();
  if(p.invuln>0||p.dash>0){c.strokeStyle=p.dash>0?'#76e9ff':'#f4c6ff';c.lineWidth=2.5;circle(c,0,0,18);c.stroke();}
  if(p.invuln>0&&!reduced&&p.dash<=0)c.globalAlpha=.6+.4*Math.abs(Math.sin(t*18));
  c.rotate(p.face+Math.PI/2);c.fillStyle='#aa2449';c.strokeStyle='#ff9463';c.lineWidth=1.6;
  c.beginPath();c.moveTo(-7,-2);c.quadraticCurveTo(-15,8,-16,17);c.lineTo(0,11);c.lineTo(16,17);c.quadraticCurveTo(15,8,7,-2);c.closePath();c.fill();c.stroke();
  c.fillStyle='#253a63';c.strokeStyle='#7dc9f1';c.beginPath();c.roundRect(-8,-8,16,20,5);c.fill();c.stroke();
  c.fillStyle='#ffe3b7';circle(c,0,-12,7);c.fill();c.strokeStyle='#e8b776';c.stroke();
  c.fillStyle='#2b2842';c.fillRect(-5,-13,3,2);c.fillRect(2,-13,3,2);
  c.fillStyle='#ffd070';poly(c,0,1,4,4,0);c.fill();c.restore();
  if(joystick){const {origin,current}=joystick;const dx=current.x-origin.x,dy=current.y-origin.y,d=Math.max(1,Math.hypot(dx,dy)),r=Math.min(42,d);c.fillStyle='#101a3880';c.strokeStyle='#cbd5ff66';c.lineWidth=1.5;circle(c,origin.x,origin.y,43);c.fill();c.stroke();c.fillStyle='#b8d8ff99';circle(c,origin.x+dx/d*r,origin.y+dy/d*r,15);c.fill();}
  if(s.messageTime>0){c.save();c.globalAlpha=Math.min(1,s.messageTime*2);c.font='700 12px system-ui,sans-serif';const wid=Math.min(W-24,c.measureText(s.message).width+30);c.fillStyle='#111628dd';c.beginPath();c.roundRect((W-wid)/2,14,wid,28,8);c.fill();c.fillStyle='#f4e4ff';c.textAlign='center';c.fillText(s.message,W/2,32);c.restore();}
}

import { useId } from 'react';
import './multiverse.css';

/** Original vector illustration. The art is decorative and no network image is needed. */
export function MultiversePlanet() {
  const uid=useId().replace(/:/g,'');
  const id=(s:string)=>uid+s;
  const ref=(s:string)=>'url(#'+id(s)+')';
  return <div className="multiverse-art" aria-hidden="true">
    <svg viewBox="0 0 560 310" preserveAspectRatio="xMidYMid slice" focusable="false">
      <defs>
        <radialGradient id={id('nebula')}><stop stopColor="#7537ad" stopOpacity=".53"/><stop offset="1" stopColor="#101323" stopOpacity="0"/></radialGradient>
        <radialGradient id={id('halo')}><stop offset=".68" stopColor="#6de4ff" stopOpacity="0"/><stop offset=".87" stopColor="#6de4ff" stopOpacity=".26"/><stop offset="1" stopColor="#284fa0" stopOpacity="0"/></radialGradient>
        <radialGradient id={id('globe')} cx=".27" cy=".23" r=".84"><stop stopColor="#4fc6df"/><stop offset=".37" stopColor="#275c9d"/><stop offset=".72" stopColor="#1a2d5a"/><stop offset="1" stopColor="#0b1023"/></radialGradient>
        <linearGradient id={id('rim')} x1="0" x2="1" y1="0" y2="1"><stop stopColor="#dcfdff"/><stop offset=".4" stopColor="#70d0e9"/><stop offset=".73" stopColor="#283b7e"/><stop offset="1" stopColor="#090c19"/></linearGradient>
        <linearGradient id={id('land')} x1="0" x2="1" y1="0" y2="1"><stop stopColor="#8bf0ca"/><stop offset=".45" stopColor="#347887"/><stop offset="1" stopColor="#233052"/></linearGradient>
        <linearGradient id={id('orbit')}><stop stopColor="#f5b731" stopOpacity=".1"/><stop offset=".4" stopColor="#ffd16f" stopOpacity=".95"/><stop offset="1" stopColor="#f08d4a" stopOpacity=".12"/></linearGradient>
        <clipPath id={id('clip')}><circle cx="355" cy="153" r="103"/></clipPath>
        <pattern id={id('grid')} width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0v24" fill="none" stroke="#a3a8d1" opacity=".08" strokeWidth=".55"/></pattern>
      </defs>
      <rect width="560" height="310" fill={ref('grid')}/>
      <ellipse cx="345" cy="136" rx="240" ry="153" fill={ref('nebula')}/>
      {Array.from({length:65},(_,i)=>{const x=(i*73+29)%553,y=(i*137+13)%303;return <circle key={i} cx={x} cy={y} r={i%13===0?1.4:.65} fill={i%5===0?'#ffd484':'#c0d7ff'} opacity={.24+(i%5)*.12}/>})}
      <g fill="none" stroke="#7898c9" opacity=".24"><ellipse cx="355" cy="153" rx="174" ry="127" strokeDasharray="3 9" transform="rotate(-19 355 153)"/><ellipse cx="355" cy="153" rx="206" ry="74" transform="rotate(24 355 153)"/><circle cx="355" cy="153" r="139" strokeDasharray="1 10"/></g>
      <g transform="rotate(-20 355 153)"><ellipse cx="355" cy="153" rx="189" ry="55" stroke={ref('orbit')} strokeWidth="1.8" fill="none"/><circle cx="180" cy="134" r="5" fill="#ffd16f"/><circle cx="180" cy="134" r="11" fill="none" stroke="#ffd16f" opacity=".45"/></g>
      <circle cx="355" cy="153" r="125" fill={ref('halo')}/>
      <circle cx="355" cy="153" r="103" fill={ref('globe')} stroke={ref('rim')} strokeWidth="2"/>
      <g clipPath={ref('clip')}>
        <g fill={ref('land')} opacity=".92" stroke="#5e98b0" strokeWidth=".55">
          <path d="M278 78l13-17 18 3 14 12 18-2 14 10-9 11-22 4-9 13-6 15-17-3-11 14-10-18-15-6 7-13z"/>
          <path d="M313 129l12 12 19 4 12 19-1 19-10 7-2 17-17 27-6-22-14-21 8-15-8-16z"/>
          <path d="M365 78l18-14 12 5 6 12 23 1 16 12-3 17-17 9-10 11-12-7-15 8-18-12-3-13-13-8z"/>
          <path d="M384 129l16 9 11 19-10 8-6 20-12 12-13-16-5-23 9-14z"/>
          <path d="M421 198l19-11 18 8 10 12-12 10-27-5z"/>
          <path d="M344 49l14 5 9 13-8 7-18-10z"/>
        </g>
        <g fill="none" stroke="#b9f1ff" strokeWidth=".7" opacity=".23"><ellipse cx="355" cy="153" rx="66" ry="103"/><ellipse cx="355" cy="153" rx="31" ry="103"/><path d="M252 153H458M268 100Q355 127 442 100M268 206Q355 179 442 206"/></g>
        <g fill="none" stroke="#e5f9ff" strokeWidth="7" strokeLinecap="round" opacity=".13"><path d="M261 100q50-9 84 11t93-8"/><path d="M258 177q30 15 70 7t71 2"/><path d="M368 64q24 6 44 2"/></g>
        <g fill="#ffe38a" opacity=".68">{Array.from({length:29},(_,i)=><circle key={i} cx={300+(i*37)%120} cy={80+(i*29)%108} r={i%4===0?1.5:.7}/>)}</g>
      </g>
      <path d="M174 177c37 28 151 26 267-20 54-21 89-48 99-67" transform="rotate(-20 355 153)" stroke={ref('orbit')} strokeWidth="2" fill="none"/>
      <circle cx="511" cy="62" r="16" fill="#4d4775" stroke="#a99bc9" strokeWidth=".8"/><circle cx="507" cy="57" r="3" fill="#8c82ae"/><circle cx="518" cy="68" r="4" fill="#302f5b"/>
      <path d="M465 251h46m-17-7v14" stroke="#f5b731" strokeOpacity=".67" strokeWidth=".8"/>
      <g fontFamily="monospace" fontWeight="700" fill="#a6c5e7"><text x="466" y="267" fontSize="10" letterSpacing="2">E-616</text><text x="466" y="280" fontSize="7" opacity=".65">ORBIT / 01</text></g>
    </svg>
  </div>
}

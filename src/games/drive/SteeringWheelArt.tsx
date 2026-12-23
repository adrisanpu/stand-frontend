import type { CSSProperties } from 'react'

export default function SteeringWheelArt({ id, style }: { id: string; style?: CSSProperties }) {
  return <svg className="drive-stage__wheel-svg" viewBox="0 0 180 180" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style={style}>
    <defs>
      <linearGradient id={`${id}-rim`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#494949" /><stop offset="25%" stopColor="#151515" />
        <stop offset="68%" stopColor="#080808" /><stop offset="100%" stopColor="#373737" />
      </linearGradient>
      <linearGradient id={`${id}-spoke`} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#777a7b" /><stop offset="45%" stopColor="#343739" /><stop offset="100%" stopColor="#181a1b" />
      </linearGradient>
      <radialGradient id={`${id}-hub`}>
        <stop offset="0%" stopColor="#393939" /><stop offset="80%" stopColor="#151515" /><stop offset="100%" stopColor="#080808" />
      </radialGradient>
    </defs>
    <circle cx="90" cy="90" r="72" fill="none" stroke="#050505" strokeWidth="20" />
    <circle cx="90" cy="90" r="72" fill="none" stroke={`url(#${id}-rim)`} strokeWidth="16" />
    <circle cx="90" cy="90" r="72" fill="none" stroke="#777" strokeOpacity="0.35" strokeWidth="1" />
    <circle cx="90" cy="90" r="62" fill="none" stroke="#aaa" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="1 4" />
    <path d="M25 79 L70 83 L77 99 L31 102 Z" fill={`url(#${id}-spoke)`} stroke="#0a0a0a" strokeWidth="2" />
    <path d="M155 79 L110 83 L103 99 L149 102 Z" fill={`url(#${id}-spoke)`} stroke="#0a0a0a" strokeWidth="2" />
    <path d="M78 102 L82 150 L98 150 L102 102 Z" fill={`url(#${id}-spoke)`} stroke="#0a0a0a" strokeWidth="2" />
    <path d="M35 86 L65 89 M145 86 L115 89 M87 121 L88 143 M93 121 L92 143" stroke="#aaa" strokeOpacity="0.45" strokeWidth="1.5" strokeLinecap="round" />
    <circle cx="90" cy="90" r="23" fill={`url(#${id}-hub)`} stroke="#070707" strokeWidth="3" />
    <circle cx="90" cy="90" r="16" fill="none" stroke="#5b5b5b" strokeWidth="1" />
    <path d="M82 92 L90 86 L98 92" fill="none" stroke="#8f8f8f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="90" cy="72" r="1.5" fill="#929292" /><circle cx="74" cy="99" r="1.5" fill="#929292" /><circle cx="106" cy="99" r="1.5" fill="#929292" />
    <path d="M84 18 L96 18" stroke="#a5a5a5" strokeWidth="2" strokeLinecap="round" />
  </svg>
}

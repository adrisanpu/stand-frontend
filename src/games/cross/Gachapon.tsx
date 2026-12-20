import { useEffect, useState } from 'react'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import './gachapon.css'

const colors = ['#ff5973', '#fbc744', '#5faaff', '#48dbb4', '#ff9256', '#ba8aff']

/** Pure presentation: no draw, award data or redemption side effects. */
export default function Gachapon({ onReveal }: { onReveal: () => void }) {
  const { t } = useParticipantLanguage()
  // Freeze the initial batch. A later poll may already contain the next one.
  const [reveal] = useState(() => onReveal)
  useEffect(() => {
    const timer = window.setTimeout(reveal, 2100)
    return () => window.clearTimeout(timer)
  }, [reveal])
  return <div className="cross-gacha">
    <strong role="status">{t('¡Nueva cápsula!')}</strong>
    <svg viewBox="0 0 220 230" aria-hidden="true">
      <rect x="15" y="8" width="190" height="214" rx="26" fill="#fc576b" stroke="#411d36" strokeWidth="6"/>
      <rect x="23" y="30" width="174" height="110" rx="12" fill="#381b33"/>
      {Array.from({ length: 15 }, (_, i) => <g key={i} transform={`translate(${46 + (i % 5) * 32} ${54 + Math.floor(i / 5) * 33})`}>
        <g className="cross-gacha__ball" style={{ animationDelay: `${-i * 0.09}s` }}>
          <circle r="15" fill="#fff1df"/>
          <path d="M-15 0a15 15 0 1 1 30 0z" fill={colors[i % colors.length]}/>
          <path d="M-15 0h30" stroke="#381b33" strokeWidth="3"/>
          <circle cx="-6" cy="-6" r="3" fill="white"/>
        </g>
      </g>)}
      <path d="M38 36v94" stroke="#fff" strokeOpacity=".24" strokeWidth="11"/>
      <circle cx="64" cy="178" r="28" fill="#ffca59" stroke="#411d36" strokeWidth="5"/>
      <rect className="cross-gacha__dial" x="42" y="171" width="44" height="14" rx="7" fill="#411d36"/>
      <rect x="108" y="151" width="78" height="56" rx="10" fill="#381b33"/>
      <g transform="translate(147 181)">
        <g className="cross-gacha__drop">
          <path className="cross-gacha__lid" d="M-20 0a20 20 0 1 1 40 0z" fill="#5faaff"/>
          <path d="M-20 2a20 20 0 0 0 40 0z" fill="#fff1df"/>
        </g>
      </g>
    </svg>
    <button type="button" className="participant-primary-action px-5 py-2" onClick={reveal}>{t('Ver premios')}</button>
  </div>
}

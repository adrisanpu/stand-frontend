import type { RpsMove } from './duel3Types'

/**
 * Bold `stand.` wordmark with cobalt blue period matching reference screens.
 */
export function StandWordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`duel3-brand-wordmark ${className}`.trim()} aria-label="stand.">
      stand<span className="duel3-brand-dot">.</span>
    </span>
  )
}

/**
 * Cobalt-blue glass laurel medal with rank number (`#1`, `#2`, etc.).
 */
export function CrystalMedal({ rank }: { rank: number }) {
  return (
    <span className="duel3-medal" aria-label={`Puesto ${rank}`}>
      <svg viewBox="0 0 40 40" className="duel3-medal__svg" aria-hidden="true">
        <defs>
          <linearGradient id="duel3MedalGlass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#6eb4ff" stopOpacity="0.95" />
            <stop offset="45%" stopColor="#1656eb" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#08246e" stopOpacity="0.98" />
          </linearGradient>
        </defs>
        <circle
          cx="20"
          cy="20"
          r="15.5"
          fill="url(#duel3MedalGlass)"
          stroke="#95ccff"
          strokeOpacity="0.7"
          strokeWidth="1.4"
        />
        {/* Subtle laurel arcs */}
        <path
          d="M9.5 26.5c-2.5-3.8-2.2-9.5.8-13M30.5 26.5c2.5-3.8 2.2-9.5-.8-13"
          fill="none"
          stroke="#bae0ff"
          strokeOpacity="0.65"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
      <span className="duel3-medal__text">#{rank}</span>
    </span>
  )
}

/**
 * Cobalt glass circular badge displaying player's initial in "En la sala".
 */
export function CrystalAvatar({ alias }: { alias: string }) {
  const initial = (alias.trim().charAt(0) || 'J').toUpperCase()
  return (
    <span className="duel3-crystal-avatar" aria-hidden="true">
      {initial}
    </span>
  )
}

export function AudioIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="duel3-ui-icon" aria-hidden="true">
      <path
        d="M11 5 6.5 9H3v6h3.5L11 19V5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      {muted ? (
        <path
          d="m16 9.5 5 5m0-5-5 5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      )}
    </svg>
  )
}

export function RankingBarsIcon() {
  return (
    <svg viewBox="0 0 24 24" className="duel3-ui-icon" aria-hidden="true">
      <path
        d="M5 20v-7h3.5v7H5Zm5.25 0V6h3.5v14h-3.5Zm5.25 0v-10H19v10h-3.5Z"
        fill="currentColor"
      />
    </svg>
  )
}

export function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" className="duel3-pencil-icon" aria-hidden="true">
      <path
        d="m4 20 4.2-.9 9.7-9.7a1.8 1.8 0 0 0 0-2.6l-.7-.7a1.8 1.8 0 0 0-2.6 0L4.9 15.8 4 20Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function QrScanFrameIcon() {
  return (
    <svg viewBox="0 0 24 24" className="duel3-ui-icon" aria-hidden="true">
      <path
        d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8m8 0h2.5A1.5 1.5 0 0 1 20 5.5V8m0 8v2.5A1.5 1.5 0 0 1 18.5 20H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function ShuffleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="duel3-ui-icon" aria-hidden="true">
      <path
        d="M16 4h4v4M4 18l5-5m11-9-7 7m3 9h4v-4m0 4-6-6M4 6l5 5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function CrossedSwordsIcon() {
  return (
    <svg viewBox="0 0 24 24" className="duel3-swords-icon" aria-hidden="true">
      <path
        d="m5 19 4.5-4.5M19 5l-8.5 8.5M14.5 5H19v4.5M19 19l-4.5-4.5M5 5l8.5 8.5M9.5 5H5v4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function PieceVectorFallback({ move }: { move: RpsMove }) {
  if (move === 'rock') {
    return (
      <svg viewBox="0 0 32 32" className="duel3-thumb-svg" aria-hidden="true">
        <path
          d="M9 6.5 19.5 4.5l7.5 7-2.5 11.5-9.5 4-9-4.5-1.5-9z"
          fill="#1b5fff"
          fillOpacity="0.45"
          stroke="#8ec8ff"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (move === 'paper') {
    return (
      <svg viewBox="0 0 32 32" className="duel3-thumb-svg" aria-hidden="true">
        <path
          d="M7 7c5-2 11-1.5 17 1l-2.5 16c-5-2.5-10.5-2.5-16.5-1z"
          fill="#eef4ff"
          fillOpacity="0.88"
          stroke="#ffffff"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 32 32" className="duel3-thumb-svg" aria-hidden="true">
      <circle cx="9.5" cy="10" r="3.6" fill="none" stroke="#4f96ff" strokeWidth="2.1" />
      <circle cx="9.5" cy="22" r="3.6" fill="none" stroke="#4f96ff" strokeWidth="2.1" />
      <path
        d="M12.5 12 27 21M12.5 20 27 11"
        fill="none"
        stroke="#e2ecff"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  )
}

import { useEffect, useRef, useState } from 'react'
import type { Empareja2AssignmentState, Empareja2CatalogPair } from './empareja2Types'
import CardPortrait from './CardPortrait'
import StandBackdrop from './StandBackdrop'
import type { Flight, Transition } from './RevealFlight'
import { impact, reelTick, soundEnabled, unlockSound, whoosh } from './pairSound'
import PairAura from './PairAura'
import './pairReel.css'

type Props = {
  assignment: Empareja2AssignmentState
  catalog: readonly Empareja2CatalogPair[]
  english: boolean
  reducedMotion: boolean
  preview: boolean
  onPreviewEncounter?: () => void
  onComplete: (flight?: Flight) => void
}

type Phase = 'idle' | 'spin' | 'hit' | 'separate' | 'solo'
const colors = ['#19d8bd', '#ff9129', '#ad7aff', '#338dff', '#ed527c', '#ffc444']

function buildReel(catalog: Props['catalog'], assignment: Props['assignment'], seconds: number) {
  const { yourCharacter: self, partnerCharacter: partner } = assignment
  const others = catalog.filter(pair => !pair.characters.some(c => c.name === self.name || c.name === partner.name))
  const count = 4 * seconds + 2
  // The result is fixed by the server, including when a refresh delivers the catalog late.
  const winner: Empareja2CatalogPair = { characters: [self, partner] }
  return Array.from({ length: count + 2 }, (_, index) =>
    index === count ? winner : others.length ? others[index % others.length] : null)
}

// Keep the last three pairs legible. Each detent locks for a beat before
// the next pull, with progressively wider spacing between the clicks.
export function reelProgress(time: number, steps = 21) {
  const t = Math.max(0, Math.min(1, time))
  const stops = [.51, .635, .79, 1]
  if (t < stops[0]) {
    const x = t / stops[0]
    return (1 - 3 / steps) * (1 - (1 - x) ** 1.65)
  }
  for (let i = 1; i < stops.length; i++) {
    if (t > stops[i]) continue
    const u = (t - stops[i - 1]) / (stops[i] - stops[i - 1])
    const x = Math.max(0, (u - .22) / .78)
    return 1 - (4 - i - x * x * (3 - 2 * x)) / steps
  }
  return 1
}

export default function PairReel({ assignment, catalog, english, reducedMotion, preview, onComplete, onPreviewEncounter }: Props) {
  const t = (es: string, en: string) => english ? en : es
  const [phase, setPhase] = useState<Phase>('idle')
  const [sound, setSound] = useState(soundEnabled)
  const [seconds, setSeconds] = useState(5)
  const [mode, setMode] = useState<Transition>('trail')
  const [spinRows, setSpinRows] = useState<ReturnType<typeof buildReel> | null>(null)
  const rows = spinRows ?? buildReel(catalog, assignment, seconds)
  const reel = useRef<HTMLSpanElement>(null)
  const hero = useRef<HTMLSpanElement>(null)
  const touch = useRef<number | null>(null)
  const root = useRef<HTMLElement>(null)
  const idle = phase === 'idle'
  const rolling = idle || phase === 'spin'
  const solo = phase === 'solo'
  const { yourCharacter: self, partnerCharacter: partner } = assignment
  const target = rows.length - 2
  const start = () => {
    if (!idle) return
    unlockSound()
    setSpinRows(rows)
    setPhase(reducedMotion ? 'solo' : 'spin')
  }
  const go = () => {
    if (!solo) return
    if (reducedMotion || !hero.current) return onComplete()
    if (mode === 'trail') whoosh()
    onComplete({
      origin: hero.current.getBoundingClientRect(), mode,
      source: hero.current.querySelector('canvas'), tone: '#ffae32',
    })
  }

  useEffect(() => {
    if (phase === 'idle' || phase === 'solo') return
    if (phase !== 'spin') {
      if (!reducedMotion) {
        if (phase === 'hit') impact()
        else whoosh()
      }
      const ms = reducedMotion ? 0 : phase === 'hit' ? 1550 : 850
      const timer = window.setTimeout(() => setPhase(phase === 'hit' ? 'separate' : 'solo'), ms)
      return () => clearTimeout(timer)
    }
    const track = reel.current!
    const entries = Array.from(track.children) as HTMLElement[]
    const start = performance.now()
    const duration = seconds * 1000
    let frame = 0
    let last = 1
    const notch = root.current?.querySelector<HTMLElement>('.reel-notch')
    const paint = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      const at = 1 + (target - 1) * reelProgress(progress, target - 1)
      const locked = Math.floor(at + .035)
      if (locked > last && locked < target) {
        last = locked
        reelTick(target - last)
        if (notch) notch.dataset.side = last % 2 ? 'left' : 'right'
      }
      root.current?.style.setProperty('--charge', String(Math.max(0, (progress - .5) * 2)))
      track.style.transform = `translate3d(0,${(1 - at) * 100}%,0)`
      const nearest = Math.round(at)
      root.current?.style.setProperty('--tone', nearest === target ? '#ffae32' : colors[nearest % colors.length])
      for (let i = Math.max(0, nearest - 2); i <= Math.min(entries.length - 1, nearest + 2); i++) {
        const amount = Math.min(1, Math.abs(at - i))
        entries[i].style.setProperty('--distance', String(amount))
        // Two short, opposing rolls within a single row never mix different pairs.
        entries[i].style.setProperty('--bend', String(Math.sin(Math.PI * (i - at)) * (1 - amount * .45)))
      }
      frame = requestAnimationFrame(paint)
    }
    frame = requestAnimationFrame(paint)
    const stop = window.setTimeout(() => {
      root.current?.style.setProperty('--tone', '#ffae32')
      setPhase('hit')
    }, reducedMotion ? 0 : duration)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(stop)
    }
  }, [phase, seconds, reducedMotion, target])

  return <section ref={root} className={`pair-reel${preview ? ' reel-preview' : ''}`}
    data-phase={phase} data-still={reducedMotion} aria-label={t('Ruleta de parejas', 'Pair reel')}>
    {!preview && <StandBackdrop />}
    <div className="reel-content">
      {preview && <div className="reel-options">
        <div role="group" aria-label={t('Transición', 'Transition')}>
          {(['glide','jump','trail'] as const).map(value => <button key={value} type="button" aria-pressed={mode === value}
            onClick={() => setMode(value)}>
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              {value === 'glide' ? <path d="M2 14C8 14 9 6 16 6M12 2L17 6L13 11"/> : value === 'jump' ? <path d="M2 16C6 1 11 1 16 15M11 13L16 16L18 10"/> : <><circle cx="14" cy="6" r="4"/><path d="M2 14L8 8M6 17L11 12"/></>}
            </svg>
            {value === 'glide' ? t('Suave','Smooth') : value === 'jump' ? t('Salto','Jump') : t('Estela','Trail')}
          </button>)}
        </div>
        <label>
          <svg width="16" height="16" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.7" fill="none" aria-hidden="true">
            <circle cx="10" cy="11" r="7"/><path d="M10 11V6M7 1H13M15 5L18 3"/>
          </svg>
          <select aria-label={t('Duración de la ruleta', 'Spin duration')} disabled={!idle} value={seconds}
            onChange={event => setSeconds(Number(event.target.value))}>
            {[3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n}>{n} s</option>)}
          </select>
        </label>
      </div>}
      <header aria-live="polite">
        <button type="button" className="reel-sound" aria-pressed={sound}
          aria-label={t('Sonido de la ruleta', 'Reel sound')}
          onClick={() => { unlockSound(!sound); setSound(!sound); if (!sound) reelTick(3) }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 9h4l5-4v14l-5-4H3Z"/>
            <path d={sound ? 'M15 8q4 4 0 8M18 5q7 7 0 14' : 'M16 10l5 5m0-5-5 5'}/>
          </svg>
        </button>
        <div><img src="/images/empareja2-logo.svg" alt="EMPAREJA2" className="w-[45%] max-w-[218px]" /></div>
        <h1 key={rolling ? 'reel' : phase === 'hit' ? 'hit' : 'hero'}>{idle ? t('Gira la ruleta', 'Spin the reel') : phase === 'spin' ? t('¿Quién te tocará?', 'Who will you be?')
          : phase === 'hit' ? t('¡Os ha tocado!', 'Your pair!') : <>{t('Tú eres ', 'You are ')}<em>{self.name}</em></>}</h1>
      </header>
      <button type="button" className="reel-stage" disabled={!idle && !solo}
        aria-label={idle ? t('Girar ruleta', 'Spin reel') : t('Continuar con mi personaje', 'Continue with my character')}
        onPointerDown={e => {
          if (!idle) return
          unlockSound()
          e.currentTarget.setPointerCapture?.(e.pointerId)
          touch.current = e.clientY
        }}
        onPointerMove={e => {
          if (touch.current !== null && Math.abs(e.clientY - touch.current) > 24) {
            touch.current = null
            start()
          }
        }}
        onPointerCancel={() => { touch.current = null }}
        onPointerUp={() => { touch.current = null }}
        onClick={idle ? start : go}>
        {!rolling && !reducedMotion && <span className="reel-bloom" aria-hidden="true" />}
        {phase === 'hit' && <PairAura />}
        <span className="reel-notch" aria-hidden="true"><i/><i/></span>
        <span className="reel-window" aria-hidden="true">
          <span className="reel-track" ref={reel}
            style={rolling ? undefined : { transform: 'translate3d(0,' + ((1-target)*100) + '%,0)' }}>
            {rows.map((pair, i) => {
              const winner = i === target
              return <span className={winner ? 'reel-row reel-winner' : 'reel-row'} key={i}>
                <span className="reel-strip">
                  {pair ? pair.characters.map((card, j) => {
                    const own = winner && j === 0
                    const other = winner && j === 1
                    return <span className={'reel-member' + (own ? ' reel-self' : other ? ' reel-partner' : '')}
                      ref={own ? hero : undefined} key={j}>
                      {other && card.sceneUrl && <img src={card.sceneUrl} alt=""/>}
                      <CardPortrait card={card} size={winner ? 512 : 192} foregroundOnly={other}/>
                      <strong>{card.name}</strong>
                    </span>
                  }) : <><b>?</b><b>?</b></>}
                  <span className="reel-plus">+</span>
                </span>
              </span>
            })}
          </span>
        </span>
        {phase === 'hit' && <span className="reel-impact" aria-hidden="true" />}
      </button>
      <footer aria-live="polite">
        {idle && <>
          <button type="button" className="reel-cta" onClick={start}>
            <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M4 10a8 8 0 0 1 14-4l2 3M20 3v6h-6M20 14a8 8 0 0 1-14 4l-2-3M4 21v-6h6" />
            </svg>
            {t('Toca o desliza', 'Tap or swipe')}
          </button>
          {preview && <div>
            <button className="reel-skip" type="button" onClick={() => onComplete()}>{t('Saltar ruleta', 'Skip reel')}</button>
            {onPreviewEncounter && <button className="reel-skip reel-watch" type="button" onClick={() => { unlockSound(); onPreviewEncounter() }}>
              <span aria-hidden="true">▶ </span>{t('Ver encuentro', 'Watch encounter')}
            </button>}
          </div>}
        </>}
        {phase === 'spin' && <span className="reel-countdown" style={{ animationDuration: seconds + 's' }}/>}
        {phase === 'hit' && <strong>{self.name} {t('y','and')} {partner.name}</strong>}
        {solo && <button type="button" className="reel-cta" onClick={go}>{t('Empezar búsqueda', 'Start searching')} →</button>}
      </footer>
    </div>
  </section>
}

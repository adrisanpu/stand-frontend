import { useEffect, useRef, useState } from 'react'
import type { Empareja2CatalogPair } from './empareja2Types'
import CardPortrait from './CardPortrait'
import { encounterClip } from './storyCards'
import './match.css'

type VideoProps = {
  clip: string
  label: string
  className: string
  autoPlay: boolean
  onError: () => void
  onEnded?: () => void
  onPlaying?: () => void
}

export function EncounterVideo({ clip, label, className, autoPlay, onError, onEnded, onPlaying }: VideoProps) {
  return <video className={className} key={clip} aria-label={label}
    src={'/games/empareja2/' + clip + '.mp4'} muted playsInline controls
    autoPlay={autoPlay} preload="auto" onError={onError} onEnded={onEnded} onPlaying={onPlaying} />
}

export default function PairEncounter({ pair, english, onFinish }: {
  pair: Empareja2CatalogPair
  english: boolean
  onFinish: () => void
}) {
  const clip = encounterClip(pair)
  const [failed, setFailed] = useState(false)
  const [playing, setPlaying] = useState(false)
  const finish = useRef(onFinish)
  finish.current = onFinish
  const [a, b] = pair.characters
  const label = english ? `${a.name} meets ${b.name}` : `Encuentro de ${a.name} y ${b.name}`
  const fallback = !clip || failed
  useEffect(() => {
    // Autoplay may be blocked on mobile. Do not leave an inert player in front of a prize.
    if (!fallback && playing) return
    const id = window.setTimeout(() => {
      if (fallback) finish.current()
      else setFailed(true)
    }, fallback ? 2200 : 5000)
    return () => window.clearTimeout(id)
  }, [fallback, playing])
  return <section className="pair-match" aria-label={english ? 'Match' : 'Encuentro'}>
    <h2>{english ? 'It’s a match!' : '¡Pareja encontrada!'}</h2>
    {fallback ? <div className="pair-match-still">
      <CardPortrait card={a}/><CardPortrait card={b}/>
    </div> : <EncounterVideo className="encounter-video" clip={clip} label={label}
      autoPlay onPlaying={() => setPlaying(true)} onError={() => setFailed(true)} onEnded={onFinish} />}
    {failed && <small role="status">{english ? 'Video unavailable' : 'No se pudo cargar el vídeo'}</small>}
    <p>{a.name} <b>&amp;</b> {b.name}</p>
    <button type="button" onClick={onFinish}>{fallback
      ? (english ? 'Continue' : 'Continuar')
      : (english ? 'Skip video' : 'Saltar vídeo')}</button>
  </section>
}

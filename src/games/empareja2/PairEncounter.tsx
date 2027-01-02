import { useState } from 'react'
import type { Empareja2CatalogPair } from './empareja2Types'
import CardPortrait from './CardPortrait'

type Props = {
  clip: string
  pair: Empareja2CatalogPair
  still: boolean
  english: boolean
}

type VideoProps = {
  clip: string
  label: string
  className: string
  autoPlay: boolean
  onError: () => void
  onEnded?: () => void
}

export function EncounterVideo({ clip, label, className, autoPlay, onError, onEnded }: VideoProps) {
  return <video className={className} key={clip} aria-label={label}
    src={'/games/empareja2/' + clip + '.mp4'} muted playsInline controls
    autoPlay={autoPlay} preload="auto" onError={onError} onEnded={onEnded} />
}

export default function PairEncounter({ clip, pair, still, english }: Props) {
  const [failed, setFailed] = useState(false)
  const [a, b] = pair.characters
  const label = english ? `${a.name} meets ${b.name}` : `Encuentro de ${a.name} y ${b.name}`
  return <section className="story-encounter" aria-label={label}>
    {failed ? <div className="encounter-still">
      <CardPortrait card={a}/><CardPortrait card={b}/>
      <p role="status">{english ? 'Video unavailable' : 'No se pudo cargar el vídeo'}</p>
    </div> : <EncounterVideo className="encounter-video" clip={clip} label={label}
      autoPlay={!still} onError={() => setFailed(true)} />}
    <h2>{a.name} <em>&amp;</em> {b.name}</h2>
  </section>
}

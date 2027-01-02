import { useEffect, useRef } from 'react'
import type { Empareja2CatalogPair } from './empareja2Types'
import CardPortrait from './CardPortrait'
import PairAura from './PairAura'
import { impact, reelTick, whoosh } from './pairSound'
import './ticketMagic.css'

export type TicketOpening = {
  pair: Empareja2CatalogPair
  onFinish: () => void
}

export default function TicketMagic({ pair, english, onFinish }: TicketOpening & { english: boolean }) {
  const finish = useRef(onFinish)
  finish.current = onFinish
  useEffect(() => {
    // Keep the timeline independent of prize updates from the server.
    const cues = [
      window.setTimeout(impact, 220),
      window.setTimeout(whoosh, 900),
      window.setTimeout(() => reelTick(3), 1450),
      window.setTimeout(() => reelTick(2), 1780),
      window.setTimeout(() => reelTick(1), 2000),
      window.setTimeout(whoosh, 2320),
      window.setTimeout(impact, 2760),
      window.setTimeout(() => finish.current(), 3600),
    ]
    return () => cues.forEach(id => window.clearTimeout(id))
  }, [])

  return <>
    <div className="turn-sky" aria-hidden="true" />
    <PairAura delay={2760} />
    <div className="turn-partner" aria-hidden="true">
      <CardPortrait card={pair.characters[1]} storyRole={english ? 'Your match' : 'Tu pareja'} />
    </div>
    <h2 className="turn-title" aria-live="polite">{english ? 'It’s a match!' : '¡Pareja encontrada!'}</h2>
    <div className="turn-blast" aria-hidden="true" />
    <button className="turn-skip" type="button" onClick={onFinish}>
      {english ? 'Skip animation' : 'Saltar animación'} ›
    </button>
  </>
}

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { Empareja2CatalogPair } from './empareja2Types'
import CardPortrait from './CardPortrait'
import { encounterClip } from './storyCards'
import './match.css'

type EncounterProps = {
  pair: Empareja2CatalogPair
  english: boolean
  onFinish: () => void
  onReplayError?: () => void
  contained?: boolean
}

export default function PairEncounter({ pair, english, onFinish, onReplayError, contained }: EncounterProps) {
  const clip = encounterClip(pair)
  const [intro, setIntro] = useState(() => Boolean(clip && pair.characters[0].imageUrl
    && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches))
  const [failed, setFailed] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [portrait, setPortrait] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const modal = useRef<HTMLDialogElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const light = useRef<HTMLCanvasElement>(null)
  const finish = useRef(onFinish)
  finish.current = onFinish
  const [a, b] = pair.characters
  const label = english ? `${a.name} meets ${b.name}` : `Encuentro de ${a.name} y ${b.name}`
  const fallback = !clip || failed

  // The top layer escapes transformed game overlays without requiring fullscreen permission.
  useLayoutEffect(() => {
    const dialog = modal.current
    if (!dialog) return
    if (dialog.showModal) dialog.showModal()
    else dialog.open = true
    return () => dialog.close?.()
  }, [contained])

  useEffect(() => {
    const id = window.setTimeout(() => {
      if (leaving) finish.current()
      else if (fallback) setLeaving(true)
      else if (onReplayError) onReplayError()
      else setFailed(true)
    }, leaving ? 420 : fallback ? 2750 : playing ? 11000 : 5000)
    return () => window.clearTimeout(id)
  }, [fallback, playing, leaving, onReplayError])

  // Preload behind the assigned card, then start from frame zero. Leave the card
  // in view until the player has a frame to show, even on a slow connection.
  useEffect(() => {
    if (!intro || fallback || leaving) return
    const id = window.setTimeout(() => {
      setIntro(false)
      video.current?.play()?.catch(() => setFailed(true))
    }, 650)
    return () => window.clearTimeout(id)
  }, [intro, fallback, leaving])

  // Extend the current frame to the edges using one small, blurred sample,
  // so both characters stay in focus without a second video decoder.
  useEffect(() => {
    const player = video.current
    const ctx = light.current?.getContext('2d')
    if (!playing || fallback || !player || !ctx) return
    const draw = () => {
      if (player.readyState >= 2) ctx.drawImage(player, 0, 0, 64, 48)
    }
    draw()
    player.addEventListener('timeupdate', draw)
    return () => player.removeEventListener('timeupdate', draw)
  }, [playing, fallback])

  const scene = <>
    <div className="match-scene" data-portrait={portrait && !fallback} data-leaving={leaving} data-playing={playing || fallback}
      data-opening={!fallback && !playing && !!a.imageUrl}>
      {fallback ? <div className="pair-match-still">
        <CardPortrait card={a}/><CardPortrait card={b}/>
      </div> : <>
        <canvas className="match-light" ref={light} width={64} height={48} aria-hidden="true" />
        <video ref={video} className="encounter-video" key={clip} aria-label={label}
          src={'/games/empareja2/' + clip + '.mp4'} muted playsInline autoPlay={!intro} preload="auto"
          onLoadedMetadata={({ currentTarget }) => setPortrait(currentTarget.videoHeight > currentTarget.videoWidth)}
          disablePictureInPicture onPlaying={() => setPlaying(true)}
          onError={onReplayError ?? (() => setFailed(true))} onEnded={() => setLeaving(true)} />
      </>}
      <div className="match-dust" aria-hidden="true">
        {Array.from({ length: 42 }, (_, i) => <i key={i} style={{
          left: (i * 43 % 101) + '%', top: (i * 61 % 103) + '%',
          '--drift': (i % 2 ? 1 : -1) * (4 + i % 9) + 'cqw',
          animationDelay: -(i % 13) * .31 + 's',
        } as CSSProperties} />)}
      </div>
      <h2>{english ? 'It’s a match!' : '¡Pareja encontrada!'}</h2>
      <div className="match-credit">
        <span>{a.name}</span><b>&amp;</b><span>{b.name}</span>
      </div>
      {!fallback && a.imageUrl && <div className="match-opening" aria-hidden="true" data-card={a.name}>
        <CardPortrait card={a} storyRole={english ? 'You are' : 'Tú eres'} />
      </div>}
      <div className="match-flare" aria-hidden="true" />
    </div>
    {failed && <small role="status">{english ? 'Video unavailable' : 'No se pudo cargar el vídeo'}</small>}
    <button className="match-skip" type="button" onClick={onFinish}>{fallback
      ? (english ? 'Continue' : 'Continuar')
      : (english ? 'Skip video' : 'Saltar vídeo')}
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="currentColor">
        <path d="M2 2 11 8 2 14zM12 2h2v12h-2z"/>
      </svg>
    </button>
  </>
  const title = english ? 'Match' : 'Encuentro'
  return contained
    ? <section className="pair-match" aria-label={title}>{scene}</section>
    : <dialog className="pair-match" aria-label={title} ref={modal}
        onCancel={event => { event.preventDefault(); onFinish() }}>{scene}</dialog>
}

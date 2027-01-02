import { useOperatorLanguage } from '../shell/operatorLanguage'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { normalizeGameType } from '../gameTypeMap'
import { hasOverlayGameModule } from '../gameRuntime/registry'
import PlayableGamePreview, { previewConfigurationError } from './PlayableGamePreview'
import ParticipantPhonePreview, { type ParticipantPhoneFrame } from '../participant/ParticipantPhonePreview'
import IconButton from '../ui/IconButton'
import TimerDisplay from '../../games/t1mer/TimerDisplay'
import { DEFAULT_CROSS_CONFIG } from '../../games/cross/crossTypes'
import { api } from '../../api/api'
import { participantPair } from '../../games/empareja2/storyCards'
import type { Empareja2CatalogPair } from '../../games/empareja2/empareja2Types'

export type GamePlayPreviewProps = {
  gameType: string
  /** Omit for the inert Home illustration; pass the editor draft to enable an isolated local game. */
  settings?: Record<string, unknown>
  gameId?: string
  /** Participant look (theme, logo, banner, prizes) so the trial renders inside the real phone shell. */
  frame?: ParticipantPhoneFrame
  showReset?: boolean
  controlsTarget?: HTMLElement | null
}

export default function GamePlayPreview({ gameType, settings, gameId, frame, showReset = true, controlsTarget }: GamePlayPreviewProps) {
  const { language, t } = useOperatorLanguage()
  const type = normalizeGameType(gameType)
  const [trialId, setTrialId] = useState('')
  const [reset, setReset] = useState(0)
  const [hidden, setHidden] = useState(document.hidden)
  if (gameType.toUpperCase() === 'CROSS' && settings === undefined) settings = DEFAULT_CROSS_CONFIG
  const signature = JSON.stringify(settings)
  const mechanics = useRef({ signature, settings })
  if (mechanics.current.signature !== signature) mechanics.current = { signature, settings }
  const previous = useRef(signature)
  const [changed, setChanged] = useState(false)
  const hasSettings = settings !== undefined
  const catalogRevision = typeof settings?.catalogPairCount === 'number' ? settings.catalogPairCount : null
  const [catalog, setCatalog] = useState<{
    gameId: string
    revision: number | null
    pairs: Array<{ id: string; characters: Empareja2CatalogPair['characters'] }>
    privatePairs: Array<{ id: string; characters: Empareja2CatalogPair['characters'] }>
  } | null>(null)
  const [catalogFailed, setCatalogFailed] = useState(false)
  useEffect(() => {
    if (previous.current !== signature) {
      setChanged(true)
      previous.current = signature
    }
  }, [signature])
  useEffect(() => {
    const visibility = () => setHidden(document.hidden)
    const leave = () => setHidden(true)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', leave)
    window.addEventListener('pageshow', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('pageshow', visibility)
    }
  }, [])
  useEffect(() => {
    if (type !== 'EMPAREJA2' || !gameId || !hasSettings) return
    let cancelled = false
    setCatalog(null)
    setCatalogFailed(false)
    api.get<{
      ok: boolean
      pairs: Array<{ id: string; characters: Empareja2CatalogPair['characters'] }>
      privatePairs?: Array<{ id: string; characters: Empareja2CatalogPair['characters'] }>
    }>(`/v2/events/${encodeURIComponent(gameId)}/catalog?includePrivate=true`)
      .then(result => {
        if (!result.ok || !Array.isArray(result.pairs)) throw new Error('Invalid pairs catalog')
        if (!cancelled) setCatalog({
          gameId, revision: catalogRevision, pairs: result.pairs, privatePairs: result.privatePairs ?? [],
        })
      })
      .catch(() => { if (!cancelled) setCatalogFailed(true) })
    return () => { cancelled = true }
  }, [type, gameId, catalogRevision, hasSettings])

  if (settings === undefined && type !== 'BASKET' && type !== 'DRIVE') return <StaticGamePlayPreview gameType={gameType} />
  const catalogReady = catalog !== null && catalog.gameId === gameId && catalog.revision === catalogRevision
  if (type === 'EMPAREJA2' && gameId && settings !== undefined && !catalogReady) {
    return catalogFailed
      ? <p role="alert">{t('No se pudo cargar el catálogo de parejas.', 'Could not load the pairs catalog.')}</p>
      : <p role="status">{t('Cargando parejas del catálogo…', 'Loading catalog pairs…')}</p>
  }
  const selectedIds = Array.isArray(settings?.selectedPairIds)
    ? settings.selectedPairIds.filter((id): id is string => typeof id === 'string') : null
  const availablePairs = catalog ? [...catalog.pairs, ...catalog.privatePairs] : []
  const chosenPairs = selectedIds
    ? selectedIds.map(id => availablePairs.find(pair => pair.id === id)).filter((pair): pair is NonNullable<typeof pair> => !!pair)
    : catalog?.pairs ?? []
  const selectedPairs = chosenPairs.slice(0, Number(settings?.numPairs) || chosenPairs.length)
  const trialIndex = Math.max(0, selectedPairs.findIndex(pair => pair.id === trialId))
  const previewPairs = [...selectedPairs.slice(trialIndex), ...selectedPairs.slice(0, trialIndex)].flatMap(pair =>
    pair.characters.length === 2 ? [participantPair({ characters: pair.characters })] : [])
  if (type === 'EMPAREJA2' && gameId && catalogReady && (!previewPairs.length || (selectedIds && previewPairs.length !== selectedIds.length))) {
    return <p role="alert">{t('No se pudieron cargar las parejas seleccionadas del catálogo.', 'Could not load the selected catalog pairs.')}</p>
  }
  const previewSettings = type === 'EMPAREJA2' && gameId && catalogReady
    ? { ...(mechanics.current.settings ?? {}), catalogPairs: previewPairs, eventTrial: true, trialPrize: frame?.prizeCatalog?.validation?.name }
    : mechanics.current.settings
  const error = previewConfigurationError(type, settings ?? {}, t)
  const controls = <>
    {changed && <p role="status">{t('La configuración ha cambiado. La prueba se ha reiniciado con el borrador.', 'Settings changed. The preview restarted with the draft.')}</p>}
    {type === 'EMPAREJA2' && catalogReady && <select className="min-w-0 max-w-full rounded-lg bg-club px-2 py-1 text-sm text-textMain"
      aria-label={t('Pareja de prueba', 'Preview pair')} value={selectedPairs[trialIndex]?.id}
      onChange={event => setTrialId(event.target.value)}>
      {selectedPairs.map(pair => <option key={pair.id} value={pair.id}>{pair.characters.map(c => c.name).join(' · ')}</option>)}
    </select>}
    {showReset && <div className="flex justify-end">
      <IconButton icon="reset" label={t('Reiniciar prueba', 'Reset preview')} onClick={() => {
        setReset(value => value + 1)
        setChanged(false)
      }} />
    </div>}
  </>
  return <section className="flex min-h-full flex-col gap-3" aria-label={t('Prueba jugable aislada', 'Isolated playable preview')}>
    {controlsTarget === undefined ? controls : controlsTarget && createPortal(controls, controlsTarget)}
    {error ? <p role="alert">{error}</p> : hidden ? <p role="status">{t('Prueba detenida al salir de esta pestaña. Se reiniciará al volver.', 'Preview stopped when leaving this tab. It will restart on return.')}</p>
      : <ParticipantPhonePreview
        gameType={type}
        screen="play"
        mode={hasOverlayGameModule(type) ? 'stage' : 'overlay'}
        language={language}
        {...frame}
        label={t('Vista en el móvil del participante', 'Participant phone view')}>
        <PlayableGamePreview key={`${type}:${gameId ?? ''}:${signature}:${trialIndex}:${reset}`} gameType={type} settings={previewSettings ?? {}}
          gameId={gameId} />
      </ParticipantPhonePreview>}
  </section>
}

function StaticGamePlayPreview({ gameType }: { gameType: string }) {
  const { t } = useOperatorLanguage()
  const actionClass = 'w-full rounded-xl border border-primary/40 bg-primary/20 py-3 font-bold text-primary disabled:opacity-100'
  switch (gameType.toUpperCase()) {
    case 'BASKET':
      return <div
        className="relative flex min-h-[380px] flex-col items-center justify-between overflow-hidden rounded-2xl bg-[#121018] bg-cover bg-center p-6 text-center text-white"
        style={{ backgroundImage: 'linear-gradient(180deg, rgba(10,12,18,0.42), rgba(18,12,8,0.72)), url("/games/basket/basket-backdrop.webp")' }}
      >
        <h2 className="text-xl font-bold">BASKET</h2>
        <p className="text-sm text-white/85">{t('Desliza desde el balón y consigue canastas en 30 segundos.', 'Swipe from the ball and score baskets in 30 seconds.')}</p>
        <button type="button" disabled className={actionClass}>{t('EMPEZAR', 'START')}</button>
      </div>
    case 'DRIVE':
      return <div
        className="relative flex min-h-[380px] flex-col items-center justify-between overflow-hidden rounded-2xl bg-[#120a24] bg-cover bg-center p-6 text-center text-white"
        style={{ backgroundImage: 'linear-gradient(180deg, rgba(18,10,36,0.38), rgba(18,10,36,0.78)), url("/games/drive/drive-backdrop.webp")' }}
      >
        <h2 className="text-xl font-bold tracking-wider">DRIVE</h2>
        <p className="text-sm text-white/85">{t('Recorre la costa de Barcelona esquivando tráfico y obras con el volante.', 'Cruise the Barcelona coast dodging traffic and roadworks with the steering wheel.')}</p>
        <button type="button" disabled className={actionClass}>{t('EMPEZAR', 'START')}</button>
      </div>
    case 'LETRAS':
      return <div
        className="relative flex min-h-[380px] flex-col items-center justify-between overflow-hidden rounded-2xl bg-[#1E140E] bg-cover bg-center p-6 text-center text-white"
        style={{ backgroundImage: 'linear-gradient(180deg, rgba(30,20,14,0.34), rgba(20,13,9,0.78)), url("/games/letras/letras-backdrop.webp")' }}
      >
        <h2 className="text-xl font-bold tracking-wider">LETRAS</h2>
        <div className="space-y-2">
          <p className="text-sm text-white/90">{t('Tu cromo', 'Your sticker')}: <strong className="text-3xl text-amber-300">S</strong> · <span className="font-mono">1000</span></p>
          <p className="text-2xl font-bold tracking-[0.25em] text-amber-100">S T _ _ _</p>
        </div>
        <p className="text-sm text-white/85">{t('Reúne los códigos de tu grupo para completar el álbum.', 'Collect your group’s codes to complete the sticker album.')}</p>
        <button type="button" disabled className={actionClass}>{t('Pegar cromo', 'Stick sticker')}</button>
      </div>
    case 'T1MER':
      return <div
        className="relative flex min-h-[380px] flex-col items-center justify-between overflow-hidden rounded-2xl bg-[#070a0e] bg-cover bg-center p-6 text-center text-white"
        style={{ backgroundImage: 'linear-gradient(180deg, rgba(7,10,14,0.35), rgba(7,10,14,0.72)), url("/games/t1mer/t1mer-backdrop.webp")' }}
      >
        <span className="rounded-full border border-white/15 bg-black/50 px-3 py-1 text-xs font-semibold tracking-wider text-white/85">
          {t('Objetivo: 10.000 s', 'Target: 10.000 s')}
        </span>
        <div className="my-4 w-full max-w-[260px] rounded-xl border-2 border-zinc-500/70 bg-zinc-950/90 px-4 py-5 shadow-2xl">
          <TimerDisplay value="00:00.0" />
        </div>
        <div className="w-full space-y-3">
          <p className="text-xs text-white/75">{t('Detén el cronómetro lo más cerca posible de 10 segundos.', 'Stop the timer as close to 10 seconds as possible.')}</p>
          <button type="button" disabled className="w-full rounded-full bg-red-600/90 py-3 font-bold text-white disabled:opacity-100">{t('EMPEZAR', 'START')}</button>
        </div>
      </div>
    case 'STACK':
      return <div
        className="relative flex min-h-[380px] flex-col items-center justify-between overflow-hidden rounded-2xl bg-[#1a202c] bg-cover bg-center p-6 text-center text-white"
        style={{ backgroundImage: 'linear-gradient(180deg, rgba(15,20,30,0.34), rgba(15,20,30,0.74)), url("/games/stack/stack-blocks-backdrop.webp")' }}
      >
        <div className="space-y-1">
          <h2 className="text-xl font-bold tracking-wider">STACK</h2>
          <p className="inline-block rounded-full border border-white/15 bg-black/40 px-3 py-0.5 text-xs font-semibold text-white/90">
            {t('Bloques: 12', 'Blocks: 12')}
          </p>
        </div>
        <div className="flex h-44 w-full flex-col items-center justify-end gap-1.5"
          role="img" aria-label={t('Ejemplo de bloques apilados', 'Sample stacked blocks')}>
          {[42, 50, 58, 66, 74].map(width => <div key={width} className="h-6 rounded-md bg-primary/90 shadow-md"
            style={{ width: `${width}%` }} />)}
        </div>
        <div className="w-full space-y-2">
          <p className="text-xs text-white/85">{t('Toca para apilar con precisión.', 'Tap to stack with precision.')}</p>
          <button type="button" disabled className={actionClass}>{t('COLOCAR', 'PLACE')}</button>
        </div>
      </div>
    case 'RULETA':
      return <div
        className="relative flex min-h-[380px] flex-col items-center justify-between overflow-hidden rounded-2xl bg-[#0b2218] bg-cover bg-center p-6 text-center text-white"
        style={{ backgroundImage: 'linear-gradient(180deg, rgba(8,18,13,0.35), rgba(8,12,10,0.75)), url("/games/ruleta/ruleta-backdrop.webp")' }}
      >
        <h2 className="text-xl font-bold tracking-wider">RULETA</h2>
        <div
          className="relative mx-auto h-52 w-52 rounded-full border-8 border-[#5a1e16] shadow-2xl"
          role="img"
          aria-label={t('Ejemplo de ruleta', 'Sample wheel')}
          style={{ background: 'conic-gradient(#B91C1C 0deg 140deg, #111827 140deg 280deg, #15803D 280deg 360deg)' }}
        >
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="h-10 w-10 rounded-full border-2 border-[#e5bc68] bg-[#dfe5ee] shadow-md" />
          </span>
        </div>
        <button type="button" disabled className="w-full rounded-full bg-amber-400/90 py-3 font-bold text-slate-950 disabled:opacity-100">{t('GIRAR RULETA', 'SPIN THE WHEEL')}</button>
      </div>
    case 'EMPAREJA2':
      return <div className="space-y-5 text-center">
        <div className="rounded-2xl border border-primary/20 bg-primary/10 p-8">
          <p className="text-sm text-textSub">{t('Te toca', 'Your character')}</p>
          <p className="py-5 text-4xl font-bold text-primary">{t('Sol', 'Sun')}</p>
        </div>
        <p className="font-semibold text-accent">{t('Tu misión: encuentra a Luna', 'Your mission: find Moon')}</p>
        <button type="button" disabled className={actionClass}>{t('Validar pareja', 'Validate pair')}</button>
      </div>
    case 'IMPOSTOR':
      return <div
        className="relative flex min-h-[380px] flex-col items-center justify-between overflow-hidden rounded-2xl bg-[#12151a] bg-cover bg-center p-6 text-center text-[#f4efe6]"
        style={{ backgroundImage: 'linear-gradient(180deg, rgba(16,19,24,0.42), rgba(12,14,18,0.78)), url("/games/impostor/impostor-backdrop.webp")' }}
      >
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#d9d0c1]">IMPOSTOR</p>
          <p className="text-xs text-[#cfc5b3]">{t('Tu código', 'Your code')}: <strong className="font-mono tracking-widest text-[#f4efe6]">1234</strong></p>
        </div>
        <div className="my-4 w-full max-w-[230px] rounded-xl border border-[#cfc4b0]/40 bg-[#22252b]/90 px-5 py-6 shadow-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#d9d0c1]">{t('Expediente cerrado', 'Closed dossier')}</p>
          <p className="mt-2 text-xs text-[#cfc5b3]">{t('Toca para consultar tu palabra o rol en privado.', 'Tap to check your word or role in private.')}</p>
        </div>
        <button type="button" disabled className="w-full rounded-full bg-[#f4eee2] py-3 font-bold text-[#16191e] disabled:opacity-100">
          {t('Abrir expediente', 'Open dossier')}
        </button>
      </div>
    default:
      return <div className="space-y-4 text-center">
        <h2 className="text-xl font-bold">{t('¡Ya estás dentro!', 'You are in!')}</h2>
        <p className="text-sm text-textSub">{t('Sigue las instrucciones del evento para jugar.', 'Follow the event instructions to play.')}</p>
      </div>
  }
}

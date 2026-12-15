import { useOperatorLanguage } from '../shell/operatorLanguage'
import { useEffect, useRef, useState } from 'react'
import { normalizeGameType } from '../gameTypeMap'
import { hasOverlayGameModule } from '../gameRuntime/registry'
import PlayableGamePreview, { previewConfigurationError, type PreviewContent } from './PlayableGamePreview'
import ParticipantPhonePreview, { type ParticipantPhoneFrame } from '../participant/ParticipantPhonePreview'
import IconButton from '../ui/IconButton'
import TimerDisplay from '../../games/t1mer/TimerDisplay'

export type GamePlayPreviewProps = {
  gameType: string
  /** Omit for the inert Home illustration; pass the editor draft to enable an isolated local game. */
  settings?: Record<string, unknown>
  /** Only SEMAFORO uses this ID, to read its saved questionnaire when content is not supplied. */
  gameId?: string
  content?: PreviewContent
  /** Participant look (theme, logo, banner, prizes) so the trial renders inside the real phone shell. */
  frame?: ParticipantPhoneFrame
  showReset?: boolean
}

export default function GamePlayPreview({ gameType, settings, gameId, content, frame, showReset = true }: GamePlayPreviewProps) {
  const { language, t } = useOperatorLanguage()
  const [reset, setReset] = useState(0)
  const [hidden, setHidden] = useState(document.hidden)
  const signature = JSON.stringify(settings)
  const mechanics = useRef({ signature, settings })
  if (mechanics.current.signature !== signature) mechanics.current = { signature, settings }
  const previous = useRef(signature)
  const [changed, setChanged] = useState(false)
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
  const type = normalizeGameType(gameType)
  if (settings === undefined && !['BASKET', 'DRIVE', 'SUDORIN'].includes(type)) return <StaticGamePlayPreview gameType={gameType} />
  const error = previewConfigurationError(type, settings ?? {}, t)
  return <section className="flex min-h-full flex-col gap-3" aria-label={t('Prueba jugable aislada', 'Isolated playable preview')}>
    {changed && <p role="status">{t('La configuración ha cambiado. La prueba se ha reiniciado con el borrador.', 'Settings changed. The preview restarted with the draft.')}</p>}
    {showReset && <div className="flex justify-end">
      <IconButton icon="reset" label={t('Reiniciar prueba', 'Reset preview')} onClick={() => {
        setReset(value => value + 1)
        setChanged(false)
      }} />
    </div>}
    {error ? <p role="alert">{error}</p> : hidden ? <p role="status">{t('Prueba detenida al salir de esta pestaña. Se reiniciará al volver.', 'Preview stopped when leaving this tab. It will restart on return.')}</p>
      : <ParticipantPhonePreview
        gameType={type}
        screen="play"
        mode={hasOverlayGameModule(type) ? 'stage' : 'overlay'}
        language={language}
        {...frame}
        label={t('Vista en el móvil del participante', 'Participant phone view')}>
        <PlayableGamePreview key={`${type}:${gameId ?? ''}:${signature}:${reset}`} gameType={type} settings={mechanics.current.settings ?? {}}
          gameId={gameId} content={content} />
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
    case 'SUDORIN':
      return <div className="relative flex min-h-[380px] flex-col items-center justify-between overflow-hidden rounded-2xl border border-amber-400/40 bg-[#16111f] p-6 text-center text-white">
        <h2 className="text-xl font-bold tracking-wider">SUDORÍN</h2>
        <p className="text-sm text-amber-100/85">{t('Cruza las calles de Barcelona esquivando tráfico y suma metros en el ranking.', 'Cross Barcelona streets dodging traffic and climb the distance leaderboard.')}</p>
        <button type="button" disabled className={actionClass}>{t('EMPEZAR', 'START')}</button>
      </div>
    case 'L3TRAS':
      return <div className="space-y-5 text-center">
        <h2 className="text-xl font-bold">L3TRAS</h2>
        <p>{t('Tu letra', 'Your letter')}: <strong className="text-3xl text-primary">S</strong></p>
        <p className="text-3xl tracking-widest text-accent">S T — — —</p>
        <p className="font-digital text-3xl">01:45</p>
        <p className="text-sm text-textSub">{t('Reúne los códigos de tu grupo en este móvil.', 'Collect your group’s codes on this phone.')}</p>
        <button disabled className={actionClass}>{t('Añadir letra', 'Add letter')}</button>
      </div>
    case 'SEMAFORO':
    case 'CUPIDO':
      return <div className="space-y-5 text-center">
        <h2 className="text-xl font-bold">{gameType.toUpperCase()}</h2>
        {gameType.toUpperCase() === 'CUPIDO' && <p>{t('En desarrollo', 'Under development')}</p>}
        <p>{t('Tu código', 'Your code')}: <strong className="font-mono text-3xl text-primary">1234</strong></p>
        <div className="rounded-xl border border-primary/30 p-4">{t('Código de tu pareja', 'Your partner’s code')}: 5678</div>
        <button disabled className={actionClass}>{t('Validar pareja', 'Validate pair')}</button>
        {gameType.toUpperCase() === 'SEMAFORO' && <p className="text-sm text-textSub">{t('Quiz cruzado por turnos en un móvil: 5 segundos por pregunta, máximo 3 fallos.', 'Take turns on one phone: 5 seconds per question, up to 3 mistakes.')}</p>}
      </div>
    case 'INFOCARDS':
      return <div className="space-y-5">
        <article className="space-y-3 rounded-xl border border-primary/30 p-6">
          <h2 className="text-xl font-bold">{t('Bienvenido al evento', 'Welcome to the event')}</h2>
          <p className="text-textSub">{t('Desliza las tarjetas para descubrir las actividades.', 'Swipe the cards to discover the activities.')}</p>
        </article>
        <p className="text-center text-sm">1 / 3</p>
        <button disabled className={actionClass}>{t('Siguiente', 'Next')}</button>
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
      return <div className="space-y-6 text-center">
        <p className="text-sm text-textSub">{t('Tu código', 'Your code')}</p>
        <p className="text-4xl font-bold tracking-widest text-primary">1234</p>
        <div className="rounded-xl border border-accent/30 bg-accent/10 p-6">
          <p className="text-sm text-textSub">{t('Tu palabra', 'Your word')}</p>
          <p className="mt-3 text-2xl font-bold text-accent">{t('Playa', 'Beach')}</p>
        </div>
        <p className="text-sm text-textSub">{t('No enseñes tu pantalla a los demás jugadores.', 'Do not show your screen to other players.')}</p>
      </div>
    default:
      return <div className="space-y-4 text-center">
        <h2 className="text-xl font-bold">{t('¡Ya estás dentro!', 'You are in!')}</h2>
        <p className="text-sm text-textSub">{t('Sigue las instrucciones del evento para jugar.', 'Follow the event instructions to play.')}</p>
      </div>
  }
}

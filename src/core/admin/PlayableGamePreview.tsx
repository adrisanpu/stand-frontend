import { useEffect, useMemo, useRef, useState } from 'react'
import { isStackConfig, type StackConfig, type StackSnapshot } from '../../games/stack/stackLogic'
import { createStackScene, type StackSceneController } from '../../games/stack/stackScene'
import { isRuletaConfig, type RuletaResult, type RuletaSettings } from '../../games/ruleta/ruletaLogic'
import { RuletaStage } from '../../games/ruleta/RuletaStage'
import { createLocalRuletaPreviewAdapter } from '../../games/ruleta/ruletaAdapter'
import { GAME_MODULE_CONTRACT_VERSION, type PrizeOutcome } from '../gameRuntime/contract'
import T1merBombStage from '../../games/t1mer/T1merBombStage'
import { timerDifference } from '../../games/t1mer/timerLogic'
import type { T1merAttemptResult } from '../../games/t1mer/t1merEngine'
import { L3trasPlayView } from '../../games/l3tras/ParticipantPlay'
import { PairPlayView } from '../../games/semaforo/ParticipantPlay'
import { InfocardsPlayView } from '../../games/infocards/ParticipantPlay'
import { ImpostorRound } from '../../games/impostor/ParticipantPlay'
import BasketStage from '../../games/basket/BasketStage'
import { useLocalBasketPreviewController } from '../../games/basket/useBasketController'
import DriveStage from '../../games/drive/DriveStage'
import { useLocalDrivePreviewController } from '../../games/drive/useDriveController'
import type { ImpostorParticipantState } from '../../api/publicApi'
import { mobileActionClass } from '../participant/useMobilePlay'
import { localPairAnswer, localPairQuestions, useLocalMobilePreview, type PreviewSettings } from './localMobilePreview'
import { getGameForm } from '../../api/gameForms'
import { isFormQuestions, type FormQuestion, type QuizMoment } from '../formConfig'
import { useOperatorLanguage } from '../shell/operatorLanguage'

export type PreviewContent = { questions: FormQuestion[]; quizMoment?: QuizMoment }

const buttonClass = mobileActionClass

export function previewConfigurationError(gameType: string, settings: PreviewSettings, t: (spanish: string, english?: string) => string = spanish => spanish): string | null {
  const integer = (value: unknown, min: number, max: number) =>
    typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
  switch (gameType) {
    case 'T1MER': case 'SEMAFORO': case 'BASKET': case 'DRIVE': return null
    case 'STACK': return isStackConfig(settings) ? null : t('Revisa la configuración de STACK antes de probar.', 'Check the STACK settings before playing.')
    case 'RULETA': return isRuletaConfig(settings) ? null : t('Revisa los paneles y pesos de RULETA antes de probar.', 'Check the RULETA panels and weights before playing.')
    case 'L3TRAS':
      return typeof settings.objectiveWord === 'string' && /^[A-Z]{1,40}$/.test(settings.objectiveWord)
        && (settings.validationTimeLimitSeconds === undefined || integer(settings.validationTimeLimitSeconds, 15, 3600))
        ? null : t('Revisa la palabra (A-Z) y el tiempo de L3TRAS antes de probar.', 'Check the L3TRAS word (A-Z) and time limit before playing.')
    case 'EMPAREJA2':
      return integer(settings.numPairs, 1, 10000)
        && (settings.catalogPairCount == null || (typeof settings.catalogPairCount === 'number' && Number(settings.numPairs) <= settings.catalogPairCount))
        ? null : t('Revisa el número de parejas antes de probar.', 'Check the number of pairs before playing.')
    case 'IMPOSTOR':
      return integer(settings.maxPlayers, 3, 25) && Array.isArray(settings.words) && settings.words.length > 0
        && settings.words.every(word => typeof word === 'string' && word.trim().length > 0)
        ? null : t('Revisa los jugadores y las palabras de IMPOSTOR antes de probar.', 'Check the IMPOSTOR players and words before playing.')
    case 'INFOCARDS':
      return Array.isArray(settings.cards) && settings.cards.length > 0 && settings.cards.every(card =>
        card && typeof card === 'object' && typeof card.id === 'string' && typeof card.title === 'string'
        && card.title.trim() && typeof card.body === 'string')
        ? null : t('Carga o crea tarjetas válidas en el editor antes de probar INFOCARDS.', 'Load or create valid cards in the editor before playing INFOCARDS.')
    case 'CUPIDO': return t('CUPIDO sigue en desarrollo.', 'CUPIDO is still under development.')
    default: return t('Este juego no tiene una prueba disponible.', 'No preview is available for this game.')
  }
}

function TimerPreview() {
  const { t } = useOperatorLanguage()
  const [phase, setPhase] = useState<'ready' | 'playing' | 'finished'>('ready')
  const [result, setResult] = useState<Omit<T1merAttemptResult, 'rank'> | null>(null)
  const [simulatedOutcome, setSimulatedOutcome] = useState<PrizeOutcome>('not_applicable')

  return (
    <div className="relative flex h-full w-full flex-col">
      <div className="relative flex-1 min-h-0 w-full">
        <T1merBombStage
          contractVersion={GAME_MODULE_CONTRACT_VERSION}
          phase={phase}
          paused={false}
          reducedMotion={false}
          theme={{
            primary: '#EF4444',
            accent: '#3B82F6',
            background: '#0B0A12',
            surface: 'rgba(255,255,255,0.04)',
            textMain: '#EAEAF2',
            textSub: '#9AA0A6',
            mode: 'dark',
          }}
          player={{ displayName: 'Alex', validationCode: 1234 }}
          config={{ startLabel: t('Empezar', 'Start'), stopLabel: t('Detener', 'Stop') }}
          result={result}
          prizeOutcome={simulatedOutcome}
          onStart={() => setPhase('playing')}
          onComplete={(attempt) => {
            setResult(attempt)
            setPhase('finished')
          }}
        />
      </div>
      {phase === 'finished' && result && (
        <div className="relative z-10 space-y-2 border-t border-white/10 bg-[#080b10]/90 px-4 py-3 text-center text-white backdrop-blur-md">
          <p role="status" className="text-xs text-white/85">
            {t('Resultado simulado:', 'Simulated result:')} {result.time.toFixed(3)} s · {t('Diferencia:', 'Difference:')} {timerDifference(result.time).toFixed(3)} s
          </p>
          <div className="flex flex-wrap justify-center gap-1.5 text-xs" aria-label={t('Simular desenlace de premio', 'Simulate prize outcome')}>
            {(['pending', 'won', 'lost', 'not_applicable'] as const).map((outcome) => (
              <button
                key={outcome}
                type="button"
                onClick={() => setSimulatedOutcome(outcome)}
                className={`rounded-full border px-2.5 py-1 ${simulatedOutcome === outcome ? 'border-white bg-white text-black font-semibold' : 'border-white/20 text-white/75'}`}
              >
                {outcome === 'won'
                  ? t('Premio', 'Won')
                  : outcome === 'lost'
                  ? t('Sin premio', 'Lost')
                  : outcome === 'pending'
                  ? t('Pendiente', 'Pending')
                  : t('Neutral', 'Neutral')}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function StackPreview({ config }: { config: StackConfig }) {
  const { t } = useOperatorLanguage()
  const canvas = useRef<HTMLCanvasElement>(null)
  const controller = useRef<StackSceneController | null>(null)
  const [snapshot, setSnapshot] = useState<StackSnapshot>({ state: 'IDLE', score: 0, perfect: false, placements: [] })
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (!canvas.current) return
    let active = true
    let scene: StackSceneController | undefined
    try {
      scene = createStackScene(canvas.current, {
        config,
        onUpdate: value => { if (active) setSnapshot(value) },
        onPauseChange: value => { if (active) setPaused(value) },
        onContextLost: () => { if (active) setError('Se ha perdido WebGL. Reinicia la prueba para recuperarlo.') },
        onContextRestored: () => { if (active) setError('') },
        onError: () => { if (active) setError('No se pudo mostrar STACK. Este juego necesita WebGL 2.') },
      })
      controller.current = scene
      setReady(true)
    } catch {
      setError('No se pudo mostrar STACK. Este juego necesita WebGL 2.')
    }
    return () => {
      active = false
      controller.current = null
      scene?.dispose()
    }
  }, [config])
  return <div className="space-y-3">
    <p>{t('Bloques:', 'Blocks:')} {snapshot.score}</p>
    <canvas ref={canvas} className="h-72 w-full" aria-label="STACK 3D de prueba" />
    {error && <p role="alert">{t(error, 'STACK could not be displayed. This game requires WebGL 2. Reset the preview to retry.')}</p>}
    {paused && !error && <p role="status">{t('Prueba pausada. Vuelve a esta ventana para jugar.', 'Preview paused. Return to this window to play.')}</p>}
    {snapshot.state === 'GAME_OVER' ? <p role="status">{t('Resultado simulado:', 'Simulated result:')} {snapshot.score} {t('bloques', 'blocks')}</p>
      : <button className={buttonClass} disabled={!ready || !!error || paused || snapshot.state === 'PLACING'} onClick={() => {
        if (snapshot.state === 'IDLE') controller.current?.start()
        else controller.current?.place()
      }}>{snapshot.state === 'IDLE' ? t('Empezar', 'Start') : t('Colocar', 'Place')}</button>}
  </div>
}

function RoulettePreview({ config }: { config: RuletaSettings }) {
  const { language, t } = useOperatorLanguage()
  const configKey = useMemo(() => JSON.stringify(config), [config])
  const adapter = useMemo(
    () => createLocalRuletaPreviewAdapter(JSON.parse(configKey) as RuletaSettings),
    [configKey],
  )
  const [phase, setPhase] = useState<'ready' | 'playing' | 'finished'>('ready')
  const [result, setResult] = useState<RuletaResult | null>(null)
  const [simulatedOutcome, setSimulatedOutcome] = useState<PrizeOutcome>('not_applicable')
  const [pendingOutcome, setPendingOutcome] = useState<PrizeOutcome>('not_applicable')
  const [submissionError, setSubmissionError] = useState<string | null>(null)
  const [remaining, setRemaining] = useState<Record<string, number>>(() => adapter.getRemaining())

  useEffect(() => {
    setPhase('ready')
    setResult(null)
    setSimulatedOutcome('not_applicable')
    setPendingOutcome('not_applicable')
    setSubmissionError(null)
    setRemaining(adapter.getRemaining())
  }, [adapter])

  const triggerPreviewSpin = () => {
    const outcome = adapter.spin(language === 'en' ? 'en' : 'es')
    setRemaining(outcome.remainingByPrizeId)
    if (!outcome.ok) {
      setSubmissionError(outcome.message)
      setPhase('ready')
      return
    }
    setSubmissionError(null)
    setResult(outcome.result)
    setPendingOutcome(outcome.prizeOutcome)
    setPhase('playing')
  }

  const hasLinkedPrizes = Object.keys(remaining).length > 0

  return (
    <div className="relative flex h-full w-full flex-col">
      <div className="relative flex-1 min-h-0 w-full">
        <RuletaStage
          contractVersion={GAME_MODULE_CONTRACT_VERSION}
          phase={phase}
          paused={false}
          reducedMotion={false}
          theme={{
            primary: '#FACC15',
            accent: '#FBBF24',
            background: '#0B2218',
            surface: 'rgba(255,255,255,0.04)',
            textMain: '#EAEAF2',
            textSub: '#9AA0A6',
            mode: 'dark',
            gameName: 'RULETA',
          }}
          player={{ displayName: 'Alex', validationCode: 1234 }}
          config={{ ruleta: config }}
          result={result}
          prizeOutcome={simulatedOutcome}
          submissionError={submissionError}
          onStart={triggerPreviewSpin}
          onRetrySubmit={submissionError ? triggerPreviewSpin : undefined}
          onComplete={(completed) => {
            setResult(completed)
            setSimulatedOutcome(pendingOutcome)
            setPhase('finished')
          }}
        />
      </div>
      <div className="relative z-10 space-y-2 border-t border-white/10 bg-[#080b10]/90 px-4 py-3 text-center text-white backdrop-blur-md">
        <p className="text-xs text-white/75">
          {config.panels.map((panel) => `${panel.label} (${panel.count})`).join(' · ')}
        </p>
        {hasLinkedPrizes && (
          <p className="text-xs text-amber-200/90">
            {t('Stock simulado restante:', 'Simulated remaining stock:')}{' '}
            {Object.entries(remaining).map(([pid, qty]) => `${pid}: ${qty}`).join(' · ')}
          </p>
        )}
        {phase === 'finished' && result && (
          <>
            <p role="status" className="text-xs text-white/90">
              {t('Resultado simulado:', 'Simulated result:')} {result.panel.label}.{' '}
              {t('No se reserva ni entrega ningún premio.', 'No prize is reserved or delivered.')}
            </p>
            <div className="flex flex-wrap justify-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setResult(null)
                  setSubmissionError(null)
                  setPhase('ready')
                }}
                className="rounded-full border border-amber-300/60 bg-amber-400/20 px-3 py-1 font-semibold text-amber-100"
              >
                {t('Girar de nuevo', 'Spin again')}
              </button>
              {hasLinkedPrizes && (
                <button
                  type="button"
                  onClick={() => {
                    adapter.reset()
                    setRemaining(adapter.getRemaining())
                    setResult(null)
                    setSubmissionError(null)
                    setPhase('ready')
                  }}
                  className="rounded-full border border-white/25 px-3 py-1 text-white/85"
                >
                  {t('Reiniciar stock simulado', 'Reset simulated stock')}
                </button>
              )}
            </div>
            <div className="flex flex-wrap justify-center gap-1.5 text-xs" aria-label={t('Simular desenlace de premio', 'Simulate prize outcome')}>
              {(['pending', 'won', 'lost', 'not_applicable'] as const).map((outcome) => (
                <button
                  key={outcome}
                  type="button"
                  onClick={() => setSimulatedOutcome(outcome)}
                  className={`rounded-full border px-2.5 py-1 ${simulatedOutcome === outcome ? 'border-white bg-white text-black font-semibold' : 'border-white/20 text-white/75'}`}
                >
                  {outcome === 'won'
                    ? t('Premio', 'Won')
                    : outcome === 'lost'
                    ? t('Sin premio', 'Lost')
                    : outcome === 'pending'
                    ? t('Pendiente', 'Pending')
                    : t('Neutral', 'Neutral')}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function MobilePreview({ gameType, settings }: { gameType: 'L3TRAS' | 'SEMAFORO' | 'INFOCARDS'; settings: PreviewSettings }) {
  const { t } = useOperatorLanguage()
  const runtime = useLocalMobilePreview(gameType, settings)
  return <div className="space-y-4">
    {gameType === 'L3TRAS' && <>
      <details open><summary>{t('Jugadores simulados', 'Simulated players')}</summary>
        <ul className="flex flex-wrap gap-3 text-sm">{Array.from(String(settings.objectiveWord), (letter, index) =>
          <li key={index}>{index === 0 ? t('Tú', 'You') : `${t('Jugador', 'Player')} ${index + 1}`}: {letter} · {1000 + index}</li>)}</ul>
      </details>
      <L3trasPlayView runtime={runtime} />
    </>}
    {gameType === 'SEMAFORO' && <>
      <p className="text-sm">{t('Sam es tu pareja local: código 1001. 5 s por pregunta y máximo 3 fallos. Las respuestas de ambos jugadores son simuladas.', 'Sam is your local partner: code 1001. 5 s per question and at most 3 mistakes. Both players’ answers are simulated.')}</p>
      <details><summary>{t('Respuestas de los jugadores simulados', 'Simulated player answers')}</summary>
        <ul>{localPairQuestions(settings).map(question => <li key={question.id}>{question.text}: Sam → {localPairAnswer(question, 0).title}; Alex → {localPairAnswer(question, 1).title}</li>)}</ul>
      </details>
      <PairPlayView runtime={runtime} />
    </>}
    {gameType === 'INFOCARDS' && <InfocardsPlayView runtime={runtime} />}
  </div>
}

function SemaforoPreview({ settings, gameId, content }: { settings: PreviewSettings; gameId?: string; content?: PreviewContent }) {
  const { t } = useOperatorLanguage()
  const [remote, setRemote] = useState<PreviewContent | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (content || !gameId) return
    let active = true
    setRemote(null)
    setError('')
    void getGameForm(gameId).then(form => {
      if (active) setRemote({ questions: form.questions, quizMoment: form.formConfig.quizMoment })
    }).catch(() => {
      if (active) setError('No se pudo cargar el cuestionario de SEMAFORO. Reintenta la carga.')
    })
    return () => { active = false }
  }, [gameId, content, retry])
  const configured = content ?? remote
  if (gameId && !configured) return <div className="space-y-3">
    {error ? <><p role="alert">{t(error, 'Could not load the SEMAFORO questionnaire. Retry loading.')}</p><button className={buttonClass} onClick={() => setRetry(value => value + 1)}>{t('Reintentar carga', 'Retry loading')}</button></>
      : <p role="status">{t('Cargando cuestionario de SEMAFORO…', 'Loading the SEMAFORO questionnaire…')}</p>}
  </div>
  if (configured && !isFormQuestions(configured.questions)) return <p role="alert">{t('Revisa las preguntas de SEMAFORO antes de probar.', 'Check the SEMAFORO questions before playing.')}</p>
  return <div className="space-y-3">
    {!configured && <p className="text-sm">{t('Cuestionario de ejemplo: no se ha proporcionado el contenido de una partida.', 'Sample questionnaire: no game content was provided.')}</p>}
    {configured && configured.quizMoment !== undefined && configured.quizMoment !== 'after_registration' && <p className="text-sm">{t('La pareja se valida sin quiz cruzado porque el cuestionario no se completa antes del juego.', 'The pair is validated without a cross-quiz because the questionnaire is not completed before playing.')}</p>}
    <MobilePreview key={JSON.stringify(configured)} gameType="SEMAFORO" settings={{ ...settings, ...configured }} />
  </div>
}

function PairPreview({ settings }: { settings: PreviewSettings }) {
  const { t } = useOperatorLanguage()
  const [code, setCode] = useState('')
  const [result, setResult] = useState(false)
  const [error, setError] = useState('')
  const count = Number(settings.numPairs)
  return <div className="space-y-4 text-center">
    <p>{t('Te toca:', 'Your character:')} <strong>{t('Sol', 'Sun')}</strong> · {t('Tu código:', 'Your code:')} 1000</p>
    <p>{t('Tu misión: encuentra a', 'Your mission: find')} <strong>{t('Luna', 'Moon')}</strong></p>
    <p className="text-sm">{count} {t('parejas simuladas. Luna: código 1001.', 'simulated pairs. Moon: code 1001.')}{count > 1 ? t(' Otro personaje (sin pareja contigo): 1002.', ' Another character (not your partner): 1002.') : ''} {t('Los personajes de esta prueba son de ejemplo.', 'This preview uses sample characters.')}</p>
    {result ? <p role="status">{t('¡Pareja validada! Resultado simulado, sin premio real.', 'Pair validated! Simulated result, no real prize.')}</p> : <form className="space-y-3" onSubmit={event => {
      event.preventDefault()
      if (code === '1001') { setResult(true); setError('') }
      else setError(code === '1000' ? t('Introduce el código de otra persona.', 'Enter another person’s code.') : t('Ese código no es el de tu pareja simulada.', 'That is not your simulated partner’s code.'))
    }}>
      <label className="block" htmlFor="preview-pair-code">{t('Código de tu pareja', 'Partner code')}</label>
      <input id="preview-pair-code" className="w-full rounded-xl border border-primary/30 bg-transparent p-3" value={code}
        inputMode="numeric" pattern="[0-9]{4}" maxLength={4} onChange={event => setCode(event.target.value)} />
      <button className={buttonClass} disabled={code.length !== 4}>{t('Validar pareja', 'Validate pair')}</button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </div>
}

function ImpostorPreview({ settings }: { settings: PreviewSettings }) {
  const { t } = useOperatorLanguage()
  const [phase, setPhase] = useState<ImpostorParticipantState['phase']>('lobby')
  const [turn, setTurn] = useState(0)
  const [role, setRole] = useState<'crew' | 'impostor'>('crew')
  const [winner, setWinner] = useState<'crew' | 'impostor'>('crew')
  const words = settings.words as string[]
  const [word] = useState(() => words[Math.floor(Math.random() * words.length)])
  const count = Number(settings.maxPlayers)
  const state: ImpostorParticipantState = {
    phase, round: 1, inRound: true, role, word: role === 'crew' ? word : null,
    currentTurn: phase === 'word_round' ? { isMine: turn === 0, name: turn === 0 ? 'Alex' : `${t('Jugador', 'Player')} ${turn + 1} ${t('(simulado)', '(simulated)')}` } : null,
    winner: phase === 'result' ? winner : null, won: phase === 'result' ? winner === role : null,
  }
  return <div className="space-y-4">
    <p>{count} {t('jugadores locales; el resto se simula. No hay moderación ni votación real.', 'local players; the others are simulated. No real moderation or voting.')}</p>
    {phase === 'lobby' && <label className="block">{t('Tu papel', 'Your role')}
      <select className="ml-3 rounded border border-primary/30 bg-surface p-2" value={role} onChange={event => setRole(event.target.value as typeof role)}>
        <option value="crew">{t('Jugador', 'Player')}</option><option value="impostor">{t('Impostor', 'Impostor')}</option>
      </select>
    </label>}
    <ImpostorRound state={state} />
    {phase === 'lobby' && <button className={buttonClass} onClick={() => setPhase('word_round')}>{t('Empezar ronda', 'Start round')}</button>}
    {phase === 'word_round' && <button className={buttonClass} onClick={() => {
      if (turn + 1 >= count) setPhase('voting')
      else setTurn(turn + 1)
    }}>{turn === 0 ? t('He dicho mi palabra', 'I said my word') : t('Simular siguiente jugador', 'Simulate next player')}</button>}
    {phase === 'voting' && <div className="space-y-3">
      <p>{t('Voto local (los demás jugadores votan automáticamente):', 'Local vote (the other players vote automatically):')}</p>
      <button className={buttonClass} onClick={() => { setWinner('crew'); setPhase('result') }}>{t('Señalar al impostor', 'Vote for the impostor')}</button>
      <button className={buttonClass} onClick={() => { setWinner('impostor'); setPhase('result') }}>{t('Señalar a otro jugador', 'Vote for another player')}</button>
    </div>}
    {phase === 'result' && <p role="status">{t('Resultado simulado. Palabra de la ronda:', 'Simulated result. Round word:')} {word}</p>}
  </div>
}

function BasketPreview() {
  const { t } = useOperatorLanguage()
  const controller = useLocalBasketPreviewController(t)
  const [simulatedOutcome, setSimulatedOutcome] = useState<PrizeOutcome>('not_applicable')

  return (
    <div className="relative flex h-full w-full flex-col">
      <div className="relative flex-1 min-h-0 w-full">
        <BasketStage
          contractVersion={GAME_MODULE_CONTRACT_VERSION}
          phase={controller.stagePhase}
          paused={false}
          reducedMotion={false}
          theme={{
            primary: '#9CA3AF',
            accent: '#D1D5DB',
            background: '#0B0A12',
            surface: 'rgba(255,255,255,0.04)',
            textMain: '#EAEAF2',
            textSub: '#9AA0A6',
            mode: 'dark',
          }}
          player={{ displayName: 'Alex' }}
          config={controller.stageConfig}
          result={controller.result}
          prizeOutcome={simulatedOutcome}
          onStart={controller.startOrRetry}
          onComplete={() => {}}
        />
      </div>
      {controller.status === 'finished' && controller.result && (
        <div className="relative z-10 space-y-2 border-t border-white/10 bg-[#080b10]/90 px-4 py-3 text-center text-white backdrop-blur-md">
          <p role="status" className="text-xs font-semibold text-white/90">
            {t('Resultado simulado', 'Simulated result')}: {controller.result.score} {t('canastas', 'baskets')}
          </p>
          <p className="text-[11px] text-white/70">
            {t('Prueba local, sin ranking ni premios.', 'Local preview, no leaderboard or prizes.')}
          </p>
          <div className="flex flex-wrap justify-center gap-1.5 text-xs" aria-label={t('Simular desenlace de premio', 'Simulate prize outcome')}>
            {(['pending', 'won', 'lost', 'not_applicable'] as const).map((outcome) => (
              <button
                key={outcome}
                type="button"
                onClick={() => setSimulatedOutcome(outcome)}
                className={`rounded-full border px-2.5 py-1 ${simulatedOutcome === outcome ? 'border-white bg-white text-black font-semibold' : 'border-white/20 text-white/75'}`}
              >
                {outcome === 'won'
                  ? t('Premio', 'Won')
                  : outcome === 'lost'
                  ? t('Sin premio', 'Lost')
                  : outcome === 'pending'
                  ? t('Pendiente', 'Pending')
                  : t('Neutral', 'Neutral')}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function DrivePreview() {
  const { t } = useOperatorLanguage()
  const controller = useLocalDrivePreviewController()
  const [simulatedOutcome, setSimulatedOutcome] = useState<PrizeOutcome>('not_applicable')

  return (
    <div className="relative flex h-full w-full flex-col">
      <div className="relative flex-1 min-h-0 w-full">
        <DriveStage
          contractVersion={GAME_MODULE_CONTRACT_VERSION}
          phase={controller.phase}
          paused={false}
          reducedMotion={false}
          theme={{
            primary: '#FF4F9A',
            accent: '#3DF5E0',
            background: '#120A24',
            surface: 'rgba(255,255,255,0.06)',
            textMain: '#F8F4FF',
            textSub: '#C9B8E6',
            mode: 'dark',
            gameName: 'DRIVE',
          }}
          player={{ displayName: 'Alex' }}
          config={{
            configVersion: '1',
            courseSeed: 202607,
            roadHalfWidth: 5.5,
            initialSpeed: 18,
            maxSpeed: 54,
            speedRampDistance: 1200,
            resetNonce: controller.resetNonce,
            labels: {
              distanceLabel: t('Distancia', 'Distance'),
              speedLabel: t('Velocidad', 'Speed'),
              muteLabel: t('Silenciar sonido', 'Mute sound'),
              unmuteLabel: t('Activar sonido', 'Unmute sound'),
              controlsHint: t('Mantén pulsado el volante a izquierda o derecha (o usa ← / →). Prueba local sin guardado.', 'Hold left or right on the steering wheel (or use ← / →). Local preview with no saving.'),
              startLabel: t('Arrancar', 'Start driving'),
              retry3dLabel: t('Reintentar 3D', 'Retry 3D'),
              steeringGroupLabel: t('Volante de dirección', 'Steering wheel'),
              steerLeftLabel: t('Girar a la izquierda', 'Steer left'),
              steerRightLabel: t('Girar a la derecha', 'Steer right'),
            },
          }}
          result={controller.lastResult}
          prizeOutcome={simulatedOutcome}
          onStart={controller.start}
          onComplete={controller.finish}
        />
      </div>
      {controller.phase === 'finished' && controller.lastResult && (
        <div className="relative z-10 space-y-2 border-t border-white/10 bg-[#120a24]/92 px-4 py-3 text-center text-white backdrop-blur-md">
          <p role="status" className="text-xs font-semibold text-white/95">
            {t('Resultado simulado', 'Simulated result')}: {controller.lastResult.distance} m
          </p>
          <p className="text-[11px] text-white/70">
            {t('Prueba local, sin ranking ni premios.', 'Local preview, no leaderboard or prizes.')}
          </p>
          <div className="flex flex-wrap justify-center gap-1.5 text-xs" aria-label={t('Simular desenlace de premio', 'Simulate prize outcome')}>
            {(['pending', 'won', 'lost', 'not_applicable'] as const).map((outcome) => (
              <button
                key={outcome}
                type="button"
                onClick={() => setSimulatedOutcome(outcome)}
                className={`rounded-full border px-2.5 py-1 ${simulatedOutcome === outcome ? 'border-white bg-white text-black font-semibold' : 'border-white/20 text-white/75'}`}
              >
                {outcome === 'won'
                  ? t('Premio', 'Won')
                  : outcome === 'lost'
                  ? t('Sin premio', 'Lost')
                  : outcome === 'pending'
                  ? t('Pendiente', 'Pending')
                  : t('Neutral', 'Neutral')}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={controller.reset}
            className="mt-1 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white hover:bg-white/25"
          >
            {t('Jugar otra vez', 'Play again')}
          </button>
        </div>
      )}
    </div>
  )
}

export default function PlayableGamePreview({ gameType, settings, gameId, content }: {
  gameType: string; settings: PreviewSettings; gameId?: string; content?: PreviewContent
}) {
  switch (gameType) {
    case 'T1MER': return <TimerPreview />
    case 'STACK': return <StackPreview config={settings as StackConfig} />
    case 'RULETA': return <RoulettePreview config={settings as RuletaSettings} />
    case 'L3TRAS': case 'INFOCARDS': return <MobilePreview gameType={gameType} settings={settings} />
    case 'SEMAFORO': return <SemaforoPreview settings={settings} gameId={gameId} content={content} />
    case 'EMPAREJA2': return <PairPreview settings={settings} />
    case 'IMPOSTOR': return <ImpostorPreview settings={settings} />
    case 'BASKET': return <BasketPreview />
    case 'DRIVE': return <DrivePreview />
    default: return null
  }
}

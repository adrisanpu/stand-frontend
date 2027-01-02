import { useEffect, useMemo, useState } from 'react'
import { isStackConfig, type StackConfig } from '../../games/stack/stackLogic'
import StackStage from '../../games/stack/StackStage'
import { useLocalStackPreviewController } from '../../games/stack/useStackController'
import { isRuletaConfig, type RuletaResult, type RuletaSettings } from '../../games/ruleta/ruletaLogic'
import { RuletaStage } from '../../games/ruleta/RuletaStage'
import { createLocalRuletaPreviewAdapter } from '../../games/ruleta/ruletaAdapter'
import { GAME_MODULE_CONTRACT_VERSION, type GameStageTheme, type PrizeOutcome } from '../gameRuntime/contract'
import T1merBombStage from '../../games/t1mer/T1merBombStage'
import { timerDifference } from '../../games/t1mer/timerLogic'
import type { T1merAttemptResult } from '../../games/t1mer/t1merEngine'
import LetrasStage from '../../games/letras/LetrasStage'
import { createLocalLetrasPreviewAdapter } from '../../games/letras/letrasAdapter'
import {
  DEFAULT_LETRAS_ACCENT_COLOR,
  DEFAULT_LETRAS_PRIMARY_COLOR,
  normalizeHexColor,
  type LetrasFeedback,
  type LetrasPlayState,
  type LetrasStageResult,
} from '../../games/letras/letrasTypes'
import ImpostorStage from '../../games/impostor/ImpostorStage'
import ImpostorParticipantResult from '../../games/impostor/ImpostorParticipantResult'
import type { ImpostorPhase, ImpostorRole, ImpostorRoundView } from '../../games/impostor/impostorTypes'
import BasketStage from '../../games/basket/BasketStage'
import { useLocalBasketPreviewController } from '../../games/basket/useBasketController'
import DriveStage from '../../games/drive/DriveStage'
import CrossPreview from '../../games/cross/CrossPreview'
import { isCrossConfig } from '../../games/cross/crossTypes'
import { useLocalDrivePreviewController } from '../../games/drive/useDriveController'
import Empareja2Stage from '../../games/empareja2/Empareja2Stage'
import ScratchCard from '../../games/empareja2/ScratchCard'
import PairEncounter from '../../games/empareja2/PairEncounter'
import { encounterClip } from '../../games/empareja2/storyCards'
import { createLocalEmpareja2PreviewAdapter, type LocalEmpareja2PreviewSimulation } from '../../games/empareja2/empareja2Adapter'
import { EMPAREJA2_PREVIEW_SAMPLE_PAIRS, type Empareja2CatalogPair, type Empareja2StageResult, type Empareja2ValidationFeedback } from '../../games/empareja2/empareja2Types'
import { mobileActionClass } from '../participant/useMobilePlay'
import { useOperatorLanguage } from '../shell/operatorLanguage'

export type PreviewSettings = Record<string, unknown>


const buttonClass = mobileActionClass

export function previewConfigurationError(gameType: string, settings: PreviewSettings, t: (spanish: string, english?: string) => string = spanish => spanish): string | null {
  const integer = (value: unknown, min: number, max: number) =>
    typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
  switch (gameType) {
    case 'T1MER': case 'BASKET': case 'DRIVE': return null
    case 'CROSS': return isCrossConfig(settings) ? null : t('Revisa la configuración de CROSS.', 'Check the CROSS settings.')
    case 'STACK': return isStackConfig(settings) ? null : t('Revisa la configuración de STACK antes de probar.', 'Check the STACK settings before playing.')
    case 'RULETA': return isRuletaConfig(settings) ? null : t('Revisa los paneles y pesos de RULETA antes de probar.', 'Check the RULETA panels and weights before playing.')
    case 'LETRAS':
      return typeof settings.objectiveWord === 'string' && /^[A-Z]{1,40}$/.test(settings.objectiveWord)
        ? null : t('Revisa la palabra (A-Z, 1 a 40 letras) de LETRAS antes de probar.', 'Check the LETRAS word (A-Z, 1 to 40 letters) before playing.')
    case 'EMPAREJA2':
      return integer(settings.numPairs, 1, 10000)
        && (Array.isArray(settings.selectedPairIds)
          ? settings.selectedPairIds.length === settings.numPairs
          : settings.catalogPairCount == null || (typeof settings.catalogPairCount === 'number' && Number(settings.numPairs) <= settings.catalogPairCount))
        ? null : t('Revisa el número de parejas antes de probar.', 'Check the number of pairs before playing.')
    case 'IMPOSTOR':
      return integer(settings.maxPlayers, 3, 25) && Array.isArray(settings.words) && settings.words.length > 0
        && settings.words.every(word => typeof word === 'string' && word.trim().length > 0)
        ? null : t('Revisa los jugadores y las palabras de IMPOSTOR antes de probar.', 'Check the IMPOSTOR players and words before playing.')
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
  const controller = useLocalStackPreviewController()
  const [simulatedOutcome, setSimulatedOutcome] = useState<PrizeOutcome>('not_applicable')

  return (
    <div className="relative flex h-full w-full flex-col">
      <div className="relative flex-1 min-h-0 w-full">
        <StackStage
          contractVersion={GAME_MODULE_CONTRACT_VERSION}
          phase={controller.phase}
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
            gameName: 'STACK',
          }}
          player={{ displayName: 'Alex' }}
          config={{
            stackConfig: config,
            canStart: true,
            resetNonce: controller.resetNonce,
            labels: {
              blocksLabel: t('Bloques', 'Blocks'),
              pauseLabel: t('Pausar', 'Pause'),
              resumeLabel: t('Reanudar', 'Resume'),
              pausedLabel: t('Partida pausada', 'Game paused'),
              placeLabel: t('COLOCAR', 'PLACE'),
              placingLabel: t('Colocando...', 'Placing...'),
              tapHint: t('Toca para apilar', 'Tap to stack'),
              startLabel: t('Empezar', 'Start'),
              perfectLabel: 'PERFECT!',
              perfectSubLabel: t('Sin perder superficie', 'Without losing surface'),
              sceneAriaLabel: t('STACK 3D de prueba', 'STACK 3D preview'),
              loadingLabel: t('Cargando escena 3D...', 'Loading 3D scene...'),
              webglUnavailableTitle: t('Vista 3D no disponible', '3D view unavailable'),
              webglLostTitle: t('Vista 3D interrumpida', '3D view interrupted'),
              webglNoticeBody: t('Esta experiencia necesita WebGL 3D. Pulsa Reintentar 3D para continuar.', 'This experience requires 3D WebGL. Press Retry 3D to continue.'),
              retry3dLabel: t('Reintentar 3D', 'Retry 3D'),
              readyHint: t('Toca la pantalla, pulsa COLOCAR o usa Espacio. Prueba local sin guardado.', 'Tap the screen, press PLACE, or use Space. Local preview with no saving.'),
            },
          }}
          result={controller.lastResult}
          prizeOutcome={simulatedOutcome}
          onStart={controller.start}
          onComplete={controller.finish}
        />
      </div>
      {controller.phase === 'finished' && controller.lastResult && (
        <div className="relative z-10 space-y-2 border-t border-white/10 bg-[#080b10]/90 px-4 py-3 text-center text-white backdrop-blur-md">
          <p role="status" className="text-xs font-semibold text-white/90">
            {t('Resultado simulado:', 'Simulated result:')} {controller.lastResult.score} {t('bloques', 'blocks')}
          </p>
          <p className="text-[11px] text-white/70">
            {t('Prueba local, sin ranking ni premios.', 'Local preview, no leaderboard or prizes.')}
          </p>
          <div className="flex flex-wrap justify-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setSimulatedOutcome('not_applicable')
                controller.reset()
              }}
              className="rounded-full border border-white/30 bg-white/15 px-3 py-1 font-semibold text-white"
            >
              {t('Jugar otra vez', 'Play again')}
            </button>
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
        </div>
      )}
    </div>
  )
}

function RoulettePreview({ config, theme }: { config: RuletaSettings; theme?: GameStageTheme }) {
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
          theme={theme ?? {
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
      <div data-simulation-controls className="relative z-10 space-y-2 border-t border-white/10 bg-[#080b10]/90 px-4 py-3 text-center text-white backdrop-blur-md">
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

function LetrasPreview({ settings, theme }: { settings: PreviewSettings; theme?: GameStageTheme }) {
  const { language, t } = useOperatorLanguage()
  const objectiveWord = typeof settings.objectiveWord === 'string' && /^[A-Z]{1,40}$/.test(settings.objectiveWord)
    ? settings.objectiveWord
    : 'STAND'
  const primaryColor = normalizeHexColor(settings.primaryColor, DEFAULT_LETRAS_PRIMARY_COLOR)
  const accentColor = normalizeHexColor(settings.accentColor, DEFAULT_LETRAS_ACCENT_COLOR)
  const adapter = useMemo(() => createLocalLetrasPreviewAdapter(objectiveWord), [objectiveWord])
  const [play, setPlay] = useState<LetrasPlayState>(() => adapter.getState())
  const [feedback, setFeedback] = useState<LetrasFeedback | null>(null)
  const [simulatedOutcome, setSimulatedOutcome] = useState<PrizeOutcome>('not_applicable')

  useEffect(() => {
    setPlay(adapter.getState())
    setFeedback(null)
    setSimulatedOutcome('not_applicable')
  }, [adapter])

  const validated = play.phase === 'finished'
  const stageResult: LetrasStageResult | null = validated
    ? {
        validated: true,
        objectiveWord,
        slots: play.slots.map((slot, index) => slot ?? objectiveWord[index] ?? ''),
      }
    : null

  const handleSubmitCode = (code: string) => {
    const outcome = adapter.submitCode(code, language)
    setPlay(outcome.state)
    if (outcome.ok) {
      setFeedback(
        outcome.completed
          ? {
              kind: 'finished',
              message: t('¡Álbum completado!', 'Album complete!'),
            }
          : {
              kind: 'added',
              message: t('¡Cromo pegado en el álbum!', 'Sticker placed in the album!'),
            },
      )
    } else {
      setFeedback(outcome.feedback)
    }
  }

  const handleResetWord = () => {
    const next = adapter.reset()
    setPlay(next)
    setFeedback(null)
    setSimulatedOutcome('not_applicable')
  }

  return (
    <div className="relative flex h-full w-full flex-col">
      <div className="relative flex-1 min-h-0 w-full">
        <LetrasStage
          contractVersion={GAME_MODULE_CONTRACT_VERSION}
          phase={validated ? 'finished' : 'playing'}
          paused={false}
          reducedMotion={false}
          theme={theme ?? {
            primary: primaryColor,
            accent: accentColor,
            background: '#1E140E',
            surface: 'rgba(28, 19, 13, 0.72)',
            textMain: '#FAF3E7',
            textSub: '#E6D6C2',
            mode: 'dark',
            gameName: 'LETRAS',
          }}
          player={{ displayName: 'Alex', validationCode: adapter.ownCode }}
          config={{
            objectiveWord,
            stageColors: { primaryColor, accentColor },
            ownLetter: adapter.ownLetter,
            play,
            feedback,
            showPlayDock: !validated,
            onSubmitCode: handleSubmitCode,
            onResetWord: handleResetWord,
            onRecoverStatus: () => {
              setPlay(adapter.getState())
              setFeedback(null)
            },
          }}
          result={stageResult}
          prizeOutcome={validated ? simulatedOutcome : 'not_applicable'}
          onStart={() => {}}
          onComplete={() => {}}
        />
      </div>
      <div data-simulation-controls className="relative z-10 space-y-2 border-t border-white/10 bg-[#140e0a]/92 px-3 py-2.5 text-center text-white backdrop-blur-md">
        <details open>
          <summary className="cursor-pointer text-[11px] font-semibold text-white/85">
            {t('Jugadores simulados (pulsa para pegar cromo)', 'Simulated players (tap to stick sticker)')}
          </summary>
          <ul className="mt-1.5 flex flex-wrap justify-center gap-1.5 text-[11px]">
            {adapter.roster.map((sim, index) => {
              const alreadyUsed = play.slots[index] !== null
              return (
                <li key={sim.code}>
                  <button
                    type="button"
                    disabled={validated || alreadyUsed}
                    onClick={() => handleSubmitCode(sim.code)}
                    className={`rounded-full border px-2 py-0.5 font-mono transition ${
                      alreadyUsed
                        ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                        : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                    }`}
                  >
                    {sim.isOwn ? t('Tú', 'You') : `J${index + 1}`}: {sim.letter} · {sim.code}
                  </button>
                </li>
              )
            })}
          </ul>
        </details>
        {validated && (
          <div className="space-y-1.5 pt-1">
            <p role="status" className="text-xs font-semibold text-emerald-200">
              {t('Palabra completada (simulación local, sin premios reales)', 'Word completed (local preview, no real prizes)')}
            </p>
            <div className="flex flex-wrap justify-center gap-1.5 text-[11px]" aria-label={t('Simular desenlace de premio', 'Simulate prize outcome')}>
              {(['pending', 'won', 'lost', 'not_applicable'] as const).map((outcome) => (
                <button
                  key={outcome}
                  type="button"
                  onClick={() => setSimulatedOutcome(outcome)}
                  className={`rounded-full border px-2.5 py-0.5 ${simulatedOutcome === outcome ? 'border-white bg-white font-semibold text-black' : 'border-white/20 text-white/75'}`}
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
              onClick={handleResetWord}
              className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white hover:bg-white/25"
            >
              {t('Jugar otra vez', 'Play again')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function Empareja2Preview({ settings, theme }: { settings: PreviewSettings; theme?: GameStageTheme }) {
  const { language, t } = useOperatorLanguage()
  const story = settings.storybook === true
  const editor = settings.eventTrial === true
  const interactive = story || editor
  const [sealed, setSealed] = useState(interactive && settings.showCards !== true)
  const [rewardStep, setRewardStep] = useState<'intro' | 'scratch' | 'revealed'>('intro')
  const trialPrize = typeof settings.trialPrize === 'string' ? settings.trialPrize : t('Premio de ejemplo', 'Sample prize')
  const [replay, setReplay] = useState(0)
  const [still, setStill] = useState(false)
  useEffect(() => {
    if (!interactive || !window.matchMedia) return
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setStill(preference.matches)
    update()
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [interactive])
  const count = Math.max(1, Number(settings.numPairs) || 1)
  const usesCatalog = Array.isArray(settings.catalogPairs) && settings.catalogPairs.length > 0
  const samplePairs = useMemo<readonly Empareja2CatalogPair[]>(() => {
    const provided = Array.isArray(settings.catalogPairs) ? (settings.catalogPairs as Empareja2CatalogPair[]) : null
    const source = provided && provided.length > 0 ? provided : EMPAREJA2_PREVIEW_SAMPLE_PAIRS
    return source.slice(0, Math.max(1, Math.min(count, source.length)))
  }, [count, settings.catalogPairs])

  const adapter = useMemo(() => createLocalEmpareja2PreviewAdapter(samplePairs), [samplePairs])
  const clip = interactive && encounterClip(samplePairs[0])
  const [viewMode, setViewMode] = useState<'assigned' | 'pre_assign'>('assigned')
  const [simMode, setSimMode] = useState<LocalEmpareja2PreviewSimulation>('ok')
  const [validated, setValidated] = useState(false)
  const [feedback, setFeedback] = useState<Empareja2ValidationFeedback | null>(null)
  const [simulatedOutcome, setSimulatedOutcome] = useState<PrizeOutcome>('not_applicable')

  const assignment = useMemo(
    () => (viewMode === 'assigned' ? { ...adapter.getAssignment(0), validated } : null),
    [adapter, viewMode, validated],
  )

  const stageResult: Empareja2StageResult | null = validated && assignment
    ? {
        validated: true,
        yourCharacterName: assignment.yourCharacter.name,
        partnerCharacterName: assignment.partnerCharacter.name,
      }
    : null

  const handleSubmitPartnerCode = (partnerCode: string) => {
    const outcome = adapter.validate(partnerCode, simMode, language === 'en' ? 'en' : 'es')
    if (outcome.ok) {
      setFeedback({ kind: 'validated' })
      setValidated(true)
    } else {
      setFeedback(outcome.feedback)
    }
  }

  const handleRecoverStatus = () => {
    if (simMode === 'ambiguous') {
      setFeedback({ kind: 'validated' })
      setValidated(true)
      return
    }
    setFeedback(null)
  }

  const resetTrial = () => {
    setSealed(interactive)
    setRewardStep('intro')
    setValidated(false)
    setSimulatedOutcome('not_applicable')
    setViewMode('assigned')
    setFeedback(null)
    setSimMode('ok')
    setReplay(value => value + 1)
  }

  const repeatMatch = () => {
    setRewardStep('intro')
    setReplay(n => n + 1)
  }
  const controls = (
    <div className="pair-options">
      <button type="button" onClick={resetTrial}>{t('Reiniciar prueba', 'Reset preview')}</button>
      <button type="button" onClick={() => {
        setViewMode(viewMode === 'assigned' ? 'pre_assign' : 'assigned')
        setFeedback(null)
      }}>{viewMode === 'assigned' ? t('Ver rotación', 'Show rotation') : t('Ver pareja', 'Show pair')}</button>
      <select aria-label={t('Simular respuesta de validación', 'Simulate validation response')} value={simMode}
        onChange={event => {
          setSimMode(event.target.value as LocalEmpareja2PreviewSimulation)
          setFeedback(null)
        }}>
        <option value="ok">{t('Validación normal (1001)', 'Normal validation (1001)')}</option>
        <option value="wrong_pair">{t('Pareja incorrecta', 'Wrong pair')}</option>
        <option value="network">{t('Error de red', 'Network error')}</option>
        <option value="ambiguous">{t('Error ambiguo', 'Ambiguous error')}</option>
      </select>
    </div>
  )

  return (
    <div className={story ? 'story-play' : 'relative flex h-full w-full flex-col'}>
      {story && !sealed && !validated && <div key={replay} className="story-title">
        <div><i/> <img src="/images/empareja2-logo.svg" alt="EMPAREJA2" className="w-44" /> <i/></div>
        <h1>{t('Encuentra a tu pareja', 'Find your match')}</h1>
      </div>}
      <div className={story ? 'story-scene' : editor && validated
        ? 'relative flex-1 min-h-0 w-full overflow-auto bg-[#101014] px-2' : 'relative flex-1 min-h-0 w-full'}>
        {interactive && validated ? (
          rewardStep === 'intro' && !still
            ? <PairEncounter key={replay} pair={samplePairs[0]} english={language === 'en'} onFinish={() => setRewardStep('scratch')} />
            : rewardStep !== 'revealed'
              ? <ScratchCard english={language === 'en'} prizeName={trialPrize} onReveal={() => setRewardStep('revealed')} />
              : <section className="pair-demo-reward">
                <img alt="EMPAREJA2" src="/images/empareja2-logo.svg" />
                <h2>{t('¡Has ganado!', 'You won!')}</h2>
                <strong>{trialPrize}</strong>
                <p>{t('Simulación sin premio real', 'Preview only. No prize is awarded.')}</p>
              </section>
        ) : <Empareja2Stage
          key={replay}
          contractVersion={GAME_MODULE_CONTRACT_VERSION}
          phase={validated ? 'finished' : viewMode === 'pre_assign' ? 'overlay_locked' : 'playing'}
          paused={false}
          reducedMotion={still}
          theme={theme ?? {
            primary: '#1f1b16',
            accent: '#8a7e6d',
            background: '#f6f1e7',
            surface: '#ffffff',
            textMain: '#1f1b16',
            textSub: '#6b5f4f',
            mode: 'light',
            gameName: 'EMPAREJA2',
          }}
          player={{ displayName: 'Alex', validationCode: adapter.ownCode }}
          config={{
            storybook: story,
            onRevealComplete: sealed ? () => setSealed(false) : undefined,
            onPreviewEncounter: clip ? () => { setSealed(false); setValidated(true) } : undefined,
            assignment,
            catalogPairs: adapter.getCatalogPairs(),
            catalogStatus: 'ready',
            validationFeedback: feedback,
            showValidationDock: viewMode === 'assigned' && !validated,
            onSubmitPartnerCode: handleSubmitPartnerCode,
            onRecoverStatus: handleRecoverStatus,
          }}
          result={stageResult}
          prizeOutcome={simulatedOutcome}
          onComplete={() => {}}
        />}
      </div>

      {editor ? <div data-simulation-controls className="relative z-10 flex flex-wrap items-center justify-center gap-2 bg-[#101014] p-2 text-center text-xs text-white">
        {sealed && <button type="button" className="underline" onClick={() => setSealed(false)}>{t('Saltar ruleta', 'Skip reel')}</button>}
        {!validated && <span>{t('Código de prueba', 'Test code')} <b>1001</b></span>}
        {!validated && <button type="button" className="underline" onClick={() => { setSealed(false); setValidated(true) }}>
          {t('Simular encuentro', 'Simulate match')}
        </button>}
        {validated && <button type="button" className="underline" onClick={repeatMatch}>{t('Repetir encuentro', 'Replay encounter')}</button>}
        {!sealed && <button type="button" className="underline" onClick={resetTrial}>{t('Volver a jugar', 'Play again')}</button>}
      </div> : story ? !sealed && <div data-simulation-controls className="story-tools">
        {validated ? <>
          <p role="status">{t('Pareja validada en modo prueba. No se entrega ningún premio.', 'Match confirmed in preview mode. No prize is awarded.')}</p>
          <div className="story-replay">
            <button type="button" onClick={repeatMatch}>{t('↻  Repetir encuentro', '↻  Replay encounter')}</button>
            <button type="button" onClick={resetTrial}>{t('Volver a jugar', 'Play again')}</button>
            {rewardStep === 'revealed' && <button type="button" onClick={() => setRewardStep('scratch')}>
              {t('Repetir rasca', 'Try scratching again')}
            </button>}
          </div>
        </> : <>
          {viewMode === 'assigned' ? <>
            <span>{t('Código de prueba', 'Test code')} <b>1001</b></span>
            <button type="button" className="story-watch" onClick={resetTrial}>{t('Repetir ruleta', 'Replay reel')}</button>
            {clip && <button className="story-watch" type="button" onClick={() => setValidated(true)}>
              <svg width="12" height="14" viewBox="0 0 12 14" fill="currentColor" aria-hidden="true"><path d="M1 1L11 7 1 13Z"/></svg>
              {t('Ver encuentro', 'Watch encounter')}
            </button>}
          </> : <button type="button" onClick={() => setViewMode('assigned')}>{t('Volver a mi pareja', 'Back to my pair')}</button>}
          <details>
            <summary aria-label={t('Opciones de prueba', 'Preview options')}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M2 7H6M11 7H22M2 17H13M18 17H22"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>
              </svg>
            </summary>
            {controls}
          </details>
        </>}
      </div> : <div data-simulation-controls className="relative z-10 space-y-2 border-t border-[#e2d9c8] bg-[#faf7f0]/95 px-3 py-2.5 text-center text-[#1f1b16]">
        <p className="text-[11px] text-[#6b5f4f]">
          {count} {t('parejas simuladas. Pareja local: código', 'simulated pairs. Local partner: code')} {adapter.expectedPartnerCode}.{' '}
          {usesCatalog
            ? t('Los personajes de esta prueba vienen del catálogo.', 'These preview characters come from the catalog.')
            : t('Los personajes de esta prueba son de ejemplo.', 'This preview uses sample characters.')}
        </p>

        <div className="flex flex-wrap justify-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => {
              setViewMode(viewMode === 'assigned' ? 'pre_assign' : 'assigned')
              setFeedback(null)
            }}
            className="rounded-full border border-[#d6cab5] bg-white px-2.5 py-1 font-medium"
          >
            {viewMode === 'assigned'
              ? t('Ver rotación pre-asignación', 'View pre-assignment rotation')
              : t('Ver pareja asignada', 'View assigned pair')}
          </button>
          {viewMode === 'assigned' && !validated && (
            <select
              aria-label={t('Simular respuesta de validación', 'Simulate validation response')}
              value={simMode}
              onChange={(event) => {
                setSimMode(event.target.value as LocalEmpareja2PreviewSimulation)
                setFeedback(null)
              }}
              className="rounded-full border border-[#d6cab5] bg-white px-2.5 py-1 font-medium"
            >
              <option value="ok">{t('Validación normal (1001)', 'Normal validation (1001)')}</option>
              <option value="wrong_pair">{t('Simular pareja incorrecta', 'Simulate wrong pair')}</option>
              <option value="network">{t('Simular error de red', 'Simulate network error')}</option>
              <option value="ambiguous">{t('Simular error ambiguo', 'Simulate ambiguous error')}</option>
            </select>
          )}
        </div>

        {validated && (
          <div className="space-y-1.5 pt-0.5">
            <p role="status" className="text-xs font-semibold text-emerald-700">
              {t('¡Pareja validada! Resultado simulado, sin premio real.', 'Pair validated! Simulated result, no real prize.')}
            </p>
            <div className="flex flex-wrap justify-center gap-1.5 text-xs" aria-label={t('Simular desenlace de premio', 'Simulate prize outcome')}>
              {(['pending', 'won', 'lost', 'not_applicable'] as const).map((outcome) => (
                <button
                  key={outcome}
                  type="button"
                  onClick={() => setSimulatedOutcome(outcome)}
                  className={`rounded-full border px-2.5 py-0.5 ${simulatedOutcome === outcome ? 'border-[#1f1b16] bg-[#1f1b16] text-white font-semibold' : 'border-[#d6cab5] bg-white text-[#574c3d]'}`}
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
      </div>}
    </div>
  )
}

function ImpostorPreview({ settings, theme }: { settings: PreviewSettings; theme?: GameStageTheme }) {
  const { t } = useOperatorLanguage()
  const [validated, setValidated] = useState(true)
  const [inRound, setInRound] = useState(true)
  const [round, setRound] = useState(1)
  const [phase, setPhase] = useState<ImpostorPhase>('lobby')
  const [turn, setTurn] = useState(0)
  const [role, setRole] = useState<ImpostorRole>('crew')
  const [winner, setWinner] = useState<ImpostorRole>('crew')
  const [simulatedOutcome, setSimulatedOutcome] = useState<PrizeOutcome>('not_applicable')
  const words = settings.words as string[]
  const [wordIndex, setWordIndex] = useState(() => Math.floor(Math.random() * words.length))
  const word = words[wordIndex % words.length]
  const count = Number(settings.maxPlayers)

  const roundState: ImpostorRoundView = {
    validated,
    phase,
    round: phase === 'lobby' ? 0 : round,
    inRound: validated && phase !== 'lobby' && inRound,
    role: validated && phase !== 'lobby' && inRound ? role : null,
    word: validated && phase !== 'lobby' && inRound && role === 'crew' ? word : null,
    currentTurn: validated && phase === 'word_round' && inRound
      ? {
          isMine: turn === 0,
          name: turn === 0 ? 'Alex' : `${t('Jugador', 'Player')} ${turn + 1} ${t('(simulado)', '(simulated)')}`,
        }
      : null,
    winner: phase === 'result' ? winner : null,
    won: phase === 'result' && inRound ? winner === role : null,
  }

  const stageResult = phase === 'result' && validated && inRound
    ? { round, inRound: true, role, winner, won: winner === role }
    : null

  return (
    <div className="relative flex h-full w-full flex-col">
      <div className="relative flex-1 min-h-[260px] w-full">
        <ImpostorStage
          contractVersion={GAME_MODULE_CONTRACT_VERSION}
          phase={phase === 'result' ? 'finished' : 'playing'}
          paused={false}
          reducedMotion={false}
          theme={theme ?? {
            primary: '#E6DCCB',
            accent: '#C9A66B',
            background: '#12151A',
            surface: 'rgba(255,255,255,0.04)',
            textMain: '#F4EFE6',
            textSub: '#B7AEA0',
            mode: 'dark',
            gameName: 'IMPOSTOR',
          }}
          player={{ displayName: 'Alex', validationCode: 1234 }}
          config={{ roundState, hostHandlesWebglBlocker: false }}
          result={stageResult}
          prizeOutcome={simulatedOutcome}
          onComplete={() => {}}
        />
      </div>

      <div data-simulation-controls className="relative z-10 max-h-[58%] overflow-y-auto space-y-2.5 border-t border-white/10 bg-[#0c0f14]/95 px-4 py-3 text-center text-xs text-white backdrop-blur-md">
        <p className="text-white/75">
          {count} {t('jugadores locales; el resto se simula. No hay moderación ni votación real.', 'local players; the others are simulated. No real moderation or voting.')}
        </p>

        {phase === 'lobby' && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <label className="inline-flex items-center gap-1.5">
              <span>{t('Tu papel', 'Your role')}</span>
              <select
                className="rounded border border-white/20 bg-[#181c24] px-2 py-1 text-white"
                value={role}
                onChange={(event) => setRole(event.target.value as ImpostorRole)}
              >
                <option value="crew">{t('Jugador', 'Player')}</option>
                <option value="impostor">{t('Impostor', 'Impostor')}</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => setValidated((v) => !v)}
              className="rounded-full border border-white/20 px-2.5 py-1 text-white/85"
            >
              {validated ? t('Simular sin validar', 'Simulate unvalidated') : t('Validar jugador', 'Validate player')}
            </button>
            <button
              type="button"
              onClick={() => setInRound((v) => !v)}
              className="rounded-full border border-white/20 px-2.5 py-1 text-white/85"
            >
              {inRound ? t('Simular fuera de ronda', 'Simulate waiting') : t('Incluir en ronda', 'Include in round')}
            </button>
          </div>
        )}

        {phase === 'lobby' && validated && (
          <button
            type="button"
            className={buttonClass}
            onClick={() => {
              setTurn(0)
              setPhase('word_round')
            }}
          >
            {t('Empezar ronda', 'Start round')}
          </button>
        )}

        {phase === 'word_round' && (
          <button
            type="button"
            className={buttonClass}
            onClick={() => {
              if (!inRound || turn + 1 >= count) setPhase('voting')
              else setTurn(turn + 1)
            }}
          >
            {turn === 0 && inRound
              ? t('He dicho mi palabra', 'I said my word')
              : t('Simular siguiente jugador', 'Simulate next player')}
          </button>
        )}

        {phase === 'voting' && (
          <div className="space-y-2">
            <p className="text-white/80">
              {t('Voto local (los demás jugadores votan automáticamente):', 'Local vote (the other players vote automatically):')}
            </p>
            <div className="grid grid-cols-1 gap-2">
              <button type="button" className={buttonClass} onClick={() => { setWinner('crew'); setPhase('result') }}>
                {t('Señalar al impostor', 'Vote for the impostor')}
              </button>
              <button type="button" className={buttonClass} onClick={() => { setWinner('impostor'); setPhase('result') }}>
                {t('Señalar a otro jugador', 'Vote for another player')}
              </button>
            </div>
          </div>
        )}

        {phase === 'result' && stageResult && (
          <div className="space-y-2.5">
            <ImpostorParticipantResult result={stageResult} prizeOutcome={simulatedOutcome} />
            <p role="status" className="text-white/75">
              {t('Resultado simulado. Palabra de la ronda:', 'Simulated result. Round word:')} {word}
            </p>
            <div className="flex flex-wrap justify-center gap-1.5" aria-label={t('Simular desenlace de premio', 'Simulate prize outcome')}>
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
              className={buttonClass}
              onClick={() => {
                setRound((r) => r + 1)
                setWordIndex((idx) => idx + 1)
                setTurn(0)
                setInRound(true)
                setPhase('word_round')
              }}
            >
              {t('Siguiente ronda', 'Next round')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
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

export default function PlayableGamePreview({ gameType, settings, theme }: {
  gameType: string; settings: PreviewSettings; gameId?: string; theme?: GameStageTheme
}) {
  switch (gameType) {
    case 'T1MER': return <TimerPreview />
    case 'STACK': return <StackPreview config={settings as StackConfig} />
    case 'RULETA': return <RoulettePreview config={settings as RuletaSettings} theme={theme} />
    case 'LETRAS': return <LetrasPreview settings={settings} theme={theme} />
    case 'EMPAREJA2': return <Empareja2Preview settings={settings} theme={theme} />
    case 'IMPOSTOR': return <ImpostorPreview settings={settings} theme={theme} />
    case 'BASKET': return <BasketPreview />
    case 'DRIVE': return <DrivePreview />
    case 'CROSS': return isCrossConfig(settings) ? <CrossPreview config={settings} /> : null
    default: return null
  }
}

import { useContext, useEffect, useRef, useState } from 'react'
import { VisualAssetsContext } from '../visualScenario'
import type { GameStageProps } from '../../core/gameRuntime/contract'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import TimerDisplay from './TimerDisplay'
import {
  computeT1merResult,
  getT1merClockView,
  T1MER_HIDE_AT_SECONDS,
  type T1merAttemptResult,
  type T1merRunState,
} from './t1merEngine'
import { createT1merBombScene, type T1merBombSceneController } from './t1merBombScene'
import './t1merStage.css'

export interface T1merStageConfig {
  startLabel?: string
  stopLabel?: string
  autoStart?: boolean
  [key: string]: unknown
}

export type T1merStageProps = GameStageProps<T1merStageConfig, Omit<T1merAttemptResult, 'rank'>>

/**
 * Decoupled T1MER Bomb-Defusal visual stage.
 * Strictly adheres to the GameModule contract: no API calls, no player tokens, no CRM access.
 */
export default function T1merBombStage({
  phase,
  paused,
  reducedMotion,
  config,
  result,
  prizeOutcome,
  submissionError,
  onReady,
  onStart,
  onComplete,
  onRetrySubmit,
  onStageError,
}: T1merStageProps) {
  const { t } = useParticipantLanguage()
  const assets = useContext(VisualAssetsContext)
  const [runState, setRunState] = useState<T1merRunState>(() =>
    phase === 'finished' || phase === 'submitting' ? 'finished' : 'preparing',
  )
  const [elapsed, setElapsed] = useState(0)
  const [webglFailed, setWebglFailed] = useState(false)

  const startTimeRef = useRef(0)
  const autoStartRequestedRef = useRef(false)
  const intervalRef = useRef<number | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const sceneRef = useRef<T1merBombSceneController | null>(null)

  useEffect(() => {
    if (phase === 'finished' || phase === 'submitting') {
      setRunState('finished')
    } else if (phase === 'ready' && runState === 'finished' && !result) {
      setRunState('preparing')
      setElapsed(0)
    }
  }, [phase, result, runState])

  useEffect(() => {
    if (runState !== 'playing') {
      if (intervalRef.current) {
        window.clearInterval(intervalRef.current)
        intervalRef.current = null
      }
      return
    }
    intervalRef.current = window.setInterval(() => {
      const next = (Date.now() - startTimeRef.current) / 1000
      setElapsed(next)
      if (next >= T1MER_HIDE_AT_SECONDS) {
        setRunState('hidden')
      }
    }, 10)
    return () => {
      if (intervalRef.current) {
        window.clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }
  }, [runState])

  // Initialize lightweight Three.js scene with Blender GLB; gracefully degrade if WebGL fails
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const controller = createT1merBombScene(canvas, {
      assets,
      onLoaded: () => onReady?.(),
      onError: (err) => {
        setWebglFailed(true)
        onStageError?.(err)
        onReady?.()
      },
    })
    if (!controller) {
      setWebglFailed(true)
      onReady?.()
      return
    }
    sceneRef.current = controller
    return () => {
      controller.dispose()
      sceneRef.current = null
    }
  }, [onReady, onStageError, assets])

  const effectiveResult: T1merAttemptResult | null = result
    ? { ...result, rank: null }
    : null

  const clock = getT1merClockView(
    phase === 'finished' || phase === 'submitting' ? 'finished' : runState,
    elapsed,
    phase === 'finished' ? effectiveResult : null,
  )

  useEffect(() => {
    sceneRef.current?.updateState({
      displayValue: clock.displayValue,
      counting: runState === 'playing' || runState === 'hidden',
      countingHidden: clock.countingHidden,
      finished: phase === 'finished',
      prizeOutcome,
      paused,
      reducedMotion,
    })
  }, [clock.displayValue, clock.countingHidden, runState, phase, prizeOutcome, paused, reducedMotion, assets])

  const handleStart = () => {
    if (phase !== 'ready' || runState !== 'preparing') return
    startTimeRef.current = Date.now()
    setElapsed(0)
    setRunState('playing')
    onStart?.()
  }

  useEffect(() => {
    if (!config?.autoStart || phase !== 'ready' || paused || runState !== 'preparing' || autoStartRequestedRef.current) return
    autoStartRequestedRef.current = true
    startTimeRef.current = Date.now()
    setElapsed(0)
    setRunState('playing')
    onStart?.()
  }, [config?.autoStart, phase, paused, runState, onStart])

  const handleStop = () => {
    if (runState !== 'playing' && runState !== 'hidden') return
    const finalElapsed = (Date.now() - startTimeRef.current) / 1000
    setElapsed(finalElapsed)
    setRunState('finished')
    onComplete(computeT1merResult(finalElapsed))
  }

  const outcomeBadge = (() => {
    if (phase !== 'finished') return null
    switch (prizeOutcome) {
      case 'won':
        return { text: t('Bomba desactivada'), cls: 't1mer-stage__pill--won' }
      case 'lost':
        return { text: t('¡BOOM! Sin premio'), cls: 't1mer-stage__pill--lost' }
      case 'pending':
        return { text: t('Resultado pendiente de cierre'), cls: 't1mer-stage__pill--pending' }
      case 'not_applicable':
        return { text: t('Tiempo registrado'), cls: '' }
    }
  })()

  return (
    <div
      className="t1mer-stage"
      data-stage-phase={phase}
      data-outcome={phase === 'finished' ? prizeOutcome : 'active'}
    >
      <div className="t1mer-stage__atmosphere" aria-hidden="true" />

      <div className="t1mer-stage__hud-top">
        {outcomeBadge && (
          <span role="status" className={`t1mer-stage__pill ${outcomeBadge.cls}`}>
            {outcomeBadge.text}
          </span>
        )}
      </div>

      <div className="t1mer-stage__center">
        {!webglFailed ? (
          <>
            <div className="t1mer-stage__canvas-wrap">
              <canvas
                ref={canvasRef}
                className="t1mer-stage__canvas"
                aria-label={t('Escena 3D de desactivación T1MER')}
              />
            </div>
            {/* Single visual clock lives on the 3D bomb LED screen; sr-only preserves accessible timer readout */}
            <div className="sr-only">
              <TimerDisplay value={clock.displayValue} countingHidden={clock.countingHidden} />
            </div>
          </>
        ) : (
          <TimerDisplay value={clock.displayValue} countingHidden={clock.countingHidden} />
        )}
      </div>

      <div className="t1mer-stage__controls">
        {phase === 'ready' && runState === 'preparing' && !config?.autoStart && (
          <>
            <p className="text-sm text-textSub">
              {t('Detén el cronómetro lo más cerca posible de 10 segundos. Se oculta a los 5 s. Solo un intento.')}
            </p>
            <button type="button" onClick={handleStart} className="t1mer-stage__trigger">
              {typeof config?.startLabel === 'string' ? config.startLabel : t('EMPEZAR')}
            </button>
          </>
        )}

        {(runState === 'playing' || runState === 'hidden') && phase !== 'overlay_locked' && (
          <button type="button" onClick={handleStop} className="t1mer-stage__trigger">
            {typeof config?.stopLabel === 'string' ? config.stopLabel : t('DETENER')}
          </button>
        )}

        {phase === 'submitting' && !submissionError && (
          <p role="status" className="text-sm text-textSub">
            {t('Enviando puntuación...')}
          </p>
        )}

        {submissionError && (
          <div role="alert" className="space-y-2">
            <p className="text-sm text-red-300">{t(submissionError)}</p>
            {onRetrySubmit && (
              <button type="button" onClick={onRetrySubmit} className="t1mer-stage__trigger">
                {t('Reintentar envío')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

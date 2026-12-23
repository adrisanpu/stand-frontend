import { useCallback, useContext, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { GameStageProps } from '../../core/gameRuntime/contract'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import { DEFAULT_BASKET_CONFIG, simulateBasketShotDetailed } from './basketLogic'
import { BasketSceneController } from './basketScene'
import { VisualAssetsContext, VisualScenarioContext } from '../visualScenario'
import type { BasketStageConfig, BasketStageResult } from './basketTypes'
import './basketStage.css'

type SwipeState = { pointerId: number; x: number; y: number; at: number }

const formatRemainingSeconds = (elapsedMs: number, durationMs: number) =>
  (Math.max(0, durationMs - elapsedMs) / 1_000).toFixed(1)

export default function BasketStage({
  phase,
  paused,
  reducedMotion,
  config,
  result,
  submissionError,
  onReady,
  onStart,
  onRetrySubmit,
  onStageError,
}: GameStageProps<BasketStageConfig, BasketStageResult>) {
  const { t } = useParticipantLanguage()
  const visualScenario = useContext(VisualScenarioContext)
  const assets = useContext(VisualAssetsContext)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const sceneRef = useRef<BasketSceneController | null>(null)
  const swipeRef = useRef<SwipeState | null>(null)
  const celebrationTimerRef = useRef<number | null>(null)
  const feedbackTimerRef = useRef<number | null>(null)
  const autoStartRequestedRef = useRef(false)

  const [sceneRetryKey, setSceneRetryKey] = useState(0)
  const [sceneError, setSceneError] = useState<string | null>(null)
  const [celebrationCount, setCelebrationCount] = useState(0)
  const [celebrating, setCelebrating] = useState(false)
  const [shotFeedback, setShotFeedback] = useState<string | null>(null)

  const onReadyRef = useRef(onReady)
  const onStageErrorRef = useRef(onStageError)
  const reducedMotionRef = useRef(reducedMotion)
  const tRef = useRef(t)
  onReadyRef.current = onReady
  onStageErrorRef.current = onStageError
  reducedMotionRef.current = reducedMotion
  tRef.current = t

  const status = config.status ?? (phase === 'playing' ? 'playing' : phase === 'finished' ? 'finished' : 'ready')
  const durationMs = config.durationMs ?? DEFAULT_BASKET_CONFIG.durationMs
  const elapsedMs = config.elapsedMs ?? 0
  const shots = config.shots ?? []
  const canStart = config.canStart ?? true
  const prizeState = config.prizeState ?? 'open'
  const previewMode = Boolean(config.previewMode)
  const isPlaying = phase === 'playing' && status === 'playing'
  const errorBanner = submissionError ?? config.errorMessage ?? null

  const triggerCelebration = useCallback(() => {
    if (reducedMotionRef.current) return
    setCelebrationCount((count) => count + 1)
    setCelebrating(true)
    if (celebrationTimerRef.current !== null) window.clearTimeout(celebrationTimerRef.current)
    celebrationTimerRef.current = window.setTimeout(() => {
      setCelebrating(false)
      celebrationTimerRef.current = null
    }, 740)
  }, [])

  const showTransientFeedback = useCallback((message: string) => {
    setShotFeedback(message)
    if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current)
    feedbackTimerRef.current = window.setTimeout(() => {
      setShotFeedback(null)
      feedbackTimerRef.current = null
    }, 1_600)
  }, [])

  useEffect(() => () => {
    if (celebrationTimerRef.current !== null) window.clearTimeout(celebrationTimerRef.current)
    if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current)
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let controller: BasketSceneController | null = null
    try {
      controller = new BasketSceneController(canvas, {
        assets,
        reducedMotion: reducedMotionRef.current,
        paused,
        transparentBackground: !!visualScenario,
        onScoreCelebration: triggerCelebration,
        onContextLost: () => {
          const msg = tRef.current('Se ha perdido la escena 3D. El tiempo de tu intento sigue contando; pulsa Reintentar 3D para recuperarla.')
          setSceneError(msg)
          onStageErrorRef.current?.(new Error(msg))
        },
        onContextRestored: () => {
          setSceneError(null)
          onReadyRef.current?.()
        },
      })
      sceneRef.current = controller
      setSceneError(null)
      onReadyRef.current?.()
    } catch (reason) {
      const err = reason instanceof Error ? reason : new Error(tRef.current('No se pudo cargar la escena 3D.'))
      setSceneError(tRef.current('No se pudo cargar la escena 3D. Puedes reintentar mientras el reloj de la partida sigue activo.'))
      onStageErrorRef.current?.(err)
    }
    return () => {
      controller?.dispose()
      if (sceneRef.current === controller) sceneRef.current = null
    }
  }, [sceneRetryKey, triggerCelebration, !!visualScenario, assets])

  useEffect(() => {
    sceneRef.current?.setPaused?.(paused)
  }, [paused])

  useEffect(() => {
    if (!config.autoStart || phase !== 'ready' || paused || status !== 'ready' || !canStart
      || sceneError || !sceneRef.current || !onStart || autoStartRequestedRef.current) return
    autoStartRequestedRef.current = true
    onStart()
  }, [config.autoStart, phase, paused, status, canStart, sceneError, onStart])

  useEffect(() => {
    sceneRef.current?.setReducedMotion?.(reducedMotion)
    if (reducedMotion) setCelebrating(false)
  }, [reducedMotion])

  const simulatedShots = useMemo(
    () => shots.map((shot) => simulateBasketShotDetailed(shot)),
    [shots],
  )

  const displayedScore = useMemo(() => {
    if (status === 'finished' && result && !result.expired) {
      return result.score
    }
    return simulatedShots.filter((entry, index) =>
      entry.scored && entry.scoredAtMs !== null && elapsedMs >= shots[index].atMs + entry.scoredAtMs,
    ).length
  }, [status, result, simulatedShots, elapsedMs, shots])

  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return
    scene.setElapsedMs(elapsedMs)
    const activeIndex = shots.findIndex(
      (shot) => elapsedMs >= shot.atMs && elapsedMs < shot.atMs + DEFAULT_BASKET_CONFIG.flightMs,
    )
    if (activeIndex >= 0) {
      const shot = shots[activeIndex]
      scene.setActiveShot(shot, elapsedMs - shot.atMs, simulatedShots[activeIndex]?.scored === true)
    } else {
      scene.clearShot()
    }
  }, [elapsedMs, shots, simulatedShots, assets])

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!isPlaying || sceneError) return
    const rect = event.currentTarget.getBoundingClientRect()
    const relativeY = rect.height > 0 ? (event.clientY - rect.top) / rect.height : 1
    if (relativeY < 0.42) return
    swipeRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now() }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = swipeRef.current
    if (!start || start.pointerId !== event.pointerId) return
    swipeRef.current = null
    if (!isPlaying || sceneError || !config.onShoot) return
    const rect = event.currentTarget.getBoundingClientRect()
    const outcome = config.onShoot({
      startX: start.x,
      startY: start.y,
      endX: event.clientX,
      endY: event.clientY,
      durationMs: performance.now() - start.at,
      viewportWidth: rect.width || window.innerWidth,
      viewportHeight: rect.height || window.innerHeight,
    })
    if (!outcome.accepted && outcome.feedback) {
      showTransientFeedback(outcome.feedback)
    } else if (outcome.accepted) {
      setShotFeedback(null)
    }
  }

  const handlePointerCancel = () => {
    swipeRef.current = null
  }

  const handleRetryWebGL = () => {
    setSceneError(null)
    setSceneRetryKey((key) => key + 1)
  }

  const showControls = phase !== 'overlay_locked'

  return (
    <div
      className={`basket-stage${celebrating && !reducedMotion ? ' basket-stage--celebrating' : ''}`}
      data-stage-phase={phase}
      data-basket-status={status}
    >
      <div className="basket-stage__atmosphere" aria-hidden="true" />
      <div className="basket-stage__celebration" aria-hidden="true" />

      <div
        className="basket-stage__canvas-layer"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      >
        <canvas
          key={sceneRetryKey}
          ref={canvasRef}
          className={`basket-stage__canvas${sceneError ? ' basket-stage__canvas--hidden' : ''}`}
          aria-label={t('Escena 3D de baloncesto')}
        />
      </div>

      {showControls && (
        <header className="basket-stage__hud">
          <div className="basket-stage__stat basket-stage__stat--score">
            <span className="basket-stage__stat-label">{t('Canastas')}</span>
            <strong className="basket-stage__stat-value" data-testid="basket-score">
              {displayedScore}
            </strong>
          </div>
          <div className="basket-stage__stat">
            <span className="basket-stage__stat-label">{t('Tiempo')}</span>
            <strong className="basket-stage__stat-value" data-testid="basket-timer">
              {formatRemainingSeconds(elapsedMs, durationMs)} s
            </strong>
          </div>
        </header>
      )}

      {showControls && celebrating && !reducedMotion && (
        <div key={celebrationCount} className="basket-stage__score-pop" aria-hidden="true">
          +1
        </div>
      )}

      {showControls && sceneError && (
        <div className="basket-stage__error-overlay" role="alert">
          <p className="basket-stage__error-title">{t('Escena 3D no disponible')}</p>
          <p className="basket-stage__error-text">{sceneError}</p>
          <button
            type="button"
            className="basket-stage__retry-btn"
            onClick={handleRetryWebGL}
          >
            {t('Reintentar 3D')}
          </button>
        </div>
      )}

      {showControls && (
        <div className="basket-stage__controls">
          {status === 'ready' && (
            <>
              <p className="basket-stage__hint">
                {previewMode
                  ? t('Desliza desde el balón hacia el aro. Prueba local sin guardado.')
                  : t('Tienes 30 segundos y un único intento. Desliza desde el balón hacia el aro.')}
              </p>
              {!canStart && (
                <p role="status" className="basket-stage__alert">
                  {prizeState === 'closed'
                    ? t('La partida ya está cerrada. No se puede iniciar un intento nuevo.')
                    : t('La partida está cerrando. No se puede iniciar un intento nuevo.')}
                </p>
              )}
              {!config.autoStart && <button
                type="button"
                className="basket-stage__btn"
                disabled={!canStart || Boolean(sceneError)}
                onClick={() => onStart?.()}
              >
                {t('EMPEZAR')}
              </button>}
            </>
          )}

          {status === 'starting' && (
            <p role="status" className="basket-stage__hint">
              {t('Iniciando intento...')}
            </p>
          )}

          {status === 'start-retry' && (
            <>
              {errorBanner && <p role="alert" className="basket-stage__alert">{errorBanner}</p>}
              <button
                type="button"
                className="basket-stage__btn"
                disabled={!canStart || Boolean(sceneError)}
                onClick={() => onStart?.()}
              >
                {t('Reintentar inicio')}
              </button>
            </>
          )}

          {isPlaying && (
            <p role="status" aria-live="polite" className="basket-stage__hint">
              {shotFeedback ?? t('Desliza hacia arriba desde el balón para encestar.')}
            </p>
          )}

          {status === 'sending' && (
            <p role="status" className="basket-stage__hint">
              {t('Validando resultado...')}
            </p>
          )}

          {status === 'finish-error' && (
            <>
              {errorBanner && <p role="alert" className="basket-stage__alert">{errorBanner}</p>}
              <button
                type="button"
                className="basket-stage__btn"
                onClick={() => onRetrySubmit?.()}
              >
                {t('Reintentar envío')}
              </button>
            </>
          )}

          {status === 'blocked' && errorBanner && (
            <p role="alert" className="basket-stage__alert">{errorBanner}</p>
          )}

          {previewMode && status === 'finished' && (
            <>
              <p role="status" className="basket-stage__hint">
                {`${t('Fin de la prueba')}: ${displayedScore} ${t('Canastas').toLowerCase()}`}
              </p>
              <button
                type="button"
                className="basket-stage__btn"
                onClick={() => config.onResetPreview?.()}
              >
                {t('Jugar otra vez')}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

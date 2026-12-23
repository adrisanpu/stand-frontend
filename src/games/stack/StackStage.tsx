import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { VisualAssetsContext } from '../visualScenario'
import type { GameStageProps } from '../../core/gameRuntime/contract'
import {
  createStackSceneSession,
  DEFAULT_STACK_CONFIG,
  isStackConfig,
  type StackConfig,
  type StackSceneSession,
  type StackSnapshot,
} from './stackLogic'
import {
  createStackScene,
  type StackSceneController,
} from './stackScene'
import { STACK_BACKDROPS } from './stackVisuals'
import type { StackStageConfig, StackStageResult } from './stackTypes'
import './stackStage.css'

const INITIAL_SNAPSHOT: StackSnapshot = {
  state: 'IDLE',
  score: 0,
  perfect: false,
  placements: [],
}

export type StackStageProps = GameStageProps<StackStageConfig, StackStageResult>

export default function StackStage({
  config,
  phase,
  paused,
  reducedMotion,
  prizeOutcome,
  result,
  submissionError,
  onReady,
  onStart,
  onComplete,
  onRetrySubmit,
  onStageError,
}: StackStageProps) {
  const assets = useContext(VisualAssetsContext)
  const stackConfig: StackConfig = useMemo(
    () => (isStackConfig(config?.stackConfig) ? config.stackConfig : DEFAULT_STACK_CONFIG),
    [config?.stackConfig]
  )
  const skin = stackConfig.skin ?? 'blocks'
  const scenario = stackConfig.scenario ?? skin
  const backdropUrl = config?.backdropUrl ?? STACK_BACKDROPS[scenario]
  const labels = config?.labels
  const resetNonce = config?.resetNonce ?? 0
  const canStart = config?.canStart ?? true
  const statusMessage = config?.statusMessage ?? submissionError ?? null
  const warningMessage = config?.warningMessage ?? null
  const startLabel = config?.startLabel ?? labels?.startLabel ?? 'EMPEZAR'
  const retryLabel = config?.retryLabel ?? labels?.retryLabel ?? 'Reintentar'

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const sceneRef = useRef<StackSceneController | null>(null)
  const sessionRef = useRef<StackSceneSession>(createStackSceneSession(stackConfig))
  const completedRef = useRef(false)
  const autoStartRequestedRef = useRef(false)
  const configKeyRef = useRef(`${resetNonce}:${JSON.stringify(stackConfig)}`)

  const [snapshot, setSnapshot] = useState<StackSnapshot>(INITIAL_SNAPSHOT)
  const [sceneStatus, setSceneStatus] = useState<'loading' | 'ready' | 'lost' | 'unavailable'>('loading')
  const [scenePaused, setScenePaused] = useState(false)
  const [manualPause, setManualPause] = useState(false)
  const [webglRetryKey, setWebglRetryKey] = useState(0)

  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete
  const onStageErrorRef = useRef(onStageError)
  onStageErrorRef.current = onStageError

  useEffect(() => {
    if (!config?.autoStart || phase !== 'ready' || paused || !canStart || statusMessage
      || sceneStatus !== 'ready' || !onStart || autoStartRequestedRef.current) return
    autoStartRequestedRef.current = true
    onStart()
  }, [config?.autoStart, phase, paused, canStart, statusMessage, sceneStatus, onStart])

  // Recreate in-memory session only on explicit resetNonce or pre-play config change (e.g. skin switch in preview).
  // Never reset sessionRef during a WebGL retry so mid-attempt progress is preserved intact.
  const nextConfigKey = `${resetNonce}:${JSON.stringify(stackConfig)}`
  const [sessionEpoch, setSessionEpoch] = useState(0)
  useEffect(() => {
    if (configKeyRef.current === nextConfigKey) return
    const prevResetNonce = Number(configKeyRef.current.split(':', 1)[0])
    const isExplicitReset = prevResetNonce !== resetNonce
    const isIdleBeforePlay =
      phase !== 'playing' &&
      phase !== 'submitting' &&
      sessionRef.current.engine.snapshot.state === 'IDLE'

    if (isExplicitReset || isIdleBeforePlay) {
      configKeyRef.current = nextConfigKey
      sessionRef.current = createStackSceneSession(stackConfig)
      completedRef.current = false
      setManualPause(false)
      setSnapshot(sessionRef.current.engine.snapshot)
      setSessionEpoch((e) => e + 1)
    }
  }, [nextConfigKey, phase, resetNonce, stackConfig])

  // Mount and cleanly dispose Three.js scene. Re-attaches to sessionRef.current on "Reintentar 3D".
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let active = true
    let controller: StackSceneController | undefined
    setSceneStatus('loading')

    try {
      controller = createStackScene(canvas, {
        assets,
        config: stackConfig,
        session: sessionRef.current,
        reducedMotion,
        onContextLost: () => {
          if (!active) return
          setSceneStatus('lost')
          onStageErrorRef.current?.(new Error('Se perdió el contexto gráfico 3D de STACK.'))
        },
        onContextRestored: () => {
          if (!active) return
          setSceneStatus('ready')
        },
        onError: (cause) => {
          if (!active) return
          setSceneStatus('unavailable')
          onStageErrorRef.current?.(
            cause instanceof Error ? cause : new Error('No se pudo recuperar la escena 3D de STACK.')
          )
        },
        onUpdate: (next) => {
          if (active) setSnapshot(next)
        },
        onPauseChange: (nextPaused) => {
          if (active) setScenePaused(nextPaused)
        },
      })
      sceneRef.current = controller
      setSceneStatus('ready')
      setSnapshot(sessionRef.current.engine.snapshot)
      onReadyRef.current?.()
    } catch (cause) {
      sceneRef.current = null
      if (active) {
        setSceneStatus('unavailable')
        onStageErrorRef.current?.(
          cause instanceof Error ? cause : new Error('No se pudo cargar la escena 3D de STACK.')
        )
      }
    }

    return () => {
      active = false
      sceneRef.current = null
      controller?.dispose()
    }
    // Intentionally excludes stackConfig during active attempt so mid-play retries keep the exact session & skin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglRetryKey, sessionEpoch, skin, reducedMotion, assets])

  // Start the Three.js StackEngine when the host/controller enters 'playing' and WebGL is ready.
  useEffect(() => {
    if (phase !== 'playing' || sceneStatus !== 'ready' || !sceneRef.current) return
    if (sessionRef.current.engine.snapshot.state === 'IDLE') {
      completedRef.current = false
      sceneRef.current.start(stackConfig)
    }
  }, [phase, sceneStatus, stackConfig])

  // Synchronize external host pause + manual pause with the Three.js scene controller.
  const effectivePaused = paused || manualPause || phase === 'overlay_locked'
  useEffect(() => {
    sceneRef.current?.setPaused?.(effectivePaused)
  }, [effectivePaused, sceneStatus, assets])

  // Notify host once when the attempt reaches GAME_OVER.
  useEffect(() => {
    if (snapshot.state !== 'GAME_OVER' || completedRef.current) return
    completedRef.current = true
    onCompleteRef.current({
      score: snapshot.score,
      placements: snapshot.placements,
    })
  }, [snapshot])

  const playing = phase === 'playing' && (snapshot.state === 'PLAYING' || snapshot.state === 'PLACING')
  const canPlace =
    phase === 'playing' &&
    snapshot.state === 'PLAYING' &&
    sceneStatus === 'ready' &&
    !effectivePaused &&
    !scenePaused

  const place = useCallback(() => {
    if (canPlace) {
      sceneRef.current?.place()
    }
  }, [canPlace])

  const toggleManualPause = useCallback(() => {
    setManualPause((prev) => !prev)
  }, [])

  const retryWebGL = useCallback(() => {
    setWebglRetryKey((k) => k + 1)
  }, [])

  // Keyboard controls: Space / Enter to place block, Escape / P to pause while playing.
  useEffect(() => {
    if (phase !== 'playing') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      const isFormControl =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'A'
      if (isFormControl) return

      if (event.key === ' ' || event.code === 'Space' || event.key === 'Enter') {
        if (tag === 'BUTTON') return
        if (canPlace) {
          event.preventDefault()
          place()
        }
        return
      }
      if (event.key === 'p' || event.key === 'P' || event.key === 'Escape') {
        if (sceneStatus === 'ready') {
          event.preventDefault()
          toggleManualPause()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [phase, canPlace, place, sceneStatus, toggleManualPause])

  const displayedScore = result?.score ?? snapshot.score
  const perfectStreak = useMemo(() => {
    let streak = 0
    for (let i = snapshot.placements.length - 1; i >= 0; i--) {
      if (!snapshot.placements[i].perfect) break
      streak += 1
    }
    return streak
  }, [snapshot.placements])
  const showWebglBlocker = sceneStatus === 'lost' || sceneStatus === 'unavailable'
  const showInteractiveHud = phase !== 'overlay_locked'

  const stageClassName = [
    'stack-stage',
    `stack-stage--${scenario}`,
    reducedMotion ? 'stack-stage--reduced' : '',
    prizeOutcome === 'won' ? 'stack-stage--won' : '',
    prizeOutcome === 'pending' && phase === 'finished' ? 'stack-stage--pending' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={stageClassName}
      data-testid="stack-stage"
      data-skin={skin}
      data-scenario={scenario}
      data-phase={phase}
      data-prize-outcome={prizeOutcome}
      style={{ backgroundImage: `var(--custom-game-backdrop, url(${JSON.stringify(backdropUrl)}))` }}
    >
      <div className="stack-stage__vignette" aria-hidden="true" />

      <canvas
        key={webglRetryKey}
        ref={canvasRef}
        className="stack-stage__canvas"
        style={{ touchAction: playing ? 'none' : 'auto' }}
        aria-label={labels?.sceneAriaLabel ?? 'Escena 3D de bloques apilados'}
        onPointerDown={(event) => {
          if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return
          if (canPlace) {
            event.preventDefault()
            place()
          }
        }}
      />

      {showInteractiveHud && (
        <header className="stack-stage__hud">
          <div
            className={`stack-stage__score-pill${snapshot.perfect && playing ? ' stack-stage__score-pill--perfect' : ''}`}
            aria-live="polite"
            aria-atomic="true"
          >
            <span className="stack-stage__score-label">{labels?.blocksLabel ?? 'Bloques'}</span>
            <span
              key={displayedScore}
              className="stack-stage__score-value"
              data-testid="stack-stage-score"
            >
              {displayedScore}
            </span>
          </div>

          {playing && !showWebglBlocker && (
            <button
              type="button"
              className="stack-stage__pause-btn"
              onClick={toggleManualPause}
            >
              {manualPause ? (labels?.resumeLabel ?? 'Reanudar') : (labels?.pauseLabel ?? 'Pausar')}
            </button>
          )}
        </header>
      )}

      {snapshot.perfect && playing && !showWebglBlocker && (
        <div
          key={`perfect-${snapshot.score}`}
          className={`stack-stage__perfect${perfectStreak >= 2 ? ' stack-stage__perfect--streak' : ''}`}
          style={{ animationPlayState: effectivePaused || scenePaused ? 'paused' : 'running' }}
          role="status"
        >
          <p className="stack-stage__perfect-badge">
            {labels?.perfectLabel ?? 'PERFECT!'}
            {perfectStreak >= 2 ? ` ×${perfectStreak}` : ''}
          </p>
          <p className="stack-stage__perfect-sub">
            {labels?.perfectSubLabel ?? 'Sin perder superficie'}
          </p>
        </div>
      )}

      {showInteractiveHud && sceneStatus === 'loading' && (
        <div className="stack-stage__modal" role="status">
          <p className="stack-stage__modal-body">{labels?.loadingLabel ?? 'Cargando escena 3D...'}</p>
        </div>
      )}

      {showInteractiveHud && showWebglBlocker && (
        <div className="stack-stage__modal" role="alert" data-testid="stack-webgl-alert">
          <p className="stack-stage__modal-title">
            {sceneStatus === 'lost'
              ? (labels?.webglLostTitle ?? 'Vista 3D interrumpida')
              : (labels?.webglUnavailableTitle ?? 'Vista 3D no disponible')}
          </p>
          <p className="stack-stage__modal-body">
            {labels?.webglNoticeBody ??
              'Esta experiencia necesita WebGL 3D. Tu partida se mantiene pausada sin consumir un nuevo intento.'}
          </p>
          <button
            type="button"
            className="stack-stage__retry-btn"
            onClick={retryWebGL}
          >
            {labels?.retry3dLabel ?? 'Reintentar 3D'}
          </button>
        </div>
      )}

      {showInteractiveHud && !showWebglBlocker && (manualPause || scenePaused) && playing && (
        <div className="stack-stage__modal" role="status">
          <p className="stack-stage__modal-title">{labels?.pausedLabel ?? 'Partida pausada'}</p>
          {manualPause && (
            <button
              type="button"
              className="stack-stage__retry-btn"
              onClick={toggleManualPause}
            >
              {labels?.resumeLabel ?? 'Reanudar'}
            </button>
          )}
        </div>
      )}

      {showInteractiveHud && !showWebglBlocker && statusMessage && (phase === 'submitting' || phase === 'ready') && (
        <div className="stack-stage__modal" role="status" data-testid="stack-status-banner">
          <p className="stack-stage__modal-body">{statusMessage}</p>
          {onRetrySubmit && (
            <button
              type="button"
              className="stack-stage__retry-btn"
              onClick={onRetrySubmit}
            >
              {retryLabel}
            </button>
          )}
        </div>
      )}

      {showInteractiveHud && !showWebglBlocker && (
        <div className="stack-stage__dock">
          {warningMessage && (
            <p className="stack-stage__warning" role="alert">
              {warningMessage}
            </p>
          )}

          {phase === 'ready' && !statusMessage && (
            <>
              <p className="stack-stage__hint">
                {labels?.readyHint ?? 'Toca la pantalla, pulsa COLOCAR o usa Espacio para apilar.'}
              </p>
              {!config?.autoStart && <button
                type="button"
                className="stack-stage__action-btn"
                disabled={!canStart || sceneStatus !== 'ready'}
                onClick={() => onStart?.()}
              >
                {startLabel}
              </button>}
            </>
          )}

          {playing && (
            <>
              {canPlace && (
                <p className="stack-stage__hint">
                  {labels?.tapHint ?? 'Toca para apilar'}
                </p>
              )}
              <button
                type="button"
                className="stack-stage__action-btn"
                disabled={!canPlace}
                onClick={place}
              >
                {snapshot.state === 'PLACING'
                  ? (labels?.placingLabel ?? 'Colocando...')
                  : (labels?.placeLabel ?? 'COLOCAR')}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

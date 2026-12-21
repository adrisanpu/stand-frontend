import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { GameStageProps } from '../../core/gameRuntime/contract'
import { DriveAudioEngine } from './driveAudio'
import {
  DRIVE_DEFAULT_CONFIG,
  confirmedDistanceMeters,
  createInitialDriveState,
  stepDriveState,
} from './driveLogic'
import { createDriveScene, type DriveSceneController } from './driveScene'
import type {
  DriveStageConfig,
  DriveStageResult,
  DriveState,
  DriveSteerInput,
} from './driveTypes'
import './driveStage.css'

export type DriveStageRuntimeProps = {
  /** Called periodically during active driving so the host/controller can persist local progress. */
  onDistanceProgress?: (distanceMeters: number) => void
  /** Action label for the start CTA when phase === 'ready'. */
  startLabel?: string
  /** Optional status message shown in stage overlay (e.g. submitting/error/consumed). */
  statusMessage?: string | null
  /** Optional retry handler (e.g. retry starting or retrying finish submission). */
  onRetryAction?: () => void
  retryLabel?: string
  /** Disable starting while controller is in a non-playable or locked state. */
  canStart?: boolean
  /** Reset token: increment to return the stage to fresh initial state (used in isolated preview). */
  resetNonce?: number
}

export type DriveStageProps = GameStageProps<DriveStageConfig, DriveStageResult> & DriveStageRuntimeProps

export default function DriveStage({
  config,
  phase,
  paused,
  reducedMotion,
  prizeOutcome,
  submissionError,
  onStart,
  onComplete,
  onRetrySubmit,
  onStageError,
  onDistanceProgress: propOnDistanceProgress,
  startLabel: propStartLabel,
  statusMessage: propStatusMessage,
  onRetryAction: propOnRetryAction,
  retryLabel: propRetryLabel,
  canStart: propCanStart,
  resetNonce: propResetNonce,
}: DriveStageProps) {
  const wheelId = useId()
  const effectiveConfig: DriveStageConfig = useMemo(() => ({
    ...DRIVE_DEFAULT_CONFIG,
    ...config,
  }), [config])
  const labels = effectiveConfig.labels
  const onDistanceProgress = propOnDistanceProgress ?? effectiveConfig.onDistanceProgress
  const startLabel = propStartLabel ?? effectiveConfig.startLabel
  const statusMessage = propStatusMessage ?? effectiveConfig.statusMessage ?? submissionError ?? null
  const onRetryAction = propOnRetryAction ?? onRetrySubmit
  const retryLabel = propRetryLabel ?? effectiveConfig.retryLabel
  const canStart = propCanStart ?? effectiveConfig.canStart ?? true
  const resetNonce = propResetNonce ?? effectiveConfig.resetNonce ?? 0

  const canvasHostRef = useRef<HTMLDivElement | null>(null)
  const sceneRef = useRef<DriveSceneController | null>(null)
  const audioRef = useRef<DriveAudioEngine | null>(null)
  const stateRef = useRef<DriveState>(createInitialDriveState(effectiveConfig))
  const steerRef = useRef<{ left: boolean; right: boolean }>({ left: false, right: false })
  const finishedEmittedRef = useRef(false)
  const lastReportedDistanceRef = useRef(-1)
  const lastHudSyncRef = useRef(0)
  const idleTimeRef = useRef(0)

  const [webglStatus, setWebglStatus] = useState<'ready' | 'lost' | 'unavailable'>('ready')
  const [webglRetryKey, setWebglRetryKey] = useState(0)
  const [muted, setMuted] = useState(false)
  const [steerUi, setSteerUi] = useState<DriveSteerInput>(0)
  const [hud, setHud] = useState<{ distance: number; speedKmh: number; wheelAngle: number }>({
    distance: 0,
    speedKmh: Math.round(effectiveConfig.initialSpeed * 3.6),
    wheelAngle: 0,
  })

  const getSteerInput = (): DriveSteerInput => {
    const { left, right } = steerRef.current
    if (left && !right) return -1
    if (right && !left) return 1
    return 0
  }

  const clearSteering = useCallback(() => {
    steerRef.current.left = false
    steerRef.current.right = false
    setSteerUi(0)
  }, [])

  // Reset stage state when preview or host increments resetNonce
  useEffect(() => {
    stateRef.current = createInitialDriveState(effectiveConfig)
    finishedEmittedRef.current = false
    lastReportedDistanceRef.current = -1
    clearSteering()
    setHud({
      distance: 0,
      speedKmh: Math.round(effectiveConfig.initialSpeed * 3.6),
      wheelAngle: 0,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetNonce, effectiveConfig.courseSeed])

  // Initialize audio engine once per stage lifecycle
  useEffect(() => {
    const audio = new DriveAudioEngine()
    audioRef.current = audio
    return () => {
      audio.dispose()
      audioRef.current = null
    }
  }, [])

  useEffect(() => {
    audioRef.current?.setMuted(muted)
  }, [muted])

  // Mount & cleanly dispose Three.js WebGL scene; supports manual "Retry 3D" preserving stateRef.current
  useEffect(() => {
    const container = canvasHostRef.current
    if (!container) return
    let mounted = true
    let controller: DriveSceneController | null = null

    try {
      controller = createDriveScene(container, effectiveConfig, {
        onContextLost: () => {
          if (!mounted) return
          clearSteering()
          audioRef.current?.pauseEngine()
          setWebglStatus('lost')
          onStageError?.(new Error('Se perdió el contexto 3D de DRIVE.'))
        },
        onContextRestored: () => {
          if (!mounted) return
          setWebglStatus('ready')
        },
      })
      controller.setReducedMotion(reducedMotion)
      sceneRef.current = controller
      setWebglStatus('ready')
      controller.render(stateRef.current, idleTimeRef.current, phase === 'playing')
    } catch (cause) {
      sceneRef.current = null
      setWebglStatus('unavailable')
      onStageError?.(cause instanceof Error ? cause : new Error('No se pudo iniciar el escenario 3D de DRIVE.'))
    }

    const handleResize = () => {
      if (!container || !sceneRef.current) return
      sceneRef.current.resize(container.clientWidth, container.clientHeight)
    }

    let resizeObserver: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(handleResize)
      resizeObserver.observe(container)
    } else {
      window.addEventListener('resize', handleResize)
    }

    return () => {
      mounted = false
      resizeObserver?.disconnect()
      window.removeEventListener('resize', handleResize)
      controller?.dispose()
      if (sceneRef.current === controller) {
        sceneRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglRetryKey, effectiveConfig.courseSeed, effectiveConfig.roadHalfWidth])

  useEffect(() => {
    sceneRef.current?.setReducedMotion(reducedMotion)
  }, [reducedMotion])

  // Start / pause audio when phase or paused changes
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    if (phase === 'playing' && !paused && webglStatus === 'ready' && !stateRef.current.crashed) {
      audio.startEngine()
    } else {
      audio.pauseEngine()
    }
  }, [phase, paused, webglStatus])

  // Keyboard steering (ArrowLeft/ArrowRight and A/D) active only during playable driving
  const controlsActive = phase === 'playing' && !paused && webglStatus === 'ready'

  useEffect(() => {
    if (!controlsActive) {
      clearSteering()
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') {
        event.preventDefault()
        steerRef.current.left = true
        setSteerUi(getSteerInput())
      } else if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') {
        event.preventDefault()
        steerRef.current.right = true
        setSteerUi(getSteerInput())
      }
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') {
        steerRef.current.left = false
        setSteerUi(getSteerInput())
      } else if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') {
        steerRef.current.right = false
        setSteerUi(getSteerInput())
      }
    }
    const onBlur = () => clearSteering()

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [controlsActive, clearSteering])

  // Main requestAnimationFrame simulation & rendering loop
  useEffect(() => {
    let rafId = 0
    let prevTs = 0

    const tick = (ts: number) => {
      const dt = prevTs === 0 ? 1 / 60 : Math.min(0.05, Math.max(0, (ts - prevTs) / 1000))
      prevTs = ts

      const isBlockedByWebGL = webglStatus !== 'ready'
      const isActivePlay = phase === 'playing' && !paused && !isBlockedByWebGL

      if (!isBlockedByWebGL) {
        if (isActivePlay) {
          const prevCrashed = stateRef.current.crashed
          const nextState = stepDriveState(stateRef.current, dt, getSteerInput(), effectiveConfig)
          stateRef.current = nextState

          const meters = confirmedDistanceMeters(nextState.distance)
          if (meters !== lastReportedDistanceRef.current) {
            lastReportedDistanceRef.current = meters
            onDistanceProgress?.(meters)
          }

          if (!prevCrashed && nextState.crashed) {
            clearSteering()
            audioRef.current?.playCrash(nextState.crashReason === 'offroad' ? 'offroad' : 'collision')
            if (!finishedEmittedRef.current) {
              finishedEmittedRef.current = true
              onComplete({
                distance: meters,
                finishReason: nextState.crashReason ?? 'collision',
                durationSeconds: Number(nextState.elapsedSeconds.toFixed(2)),
              })
            }
          } else {
            audioRef.current?.updateEngine(nextState.speed, nextState.wheelAngle, !nextState.crashed)
          }
        } else if (stateRef.current.crashed && !paused) {
          // Keep stylized crash settle animation smooth while submitting/finished
          stateRef.current = stepDriveState(stateRef.current, dt, 0, effectiveConfig)
        } else if (phase !== 'playing' && !paused && !reducedMotion) {
          idleTimeRef.current += dt
        }

        sceneRef.current?.render(stateRef.current, idleTimeRef.current, phase === 'playing')
      }

      if (phase !== 'overlay_locked' && (ts - lastHudSyncRef.current > 65 || stateRef.current.crashed)) {
        lastHudSyncRef.current = ts
        const s = stateRef.current
        setHud({
          distance: confirmedDistanceMeters(s.distance),
          speedKmh: Math.round(s.speed * 3.6),
          wheelAngle: s.wheelAngle,
        })
      }

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(rafId)
    }
  }, [phase, paused, reducedMotion, webglStatus, effectiveConfig, onDistanceProgress, onComplete, clearSteering])

  const bindSteerPointer = (side: 'left' | 'right') => ({
    onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
      if (!controlsActive) return
      event.preventDefault()
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        // ignore in synthetic test environments
      }
      steerRef.current[side] = true
      setSteerUi(getSteerInput())
    },
    onPointerUp: (event: React.PointerEvent<HTMLButtonElement>) => {
      event.preventDefault()
      steerRef.current[side] = false
      setSteerUi(getSteerInput())
    },
    onPointerCancel: () => {
      steerRef.current[side] = false
      setSteerUi(getSteerInput())
    },
    onLostPointerCapture: () => {
      steerRef.current[side] = false
      setSteerUi(getSteerInput())
    },
  })

  const handleStartClick = () => {
    if (!canStart || paused || webglStatus !== 'ready') return
    stateRef.current = createInitialDriveState(effectiveConfig)
    finishedEmittedRef.current = false
    lastReportedDistanceRef.current = 0
    onStart?.()
  }

  const handleRetry3D = () => {
    setWebglRetryKey((k) => k + 1)
  }

  const wheelRotationDeg = Math.round(hud.wheelAngle * 56)
  const backdrop = effectiveConfig.backdropUrl
    ? `url("${effectiveConfig.backdropUrl}")`
    : 'var(--game-backdrop, url("/games/drive/drive-backdrop.webp"))'

  return (
    <div
      className={`drive-stage ${phase === 'overlay_locked' ? 'drive-stage--locked' : ''} ${
        prizeOutcome === 'won' ? 'drive-stage--won' : ''
      } ${reducedMotion ? 'drive-stage--reduced' : ''}`}
      data-testid="drive-stage"
      data-phase={phase}
      data-webgl={webglStatus}
      style={{
        backgroundImage: `linear-gradient(180deg, rgba(16, 10, 38, 0.25) 0%, rgba(16, 10, 38, 0.65) 100%), ${backdrop}`,
      }}
    >
      <div ref={canvasHostRef} className="drive-stage__canvas-host" aria-hidden="true" />

      {/* Top HUD visible once overlay is dismissed */}
      {phase !== 'overlay_locked' && (
        <div className="drive-stage__hud" aria-live="polite">
          <div className="drive-stage__metric">
            <span className="drive-stage__metric-label">{labels?.distanceLabel ?? 'Distancia'}</span>
            <strong className="drive-stage__metric-value" data-testid="drive-distance">
              {hud.distance} m
            </strong>
          </div>

          <div className="drive-stage__hud-right">
            <div className="drive-stage__metric drive-stage__metric--compact">
              <span className="drive-stage__metric-label">{labels?.speedLabel ?? 'Velocidad'}</span>
              <strong className="drive-stage__metric-value">{hud.speedKmh} km/h</strong>
            </div>
            <button
              type="button"
              className="drive-stage__mute-btn"
              onClick={() => setMuted((prev) => !prev)}
              aria-pressed={muted}
              aria-label={muted ? (labels?.unmuteLabel ?? 'Activar sonido') : (labels?.muteLabel ?? 'Silenciar sonido')}
              title={muted ? (labels?.unmuteLabel ?? 'Activar sonido') : (labels?.muteLabel ?? 'Silenciar sonido')}
            >
              {muted ? '🔇' : '🔊'}
            </button>
          </div>
        </div>
      )}

      {/* Ready prompt before starting the single attempt */}
      {phase === 'ready' && webglStatus === 'ready' && (
        <div className="drive-stage__center-panel">
          <p className="drive-stage__hint">
            {labels?.controlsHint ?? 'Mantén pulsado izquierda o derecha en el volante (o usa las flechas del teclado).'}
          </p>
          <button
            type="button"
            className="drive-stage__start-btn"
            onClick={handleStartClick}
            disabled={!canStart || paused}
          >
            {startLabel ?? labels?.startLabel ?? 'Arrancar'}
          </button>
        </div>
      )}

      {/* Status / submitting / retry notice */}
      {statusMessage && phase !== 'overlay_locked' && webglStatus === 'ready' && (
        <div className="drive-stage__status-banner" role="status" aria-live="polite">
          <p>{statusMessage}</p>
          {onRetryAction && (
            <button type="button" className="drive-stage__retry-btn" onClick={onRetryAction}>
              {retryLabel ?? labels?.retryLabel ?? 'Reintentar'}
            </button>
          )}
        </div>
      )}

      {/* Explicit no-2D-fallback WebGL recovery notice preserving exact paused simulation state */}
      {webglStatus !== 'ready' && phase !== 'overlay_locked' && (
        <div className="drive-stage__webgl-alert" role="alert">
          <p className="drive-stage__webgl-title">
            {webglStatus === 'lost'
              ? (labels?.webglLostTitle ?? 'Se perdió el contexto 3D')
              : (labels?.webglUnavailableTitle ?? 'Tu navegador no pudo iniciar el escenario 3D')}
          </p>
          <p className="drive-stage__webgl-body">
            {labels?.webglNoticeBody ??
              'DRIVE requiere WebGL para jugar. La partida queda en pausa y continuará desde el mismo punto al recuperar el 3D.'}
          </p>
          <button type="button" className="drive-stage__retry-btn" onClick={handleRetry3D}>
            {labels?.retry3dLabel ?? 'Reintentar 3D'}
          </button>
        </div>
      )}

      {/* Interactive visual steering wheel (hold left / right halves) */}
      {phase === 'playing' && webglStatus === 'ready' && (
        <div
          className="drive-stage__wheel-dock"
          role="group"
          aria-label={labels?.steeringGroupLabel ?? 'Volante de dirección'}
        >
          <div className="drive-stage__wheel-shell">
            <svg
              className="drive-stage__wheel-svg"
              viewBox="0 0 180 180"
              aria-hidden="true"
              style={{ transform: `rotate(${wheelRotationDeg}deg)` }}
            >
              <defs>
                <linearGradient id={`${wheelId}-rim`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#494949" />
                  <stop offset="25%" stopColor="#151515" />
                  <stop offset="68%" stopColor="#080808" />
                  <stop offset="100%" stopColor="#373737" />
                </linearGradient>
                <linearGradient id={`${wheelId}-spoke`} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#777a7b" />
                  <stop offset="45%" stopColor="#343739" />
                  <stop offset="100%" stopColor="#181a1b" />
                </linearGradient>
                <radialGradient id={`${wheelId}-hub`}>
                  <stop offset="0%" stopColor="#393939" />
                  <stop offset="80%" stopColor="#151515" />
                  <stop offset="100%" stopColor="#080808" />
                </radialGradient>
              </defs>
              <circle cx="90" cy="90" r="72" fill="none" stroke="#050505" strokeWidth="20" />
              <circle cx="90" cy="90" r="72" fill="none" stroke={`url(#${wheelId}-rim)`} strokeWidth="16" />
              <circle cx="90" cy="90" r="72" fill="none" stroke="#777" strokeOpacity="0.35" strokeWidth="1" />
              <circle cx="90" cy="90" r="62" fill="none" stroke="#aaa" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="1 4" />
              <path d="M25 79 L70 83 L77 99 L31 102 Z" fill={`url(#${wheelId}-spoke)`} stroke="#0a0a0a" strokeWidth="2" />
              <path d="M155 79 L110 83 L103 99 L149 102 Z" fill={`url(#${wheelId}-spoke)`} stroke="#0a0a0a" strokeWidth="2" />
              <path d="M78 102 L82 150 L98 150 L102 102 Z" fill={`url(#${wheelId}-spoke)`} stroke="#0a0a0a" strokeWidth="2" />
              <path d="M35 86 L65 89 M145 86 L115 89 M87 121 L88 143 M93 121 L92 143" stroke="#aaa" strokeOpacity="0.45" strokeWidth="1.5" strokeLinecap="round" />
              <circle cx="90" cy="90" r="23" fill={`url(#${wheelId}-hub)`} stroke="#070707" strokeWidth="3" />
              <circle cx="90" cy="90" r="16" fill="none" stroke="#5b5b5b" strokeWidth="1" />
              <path d="M82 92 L90 86 L98 92" fill="none" stroke="#8f8f8f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="90" cy="72" r="1.5" fill="#929292" />
              <circle cx="74" cy="99" r="1.5" fill="#929292" />
              <circle cx="106" cy="99" r="1.5" fill="#929292" />
              <path d="M84 18 L96 18" stroke="#a5a5a5" strokeWidth="2" strokeLinecap="round" />
            </svg>

            <button
              type="button"
              className={`drive-stage__steer-half drive-stage__steer-half--left ${steerUi === -1 ? 'is-pressed' : ''}`}
              aria-label={labels?.steerLeftLabel ?? 'Girar a la izquierda'}
              aria-pressed={steerUi === -1}
              {...bindSteerPointer('left')}
            >
              <span aria-hidden="true">◀</span>
            </button>
            <button
              type="button"
              className={`drive-stage__steer-half drive-stage__steer-half--right ${steerUi === 1 ? 'is-pressed' : ''}`}
              aria-label={labels?.steerRightLabel ?? 'Girar a la derecha'}
              aria-pressed={steerUi === 1}
              {...bindSteerPointer('right')}
            >
              <span aria-hidden="true">▶</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

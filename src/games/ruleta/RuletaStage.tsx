import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { VisualAssetsContext } from '../visualScenario'
import type { GameStageProps } from '../../core/gameRuntime/contract'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import { DEFAULT_RULETA_CONFIG, ruletaSegments } from './ruletaLogic'
import type { RuletaResult, RuletaSettings } from './ruletaLogic'
import { createRuletaScene } from './ruletaScene'
import type { RuletaSceneController } from './ruletaScene'
import './ruletaStage.css'

export type RuletaStageConfig = {
  ruleta: RuletaSettings
}

type SceneStatus = 'loading' | 'ready' | 'lost' | 'error'

const DRAG_THRESHOLD_PX = 24
const DRAG_PREVIEW_START_PX = 8
const MAX_DRAG_OFFSET_RAD = 0.42

/**
 * Pure decoupled RULETA stage (hybrid WebP casino backdrop + Three.js WebGL 2 wheel).
 * Never accesses publicApi, tokens, or CRM data; triggers spins exclusively via onStart
 * and animates only backend- or host-confirmed RuletaResult outcomes.
 * Intentionally omits a 2D playable fallback per product decision: WebGL 2 failures show
 * an accessible retry-3D state while preserving any confirmed result.
 */
export function RuletaStage({
  phase,
  paused,
  reducedMotion,
  theme,
  config,
  result,
  submissionError,
  onReady,
  onStart,
  onComplete,
  onRetrySubmit,
  onStageError,
}: GameStageProps<RuletaStageConfig, RuletaResult>) {
  const { language } = useParticipantLanguage()
  const assets = useContext(VisualAssetsContext)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const frameRef = useRef<HTMLDivElement | null>(null)
  const controllerRef = useRef<RuletaSceneController | null>(null)

  const onReadyRef = useRef(onReady)
  const onCompleteRef = useRef(onComplete)
  const onStageErrorRef = useRef(onStageError)
  onReadyRef.current = onReady
  onCompleteRef.current = onComplete
  onStageErrorRef.current = onStageError

  const activeResultRef = useRef<RuletaResult | null>(result)
  activeResultRef.current = result

  const [sceneStatus, setSceneStatus] = useState<SceneStatus>('loading')
  const [sceneRetryKey, setSceneRetryKey] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const lastTriggeredKeyRef = useRef<string | null>(null)
  const completedKeyRef = useRef<string | null>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    movedPx: number
  } | null>(null)

  const activeConfig = result?.configSnapshot ?? config?.ruleta ?? DEFAULT_RULETA_CONFIG
  const segments = useMemo(() => ruletaSegments(activeConfig), [activeConfig])
  const segmentsRef = useRef(segments)
  segmentsRef.current = segments
  const segmentsKey = useMemo(
    () => segments.map((segment) => `${segment.id}:${segment.label}:${segment.color ?? ''}`).join('|'),
    [segments],
  )

  const copy = useMemo(() => (language === 'en'
    ? {
        wheelLabel: 'Interactive 3D roulette wheel',
        dragHint: 'Drag the wheel or press the button to spin',
        spinningHint: 'Spinning the wheel...',
        submittingHint: 'Confirming your spin...',
        finishedHint: 'Result confirmed',
        spinButton: 'Spin the wheel',
        spinningButton: 'Spinning...',
        confirmingButton: 'Confirming...',
        webglErrorTitle: '3D view unavailable',
        webglErrorBody: 'This device could not start the 3D WebGL 2 roulette scene.',
        webglLostTitle: '3D view interrupted',
        webglLostBody: 'The graphics context was interrupted. Retry to restore the 3D wheel.',
        retry3d: 'Retry 3D',
        retrySpin: 'Try again',
        confirmedResultLabel: 'Confirmed result',
      }
    : {
        wheelLabel: 'Ruleta 3D interactiva',
        dragHint: 'Arrastra la ruleta o pulsa el botón para girar',
        spinningHint: 'Girando la ruleta...',
        submittingHint: 'Confirmando tu giro...',
        finishedHint: 'Resultado confirmado',
        spinButton: 'Girar ruleta',
        spinningButton: 'Girando...',
        confirmingButton: 'Confirmando...',
        webglErrorTitle: 'Escena 3D no disponible',
        webglErrorBody: 'Este dispositivo no ha podido iniciar la ruleta 3D con WebGL 2.',
        webglLostTitle: 'Escena 3D interrumpida',
        webglLostBody: 'Se perdió el contexto gráfico 3D. Pulsa reintentar para recuperarlo.',
        retry3d: 'Reintentar 3D',
        retrySpin: 'Reintentar giro',
        confirmedResultLabel: 'Resultado confirmado',
      }), [language])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    setSceneStatus('loading')
    let controller: RuletaSceneController | null = null
    try {
      controller = createRuletaScene(canvas, {
        assets,
        segments: segmentsRef.current,
        accent: theme.accent || theme.primary || '#FACC15',
        reducedMotion,
        onComplete: () => {
          const current = activeResultRef.current
          if (!current) return
          const key = `${current.spunAt}:${current.index}`
          completedKeyRef.current = key
          onCompleteRef.current(current)
        },
        onStatus: (status) => {
          setSceneStatus(status === 'ready' ? 'ready' : 'lost')
          if (status === 'ready') onReadyRef.current?.()
        },
        onError: (cause) => {
          setSceneStatus('error')
          onStageErrorRef.current?.(cause instanceof Error ? cause : new Error('No se pudo renderizar la ruleta 3D.'))
        },
      })
      controllerRef.current = controller
      lastTriggeredKeyRef.current = null
    } catch (cause) {
      controllerRef.current = null
      setSceneStatus('error')
      onStageErrorRef.current?.(cause instanceof Error ? cause : new Error('WebGL 2 no disponible para la ruleta 3D.'))
    }
    return () => {
      controller?.dispose()
      if (controllerRef.current === controller) controllerRef.current = null
    }
  }, [segmentsKey, theme.accent, theme.primary, reducedMotion, sceneRetryKey, assets])

  // Drive 3D scene deterministically from host-provided phase + confirmed result.
  useEffect(() => {
    const controller = controllerRef.current
    if (phase === 'playing' && result) {
      const key = `${result.spunAt}:${result.index}`
      if (sceneStatus === 'error' || sceneStatus === 'lost') {
        // Never trap a confirmed result if WebGL 2 fails mid-spin.
        if (completedKeyRef.current !== key) {
          completedKeyRef.current = key
          onCompleteRef.current(result)
        }
        return
      }
      if (!controller || sceneStatus !== 'ready') return
      if (lastTriggeredKeyRef.current === key || completedKeyRef.current === key) return
      lastTriggeredKeyRef.current = key
      controller.spin(result.index)
      return
    }
    if (phase === 'finished' && result) {
      const key = `${result.spunAt}:${result.index}`
      lastTriggeredKeyRef.current = key
      completedKeyRef.current = key
      if (controller && sceneStatus === 'ready') {
        controller.showResult(result.index)
      }
      return
    }
    if (phase === 'ready' && !result) {
      lastTriggeredKeyRef.current = null
      completedKeyRef.current = null
      if (controller && sceneStatus === 'ready') {
        controller.reset()
      }
    }
  }, [phase, result, sceneStatus, assets])

  const canInteract = phase === 'ready' && !paused && sceneStatus === 'ready'

  function triggerSpin(): void {
    if (!canInteract) return
    onStart?.()
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>): void {
    if (!canInteract) return
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      movedPx: 0,
    }
    setIsDragging(true)
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // jsdom or synthetic pointer events may not support capture.
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId || !canInteract) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    const dist = Math.hypot(dx, dy)
    drag.movedPx = Math.max(drag.movedPx, dist)
    if (dist >= DRAG_PREVIEW_START_PX && !reducedMotion) {
      const rect = frameRef.current?.getBoundingClientRect()
      const direction = rect && event.clientY > rect.top + rect.height / 2 ? -dx : dx
      const offset = Math.max(-MAX_DRAG_OFFSET_RAD, Math.min(MAX_DRAG_OFFSET_RAD, (direction / 140) * MAX_DRAG_OFFSET_RAD))
      controllerRef.current?.setDragOffset(offset)
    }
  }

  function finishDrag(event: PointerEvent<HTMLDivElement>, cancelled: boolean): void {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const finalDist = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY)
    const movedPx = Math.max(drag.movedPx, Number.isFinite(finalDist) ? finalDist : 0)
    dragRef.current = null
    setIsDragging(false)
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      // Ignore release errors when pointer capture was not active.
    }
    controllerRef.current?.setDragOffset(0)
    if (!cancelled && canInteract && movedPx >= DRAG_THRESHOLD_PX) {
      triggerSpin()
    }
  }

  const stageStyle = {
    '--ruleta-primary': theme.primary || '#FACC15',
    '--ruleta-accent': theme.accent || '#EAB308',
  } as CSSProperties

  const liveAnnouncement =
    phase === 'submitting'
      ? copy.submittingHint
      : phase === 'playing'
        ? copy.spinningHint
        : phase === 'finished' && result
          ? `${copy.confirmedResultLabel}: ${result.panel.label}`
          : ''

  const showControls = phase === 'ready' || phase === 'submitting' || phase === 'playing'
  const showWebglError = sceneStatus === 'error' || sceneStatus === 'lost'

  return (
    <div
      className={`ruleta-stage ${theme.mode === 'light' ? 'ruleta-stage--light' : ''}`}
      style={stageStyle}
      data-testid="ruleta-stage"
    >
      <div className="ruleta-stage__scrim" aria-hidden="true" />

      <header className="ruleta-stage__header">
        {(theme.clientLogoUrl || theme.gameName) && (
          <div className="ruleta-stage__brand">
            {theme.clientLogoUrl && (
              <img
                src={theme.clientLogoUrl}
                alt={theme.gameName || 'RULETA'}
                className="ruleta-stage__brand-logo"
              />
            )}
            <span className="ruleta-stage__brand-name">{theme.gameName || 'RULETA'}</span>
          </div>
        )}
      </header>

      <div className="ruleta-stage__arena">
        <div
          ref={frameRef}
          className={[
            'ruleta-stage__wheel-frame',
            canInteract ? 'ruleta-stage__wheel-frame--interactive' : '',
            isDragging ? 'ruleta-stage__wheel-frame--dragging' : '',
          ].filter(Boolean).join(' ')}
          data-testid="ruleta-wheel-frame"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(event) => finishDrag(event, false)}
          onPointerCancel={(event) => finishDrag(event, true)}
        >
          <canvas
            ref={canvasRef}
            className={`ruleta-stage__canvas ${showWebglError ? 'ruleta-stage__canvas--hidden' : ''}`}
            role="img"
            aria-label={copy.wheelLabel}
          />

          {showWebglError && (
            <div className="ruleta-stage__error-card" role="alert" data-testid="ruleta-webgl-error">
              <p className="ruleta-stage__error-title">
                {sceneStatus === 'lost' ? copy.webglLostTitle : copy.webglErrorTitle}
              </p>
              <p className="ruleta-stage__error-text">
                {sceneStatus === 'lost' ? copy.webglLostBody : copy.webglErrorBody}
              </p>
              {result && (
                <p className="ruleta-stage__error-title" data-testid="ruleta-preserved-result">
                  {copy.confirmedResultLabel}: {result.panel.label}
                </p>
              )}
              <button
                type="button"
                className="ruleta-stage__retry-btn"
                onClick={() => setSceneRetryKey((count) => count + 1)}
              >
                {copy.retry3d}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="ruleta-stage__controls">
        {submissionError && (
          <div className="ruleta-stage__alert" role="alert" data-testid="ruleta-submission-error">
            <p>{submissionError}</p>
            {onRetrySubmit && phase === 'ready' && (
              <button
                type="button"
                className="ruleta-stage__retry-btn"
                style={{ marginTop: '0.5rem' }}
                onClick={onRetrySubmit}
              >
                {copy.retrySpin}
              </button>
            )}
          </div>
        )}

        {showControls && !showWebglError && (
          <>
            <p className="ruleta-stage__hint">
              {phase === 'submitting'
                ? copy.submittingHint
                : phase === 'playing'
                  ? copy.spinningHint
                  : copy.dragHint}
            </p>
            <button
              type="button"
              className="ruleta-stage__spin-btn"
              disabled={!canInteract}
              onClick={triggerSpin}
              data-testid="ruleta-spin-button"
            >
              {phase === 'submitting'
                ? copy.confirmingButton
                : phase === 'playing'
                  ? copy.spinningButton
                  : copy.spinButton}
            </button>
          </>
        )}
      </div>

      <div className="ruleta-stage__sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>
    </div>
  )
}

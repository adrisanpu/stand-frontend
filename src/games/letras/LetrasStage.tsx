import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { VisualAssetsContext } from '../visualScenario'
import type { FormEvent } from 'react'
import type { GameStageProps } from '../../core/gameRuntime/contract'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import { createLetrasScene, type LetrasSceneController } from './letrasScene'
import {
  DEFAULT_LETRAS_ACCENT_COLOR,
  DEFAULT_LETRAS_PRIMARY_COLOR,
  normalizeHexColor,
  normalizeObjectiveWord,
  type LetrasGraphicsStatus,
  type LetrasStageConfig,
  type LetrasStageResult,
} from './letrasTypes'
import './letrasStage.css'

/**
 * Decoupled LETRAS 3D football-sticker-album stage.
 * Never accesses publicApi, tokens, or CRM data; receives sanitized word/slots/colors
 * and delegates code submission, reset, and recovery to the host/controller.
 * By explicit product decision there is no 2D fallback: WebGL errors report to the host
 * to block the experience with an accessible "Retry 3D" control until 3D recovers.
 */
export default function LetrasStage({
  phase,
  reducedMotion,
  theme,
  player,
  config,
  submissionError,
  onReady,
  onStageError,
}: GameStageProps<LetrasStageConfig, LetrasStageResult>) {
  const { language } = useParticipantLanguage()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const sceneRef = useRef<LetrasSceneController | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const onReadyRef = useRef(onReady)
  const onStageErrorRef = useRef(onStageError)
  const onWebglStatusChangeRef = useRef(config?.onWebglStatusChange)
  onReadyRef.current = onReady
  onStageErrorRef.current = onStageError
  onWebglStatusChangeRef.current = config?.onWebglStatusChange

  const [tabHidden, setTabHidden] = useState(() => (typeof document !== 'undefined' ? document.hidden : false))
  const [graphicsStatus, setGraphicsStatus] = useState<LetrasGraphicsStatus>('loading')
  const [localRetryKey, setLocalRetryKey] = useState(0)
  const [codeInput, setCodeInput] = useState('')
  const [localInputError, setLocalInputError] = useState<string | null>(null)

  const objectiveWord = normalizeObjectiveWord(config?.objectiveWord)
  const primaryColor = normalizeHexColor(config?.stageColors?.primaryColor, DEFAULT_LETRAS_PRIMARY_COLOR)
  const accentColor = normalizeHexColor(config?.stageColors?.accentColor, DEFAULT_LETRAS_ACCENT_COLOR)
  const play = config?.play ?? {
    revision: 0,
    phase: 'idle' as const,
    slots: Array.from(objectiveWord, () => null),
  }
  const ownLetter = config?.ownLetter ?? null
  const ownCode = player?.validationCode != null ? String(player.validationCode) : null
  const effectiveRetryKey = (config?.webglRetryKey ?? 0) + localRetryKey
  const assets = useContext(VisualAssetsContext)
  const interactive = phase !== 'overlay_locked' && ownLetter !== null

  const filledCount = useMemo(
    () => play.slots.filter((slot) => slot !== null).length,
    [play.slots],
  )
  const totalCount = objectiveWord.length

  const copy = useMemo(() => (language === 'en'
    ? {
        stageLabel: 'LETRAS 3D football sticker album stage',
        yourStickerLabel: 'Your sticker',
        codeLabel: 'Code',
        albumSubtitle: 'Collect the word',
        codeInputLabel: '4-digit sticker code',
        codePlaceholder: '0000',
        addSticker: 'Stick',
        adding: 'Sticking...',
        resetWord: 'Start over',
        recoverStatus: 'Check status',
        checkingStatus: 'Checking...',
        enterCodeError: 'Enter a 4-digit code.',
        progressLabel: (done: number, total: number) => `${done} of ${total} stickers`,
        ownBadge: (letter: string, code: string) => `Your sticker: ${letter} · ${code}`,
        stuckAnnouncement: (letter: string, done: number, total: number) =>
          `Sticker ${letter} added. ${done} of ${total} completed.`,
        webglUnavailableTitle: '3D view unavailable',
        webglUnavailableBody: 'This experience requires 3D WebGL to display the album. Retry 3D to continue.',
        webglLostTitle: '3D view interrupted',
        webglLostBody: 'The 3D graphics context was interrupted. Retry 3D to continue.',
        retry3d: 'Retry 3D',
      }
    : {
        stageLabel: 'Escenario 3D del álbum de cromos LETRAS',
        yourStickerLabel: 'Tu cromo',
        codeLabel: 'Código',
        albumSubtitle: 'Completa la palabra',
        codeInputLabel: 'Código de cromo (4 dígitos)',
        codePlaceholder: '0000',
        addSticker: 'Pegar',
        adding: 'Pegando...',
        resetWord: 'Volver a empezar',
        recoverStatus: 'Comprobar estado',
        checkingStatus: 'Comprobando...',
        enterCodeError: 'Introduce un código de 4 dígitos.',
        progressLabel: (done: number, total: number) => `${done} de ${total} cromos`,
        ownBadge: (letter: string, code: string) => `Tu cromo: ${letter} · ${code}`,
        stuckAnnouncement: (letter: string, done: number, total: number) =>
          `Cromo ${letter} pegado. ${done} de ${total} completados.`,
        webglUnavailableTitle: 'Vista 3D no disponible',
        webglUnavailableBody: 'Esta experiencia requiere WebGL 3D para mostrar el álbum. Reintenta el 3D para continuar.',
        webglLostTitle: 'Vista 3D interrumpida',
        webglLostBody: 'Se interrumpió el contexto gráfico 3D. Reintenta el 3D para continuar.',
        retry3d: 'Reintentar 3D',
      }), [language])

  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // Mount & lifecycle of Three.js WebGL scene
  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    setGraphicsStatus('loading')
    onWebglStatusChangeRef.current?.('loading')

    const controller = createLetrasScene({
      assets,
      canvas,
      container,
      initialState: {
        objectiveWord,
        primaryColor,
        accentColor,
        clientLogoUrl: theme.clientLogoUrl ?? null,
        ownLetter,
        ownCode,
        play,
        interactive,
        reducedMotion,
        tabHidden,
        labels: copy,
      },
      onStatus: (status, reason) => {
        setGraphicsStatus(status)
        onWebglStatusChangeRef.current?.(status, reason)
        if (status === 'ready') {
          onReadyRef.current?.()
        }
      },
      onError: (err) => {
        onStageErrorRef.current?.(err)
      },
    })

    sceneRef.current = controller
    return () => {
      sceneRef.current = null
      controller.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveRetryKey, assets])

  // Push reactive state updates into Three.js scene without recreating WebGL context
  useEffect(() => {
    sceneRef.current?.updateState({
      objectiveWord,
      primaryColor,
      accentColor,
      clientLogoUrl: theme.clientLogoUrl ?? null,
      ownLetter,
      ownCode,
      play,
      interactive,
      reducedMotion,
      tabHidden,
      labels: copy,
    })
  }, [
    objectiveWord,
    primaryColor,
    accentColor,
    theme.clientLogoUrl,
    ownLetter,
    ownCode,
    play,
    interactive,
    reducedMotion,
    tabHidden,
    copy,
  ])

  // Clear input when a sticker was successfully added or word reset
  useEffect(() => {
    if (config?.feedback?.kind === 'added' || config?.feedback?.kind === 'reset' || config?.feedback?.kind === 'finished') {
      setCodeInput('')
      setLocalInputError(null)
    }
  }, [config?.feedback])

  const showPlayDock =
    interactive
    && config?.showPlayDock !== false
    && (phase === 'playing' || phase === 'submitting')
    && play.phase !== 'finished'

  const showLocalWebglBlocker =
    !config?.hostHandlesWebglBlocker
    && (graphicsStatus === 'unavailable' || graphicsStatus === 'lost')

  const feedback = config?.feedback ?? null
  const displayFeedbackMessage =
    localInputError
    || feedback?.message
    || submissionError
    || null

  const feedbackTone = localInputError || feedback?.kind === 'error' || submissionError
    ? 'error'
    : feedback?.kind === 'added' || feedback?.kind === 'finished'
      ? 'ok'
      : 'info'

  const showRecoverButton =
    Boolean(config?.onRecoverStatus)
    && (feedback?.kind === 'ambiguous' || feedback?.kind === 'network')

  const canReset =
    Boolean(config?.onResetWord)
    && play.phase !== 'finished'
    && filledCount > 0

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setLocalInputError(null)
    const trimmed = codeInput.replace(/\D/g, '').slice(0, 4)
    if (!trimmed) {
      setLocalInputError(copy.enterCodeError)
      inputRef.current?.focus()
      return
    }
    config?.onSubmitCode?.(trimmed)
  }

  const lastStuckLetter =
    typeof play.lastStuckIndex === 'number' && play.lastStuckIndex >= 0
      ? play.slots[play.lastStuckIndex]
      : null

  return (
    <div
      ref={containerRef}
      className="letras-stage"
      data-webgl-status={graphicsStatus}
      data-letras-phase={play.phase}
      data-letras-word={objectiveWord}
      aria-label={copy.stageLabel}
    >
      <div className="letras-stage__canvas-wrap">
        <canvas
          ref={canvasRef}
          className="letras-stage__canvas"
          aria-hidden="true"
        />
      </div>

      {/* Screen-reader announcement for newly stuck stickers */}
      <div className="letras-stage__sr-only" aria-live="polite" aria-atomic="true">
        {lastStuckLetter
          ? copy.stuckAnnouncement(lastStuckLetter, filledCount, totalCount)
          : ''}
      </div>

      {showPlayDock && !showLocalWebglBlocker && (
        <div className="letras-stage__hud">
          <form onSubmit={handleSubmit} className="letras-stage__dock" noValidate>
            <div className="letras-stage__dock-header">
              <span className="letras-stage__progress-pill" data-testid="letras-progress-pill">
                {copy.progressLabel(filledCount, totalCount)}
              </span>
              {ownLetter && ownCode && (
                <span className="letras-stage__own-badge" aria-label={copy.ownBadge(ownLetter, ownCode)}>
                  <span>{ownLetter}</span>
                  <strong>{ownCode}</strong>
                </span>
              )}
            </div>

            <div className="letras-stage__form-row">
              <label htmlFor="letras-code-input" className="letras-stage__sr-only">
                {copy.codeInputLabel}
              </label>
              <input
                ref={inputRef}
                id="letras-code-input"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                value={codeInput}
                disabled={Boolean(config?.submitting)}
                onChange={(event) => {
                  setCodeInput(event.target.value.replace(/\D/g, '').slice(0, 4))
                  if (localInputError) setLocalInputError(null)
                }}
                placeholder={copy.codePlaceholder}
                aria-label={copy.codeInputLabel}
                className="letras-stage__input"
              />
              <button
                type="submit"
                disabled={Boolean(config?.submitting)}
                style={{ backgroundColor: primaryColor }}
                className="letras-stage__submit"
              >
                {config?.submitting ? copy.adding : copy.addSticker}
              </button>
            </div>

            {displayFeedbackMessage && (
              <p
                role={feedbackTone === 'error' ? 'alert' : 'status'}
                className={`letras-stage__feedback letras-stage__feedback--${feedbackTone}`}
              >
                {displayFeedbackMessage}
              </p>
            )}

            {(canReset || showRecoverButton) && (
              <div className="letras-stage__actions">
                {canReset && (
                  <button
                    type="button"
                    disabled={Boolean(config?.submitting)}
                    onClick={() => config?.onResetWord?.()}
                    className="letras-stage__secondary-btn"
                  >
                    {copy.resetWord}
                  </button>
                )}
                {showRecoverButton && (
                  <button
                    type="button"
                    disabled={Boolean(config?.recovering)}
                    onClick={() => config?.onRecoverStatus?.()}
                    className="letras-stage__secondary-btn"
                  >
                    {config?.recovering ? copy.checkingStatus : copy.recoverStatus}
                  </button>
                )}
              </div>
            )}
          </form>
        </div>
      )}

      {showLocalWebglBlocker && (
        <div
          className="letras-stage__blocker"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="letras-webgl-blocker-title"
        >
          <div className="letras-stage__blocker-card space-y-3">
            <h2 id="letras-webgl-blocker-title" className="text-lg font-bold text-[#1f1a14]">
              {graphicsStatus === 'lost' ? copy.webglLostTitle : copy.webglUnavailableTitle}
            </h2>
            <p className="text-sm leading-relaxed text-[#5c4f40]">
              {graphicsStatus === 'lost' ? copy.webglLostBody : copy.webglUnavailableBody}
            </p>
            <button
              type="button"
              onClick={() => setLocalRetryKey((n) => n + 1)}
              style={{ backgroundColor: primaryColor }}
              className="letras-stage__submit w-full"
            >
              {copy.retry3d}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

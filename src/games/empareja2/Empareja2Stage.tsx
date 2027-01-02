import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { VisualAssetsContext } from '../visualScenario'
import type { FormEvent } from 'react'
import type { GameStageProps } from '../../core/gameRuntime/contract'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import { createEmpareja2Scene, type Empareja2SceneController } from './empareja2Scene'
import type {
  Empareja2CardSide,
  Empareja2GraphicsStatus,
  Empareja2StageConfig,
  Empareja2StageResult,
} from './empareja2Types'
import Empareja2ValidationDock from './Empareja2ValidationDock'
import './empareja2Stage.css'
import PairReel from './PairReel'
import RevealFlight, { type Flight } from './RevealFlight'

/**
 * Decoupled EMPAREJA2 3D stage (minimalist ivory backdrop + Three.js WebGL 3D white cards).
 * Never accesses publicApi, tokens, or CRM data; receives sanitized catalog/assignment props
 * and delegates two-code validation & recovery to the host/controller.
 * By explicit product decision there is no 2D fallback: WebGL errors report to the host to
 * block the entire experience with an accessible "Retry 3D" control until 3D recovers.
 */
export default function Empareja2Stage({
  phase,
  reducedMotion,
  theme,
  player,
  config,
  submissionError,
  onReady,
  onStageError,
}: GameStageProps<Empareja2StageConfig, Empareja2StageResult>) {
  const { language } = useParticipantLanguage()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const storybook = config?.storybook === true
  const sceneRef = useRef<Empareja2SceneController | null>(null)
  const selfChipRef = useRef<HTMLButtonElement | null>(null)
  const partnerChipRef = useRef<HTMLButtonElement | null>(null)

  const onReadyRef = useRef(onReady)
  const onStageErrorRef = useRef(onStageError)
  const onWebglStatusChangeRef = useRef(config?.onWebglStatusChange)
  const onFocusCardChangeRef = useRef(config?.onFocusCardChange)
  onReadyRef.current = onReady
  onStageErrorRef.current = onStageError
  onWebglStatusChangeRef.current = config?.onWebglStatusChange
  onFocusCardChangeRef.current = config?.onFocusCardChange

  const [tabHidden, setTabHidden] = useState(() => (typeof document !== 'undefined' ? document.hidden : false))
  const [graphicsStatus, setGraphicsStatus] = useState<Empareja2GraphicsStatus>('loading')
  const [localRetryKey, setLocalRetryKey] = useState(0)
  const [focusedCard, setFocusedCard] = useState<Empareja2CardSide | null>(null)
  const [partnerCode, setPartnerCode] = useState('')
  const [localInputError, setLocalInputError] = useState<string | null>(null)

  const [flight, setFlight] = useState<Flight | null>(null)
  const finishFlight = useCallback(() => setFlight(null), [])
  const pending = config?.onRevealComplete && !config.assignment?.validated && phase !== 'finished'
  const showReel = pending && phase === 'playing' && Boolean(config?.assignment)
  const assignment = pending ? null : config?.assignment ?? null
  const pauseScene = tabHidden || Boolean(showReel)
  const catalogPairs = useMemo(() => config?.catalogPairs ?? [], [config?.catalogPairs])
  const effectiveRetryKey = (config?.webglRetryKey ?? 0) + localRetryKey
  const assets = useContext(VisualAssetsContext)
  const interactive = phase !== 'overlay_locked' && assignment !== null
  // Warm only the first page plus the assignment. The scene loads the next pair
  // as it rotates. Preloading a full catalog would evict pending textures from
  // its 32-image cache and restart their downloads on each load callback.
  const preloadUrls = useMemo(() => [
    ...catalogPairs.slice(0, 6).flatMap(pair => pair.characters.map(card => card?.imageUrl)),
    config?.assignment?.yourCharacter.imageUrl,
    config?.assignment?.partnerCharacter.imageUrl,
    config?.assignment?.yourCharacter.sceneUrl,
    config?.assignment?.partnerCharacter.sceneUrl,
  ].filter((url): url is string => Boolean(url)), [catalogPairs, config?.assignment])
  const catalogSettled = Boolean(config?.assignment?.validated)
    || (config?.catalogStatus !== 'idle' && config?.catalogStatus !== 'loading')
  const onAssetsReadyRef = useRef(config?.onAssetsReady)
  onAssetsReadyRef.current = config?.onAssetsReady

  const copy = useMemo(() => (language === 'en'
    ? {
        stageLabel: 'EMPAREJA2 3D cards stage',
        selfRole: 'You are',
        partnerRole: 'Find',
        previewRoleLeft: 'Character 1',
        previewRoleRight: 'Character 2',
        tapToZoom: 'Tap to enlarge',
        zoomedHint: 'Tap to close',
        loadingCharacter: 'Loading...',
        zoomCard: (name: string) => `Enlarge ${name}`,
        closeZoom: 'Close',
        yourCode: 'Your code',
        partnerCode: 'Partner code',
        unavailable: 'Unavailable',
        validateAction: 'Validate pair',
        validating: 'Validating...',
        missingCodes: 'Enter both pair codes.',
        recoverStatus: 'Check status',
        checkingStatus: 'Checking...',
        webglUnavailableTitle: '3D view unavailable',
        webglUnavailableBody: 'This experience requires 3D WebGL to display the cards. Retry 3D to continue.',
        webglLostTitle: '3D view interrupted',
        webglLostBody: 'The 3D graphics context was interrupted. Your progress is safe.',
        retry3d: 'Retry 3D',
      }
    : {
        stageLabel: 'Escenario 3D de tarjetas de EMPAREJA2',
        selfRole: 'Tú eres',
        partnerRole: 'Busca a',
        previewRoleLeft: 'Personaje 1',
        previewRoleRight: 'Personaje 2',
        tapToZoom: 'Toca para ampliar',
        zoomedHint: 'Toca para cerrar',
        loadingCharacter: 'Cargando...',
        zoomCard: (name: string) => `Ampliar ${name}`,
        closeZoom: 'Cerrar',
        yourCode: 'Tu código',
        partnerCode: 'Código de tu pareja',
        unavailable: 'No disponible',
        validateAction: 'Validar pareja',
        validating: 'Validando...',
        missingCodes: 'Introduce los dos códigos de la pareja.',
        recoverStatus: 'Comprobar estado',
        checkingStatus: 'Comprobando...',
        webglUnavailableTitle: 'Vista 3D no disponible',
        webglUnavailableBody: 'Esta experiencia requiere WebGL 3D para mostrar las tarjetas. Reintenta el 3D para continuar.',
        webglLostTitle: 'Vista 3D interrumpida',
        webglLostBody: 'Se interrumpió el contexto gráfico 3D. Tu estado confirmado se mantiene a salvo.',
        retry3d: 'Reintentar 3D',
      }), [language])

  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  const updateFocusedCard = useCallback((next: Empareja2CardSide | null) => {
    setFocusedCard((prev) => {
      if (prev === next) return prev
      onFocusCardChangeRef.current?.(next)
      return next
    })
  }, [])

  useEffect(() => {
    if (!interactive) {
      updateFocusedCard(null)
    }
  }, [interactive, updateFocusedCard])

  // Escape key closes zoomed card and restores focus to the card trigger button
  useEffect(() => {
    if (!focusedCard) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const prevSide = focusedCard
        updateFocusedCard(null)
        window.requestAnimationFrame(() => {
          if (prevSide === 'self') selfChipRef.current?.focus()
          else partnerChipRef.current?.focus()
        })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [focusedCard, updateFocusedCard])

  // Mount & lifecycle of Three.js WebGL scene
  useEffect(() => {
    const canvas = canvasRef.current
    const container = storybook ? canvas?.parentElement : containerRef.current
    if (!canvas || !container) return

    setGraphicsStatus('loading')
    onWebglStatusChangeRef.current?.('loading')

    const controller = createEmpareja2Scene({
      storybook,
      assets,
      canvas,
      container,
      initialState: {
        assignment,
        catalogPairs,
        focusedCard,
        reducedMotion,
        tabHidden: pauseScene,
        interactive,
        labels: copy,
        preloadUrls,
        catalogSettled,
      },
      onAssetsReady: () => onAssetsReadyRef.current?.(),
      onCardTap: (side) => {
        setFocusedCard((prev) => {
          const next = prev === side ? null : side
          onFocusCardChangeRef.current?.(next)
          return next
        })
      },
      onBackdropTap: () => {
        updateFocusedCard(null)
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
  }, [effectiveRetryKey, assets, storybook])

  // Push reactive state updates into existing Three.js scene without recreating WebGL context
  useEffect(() => {
    sceneRef.current?.updateState({
      assignment,
      catalogPairs,
      focusedCard,
      reducedMotion,
      tabHidden: pauseScene,
      arriving: Boolean(flight),
      interactive,
      labels: copy,
      preloadUrls,
      catalogSettled,
    })
  }, [assignment, catalogPairs, focusedCard, reducedMotion, pauseScene, flight, interactive, copy, preloadUrls, catalogSettled])

  const ownCode = player?.validationCode != null ? String(player.validationCode) : ''
  const showValidationDock =
    interactive
    && config?.showValidationDock !== false
    && (phase === 'playing' || phase === 'submitting')
    && focusedCard === null

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setLocalInputError(null)
    const trimmedPartner = partnerCode.trim()
    if (!ownCode || !trimmedPartner) {
      setLocalInputError(copy.missingCodes)
      return
    }
    config?.onSubmitPartnerCode?.(trimmedPartner)
  }

  const feedback = config?.validationFeedback ?? null
  const displayFeedbackMessage =
    localInputError
    || feedback?.message
    || submissionError
    || null

  const isFeedbackInfo = feedback?.kind === 'ambiguous' || feedback?.kind === 'already_validated'
  const showRecoverButton =
    Boolean(config?.onRecoverStatus)
    && (feedback?.kind === 'ambiguous' || feedback?.kind === 'already_validated' || feedback?.kind === 'network')

  const showLocalWebglBlocker =
    !config?.hostHandlesWebglBlocker
    && (graphicsStatus === 'unavailable' || graphicsStatus === 'lost')

  const focusedCharacter = focusedCard === 'self'
    ? assignment?.yourCharacter
    : focusedCard === 'partner'
      ? assignment?.partnerCharacter
      : null

  return (
    <div
      ref={containerRef}
      className="empareja2-stage"
      data-webgl-status={graphicsStatus}
      data-arriving={flight?.mode}
      data-assignment-state={showReel ? 'reel' : assignment ? 'assigned' : 'cycling'}
      data-expanded={focusedCard ?? undefined}
      aria-label={copy.stageLabel}
    >
      <div className="empareja2-stage__canvas-wrap">
        <canvas
          ref={canvasRef}
          className={`empareja2-stage__canvas${interactive ? ' empareja2-stage__canvas--interactive' : ''}`}
          aria-hidden="true"
        />
      </div>

      {showReel && config?.assignment && config.onRevealComplete && !showLocalWebglBlocker && (
        <PairReel assignment={config.assignment} catalog={catalogPairs} reducedMotion={reducedMotion}
          english={language === 'en'} preview={storybook} onPreviewEncounter={config.onPreviewEncounter} onComplete={launch => {
            if (launch) setFlight(launch)
            config.onRevealComplete?.()
          }} />
      )}

      {flight && <RevealFlight flight={flight} scene={sceneRef} onFinish={finishFlight} />}

      {!showReel && theme.clientLogoUrl && (
        <div className="empareja2-stage__brand">
          <img
            src={theme.clientLogoUrl}
            alt={theme.gameName || 'Logo'}
            className="empareja2-stage__brand-logo"
          />
        </div>
      )}

      {interactive && assignment && !showLocalWebglBlocker && (
        <div className="empareja2-stage__hud">
          <div className="empareja2-stage__card-actions" role="group" aria-label={copy.stageLabel}>
            <button
              ref={selfChipRef}
              type="button"
              onClick={() => updateFocusedCard(focusedCard === 'self' ? null : 'self')}
              aria-pressed={focusedCard === 'self'}
              aria-label={copy.zoomCard(assignment.yourCharacter.name)}
              className={`empareja2-stage__card-chip${focusedCard === 'self' ? ' empareja2-stage__card-chip--active' : ''}`}
            >
              <span className="empareja2-stage__card-chip-role">{copy.selfRole}</span>
              <span>{assignment.yourCharacter.name}</span>
            </button>
            <button
              ref={partnerChipRef}
              type="button"
              onClick={() => updateFocusedCard(focusedCard === 'partner' ? null : 'partner')}
              aria-pressed={focusedCard === 'partner'}
              aria-label={copy.zoomCard(assignment.partnerCharacter.name)}
              className={`empareja2-stage__card-chip${focusedCard === 'partner' ? ' empareja2-stage__card-chip--active' : ''}`}
            >
              <span className="empareja2-stage__card-chip-role">{copy.partnerRole}</span>
              <span>{assignment.partnerCharacter.name}</span>
            </button>
          </div>

          {focusedCard && focusedCharacter && (
            <div className="empareja2-stage__zoom-bar" role="dialog" aria-label={focusedCharacter.name}>
              <div className="min-w-0 text-left">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7a6d5b]">
                  {focusedCard === 'self' ? copy.selfRole : copy.partnerRole}
                </p>
                <p className="truncate text-base font-bold text-[#1f1b16]">
                  {focusedCharacter.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const prevSide = focusedCard
                  updateFocusedCard(null)
                  window.requestAnimationFrame(() => {
                    if (prevSide === 'self') selfChipRef.current?.focus()
                    else partnerChipRef.current?.focus()
                  })
                }}
                className="empareja2-stage__zoom-close"
              >
                {copy.closeZoom}
              </button>
            </div>
          )}

          {showValidationDock && (
            <Empareja2ValidationDock ownCode={ownCode} partnerCode={partnerCode} labels={copy}
              onSubmit={handleSubmit} submitting={Boolean(config?.submittingValidation)}
              onPartnerCodeChange={value => {
                setPartnerCode(value)
                if (localInputError) setLocalInputError(null)
              }}
              feedback={displayFeedbackMessage} feedbackInfo={isFeedbackInfo}
              recovering={Boolean(config?.recoveringStatus)}
              onRecover={showRecoverButton ? config?.onRecoverStatus : undefined} />
          )}
        </div>
      )}

      {showLocalWebglBlocker && (
        <div
          className="empareja2-stage__blocker"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="empareja2-webgl-blocker-title"
        >
          <div className="empareja2-stage__blocker-card space-y-3">
            <h2 id="empareja2-webgl-blocker-title" className="text-lg font-bold text-[#1f1b16]">
              {graphicsStatus === 'lost' ? copy.webglLostTitle : copy.webglUnavailableTitle}
            </h2>
            <p className="text-sm leading-relaxed text-[#655a4b]">
              {graphicsStatus === 'lost' ? copy.webglLostBody : copy.webglUnavailableBody}
            </p>
            <button
              type="button"
              onClick={() => setLocalRetryKey((n) => n + 1)}
              className="empareja2-stage__submit"
            >
              {copy.retry3d}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

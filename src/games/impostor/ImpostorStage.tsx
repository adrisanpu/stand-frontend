import { useCallback, useContext, useEffect, useId, useRef, useState } from 'react'
import { VisualAssetsContext } from '../visualScenario'
import type { GameStageProps } from '../../core/gameRuntime/contract'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import { createImpostorScene, type ImpostorSceneController } from './impostorScene'
import type {
  ImpostorGraphicsStatus,
  ImpostorStageConfig,
  ImpostorStageResult,
} from './impostorTypes'
import './impostorStage.css'

/**
 * Decoupled IMPOSTOR hybrid stage (contemporary investigation desk WebP backdrop + Three.js 3D dossier).
 * Never imports publicApi, tokens, or CRM components.
 * Privacy invariant: the dossier starts closed, auto-closes on round change or hidden tab/pause,
 * does NOT auto-close on turn change within the same round, and never mounts the word or role in DOM when closed.
 * No playable 2D fallback: WebGL failure reports to the host to block the experience with Retry 3D.
 */
export default function ImpostorStage({
  phase,
  paused,
  reducedMotion,
  theme,
  player,
  config,
  onReady,
  onStageError,
}: GameStageProps<ImpostorStageConfig, ImpostorStageResult>) {
  const { t } = useParticipantLanguage()
  const cardRegionId = useId()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const sceneRef = useRef<ImpostorSceneController | null>(null)

  const onReadyRef = useRef(onReady)
  const onStageErrorRef = useRef(onStageError)
  const onWebglStatusChangeRef = useRef(config?.onWebglStatusChange)
  onReadyRef.current = onReady
  onStageErrorRef.current = onStageError
  onWebglStatusChangeRef.current = config?.onWebglStatusChange

  const [tabHidden, setTabHidden] = useState(() => (typeof document !== 'undefined' ? document.hidden : false))
  const [graphicsStatus, setGraphicsStatus] = useState<ImpostorGraphicsStatus>('loading')
  const [localRetryKey, setLocalRetryKey] = useState(0)
  const [isOpen, setIsOpen] = useState(false)

  const roundState = config?.roundState ?? null
  const canOpenDossier = Boolean(
    phase !== 'overlay_locked'
    && !paused
    && !tabHidden
    && roundState?.validated
    && roundState?.inRound
    && roundState?.role !== null,
  )
  const effectiveOpen = canOpenDossier && isOpen
  const effectiveRetryKey = (config?.webglRetryKey ?? 0) + localRetryKey
  const assets = useContext(VisualAssetsContext)

  // Auto-close dossier when tab becomes hidden
  useEffect(() => {
    const onVisibility = () => {
      const hidden = document.hidden
      setTabHidden(hidden)
      if (hidden) setIsOpen(false)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  // Auto-close dossier when locked/paused or leaving an active round
  useEffect(() => {
    if (!canOpenDossier) {
      setIsOpen(false)
    }
  }, [canOpenDossier])

  // Auto-close dossier when round changes (NEVER when currentTurn changes within the same round)
  const roundNumber = roundState?.round ?? 0
  const prevRoundRef = useRef<number>(roundNumber)
  useEffect(() => {
    if (prevRoundRef.current !== roundNumber) {
      prevRoundRef.current = roundNumber
      setIsOpen(false)
    }
  }, [roundNumber])

  const toggleDossier = useCallback(() => {
    if (!canOpenDossier) return
    setIsOpen((prev) => !prev)
  }, [canOpenDossier])

  const toggleDossierRef = useRef(toggleDossier)
  toggleDossierRef.current = toggleDossier

  const coverLabel = t('Expediente')
  const roundBadge = roundNumber > 0 ? `${t('Ronda')} ${roundNumber}` : (theme.gameName || 'IMPOSTOR')

  // Mount and dispose Three.js scene cleanly
  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    setGraphicsStatus('loading')
    onWebglStatusChangeRef.current?.('loading')

    const controller = createImpostorScene({
      assets,
      canvas,
      container,
      initialState: {
        isOpen: false,
        interactive: false,
        isMyTurn: false,
        isVoting: false,
        isFinished: false,
        reducedMotion,
        paused,
        tabHidden,
        coverLabel,
        roundBadge,
      },
      onFolderTap: () => toggleDossierRef.current(),
      onStatus: (status, reason) => {
        setGraphicsStatus(status)
        onWebglStatusChangeRef.current?.(status, reason)
        if (status === 'ready') onReadyRef.current?.()
      },
      onError: (err) => {
        onStageErrorRef.current?.(err)
      },
    })

    if (!controller) {
      return
    }
    sceneRef.current = controller
    return () => {
      controller.dispose()
      sceneRef.current = null
    }
  }, [effectiveRetryKey, assets])

  // Synchronize scene uniforms/animations without reinitializing WebGL
  useEffect(() => {
    sceneRef.current?.updateState({
      isOpen: effectiveOpen,
      interactive: canOpenDossier,
      isMyTurn: Boolean(roundState?.phase === 'word_round' && roundState.currentTurn?.isMine),
      isVoting: roundState?.phase === 'voting',
      isFinished: roundState?.phase === 'result' || roundState?.phase === 'finished',
      reducedMotion,
      paused,
      tabHidden,
      coverLabel,
      roundBadge,
    })
  }, [
    effectiveOpen,
    canOpenDossier,
    roundState?.phase,
    roundState?.currentTurn?.isMine,
    reducedMotion,
    paused,
    tabHidden,
    coverLabel,
    roundBadge,
  ])

  const showOverlayHud = phase !== 'overlay_locked' && roundState !== null
  const isFinished = roundState?.phase === 'result' || roundState?.phase === 'finished'
  const isMyTurn = Boolean(roundState?.phase === 'word_round' && roundState.currentTurn?.isMine)

  const statusText = (() => {
    if (!roundState || !roundState.validated) return null
    if (roundState.phase === 'lobby') {
      return t('Estás en la lista. Espera a que empiece la partida.')
    }
    if (!roundState.inRound) {
      return t('La ronda ya ha empezado. Entrarás en la siguiente.')
    }
    if (roundState.phase === 'word_round' && roundState.currentTurn) {
      return roundState.currentTurn.isMine
        ? t('¡Te toca! Di una palabra en voz alta.')
        : `${t('Turno de')} ${roundState.currentTurn.name}`
    }
    if (roundState.phase === 'voting') {
      return t('Votación: di al equipo del evento quién crees que es el impostor.')
    }
    if (isFinished && roundState.winner) {
      return roundState.winner === 'crew'
        ? t('Ganan los jugadores')
        : t('Gana el impostor')
    }
    return null
  })()

  const showLocalBlocker = !config?.hostHandlesWebglBlocker
    && (graphicsStatus === 'unavailable' || graphicsStatus === 'lost')

  return (
    <div
      ref={containerRef}
      className="impostor-stage"
      data-testid="impostor-stage"
      data-dossier-open={effectiveOpen ? 'true' : 'false'}
      data-graphics-status={graphicsStatus}
    >
      <canvas
        ref={canvasRef}
        className="impostor-stage__canvas"
        aria-label={t('Escena 3D del expediente de investigación')}
      />

      {showOverlayHud && (
        <div className="impostor-stage__hud">
          <header className="impostor-stage__top">
            <span className="impostor-stage__eyebrow">
              <span>{theme.gameName || 'IMPOSTOR'}</span>
              {roundState.round > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{t('Ronda')} {roundState.round}</span>
                </>
              )}
              {player?.displayName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{player.displayName}</span>
                </>
              )}
            </span>

            {statusText && (
              <p
                role="status"
                aria-live="polite"
                className={`impostor-stage__status-pill${isMyTurn ? ' impostor-stage__status-pill--turn' : ''}`}
              >
                {statusText}
              </p>
            )}
          </header>

          <div className="impostor-stage__center">
            {!roundState.validated ? (
              <section
                aria-label={t('Tu código')}
                className="impostor-stage__validation-card space-y-2"
              >
                <p className="text-xs uppercase tracking-[0.18em] text-[#cfc5b3]">{t('Tu código')}</p>
                <p className="font-mono text-4xl font-bold tracking-[0.22em] text-[#f5efe4] tabular-nums">
                  {player?.validationCode ?? '—'}
                </p>
                <p className="text-sm leading-relaxed text-[#d9d0c1]">
                  {t('Díselo al equipo del evento para entrar en la partida.')}
                </p>
              </section>
            ) : effectiveOpen ? (
              <section
                id={cardRegionId}
                role="region"
                aria-label={t('Tarjeta del expediente')}
                className={`impostor-stage__dossier-card${reducedMotion ? ' impostor-stage__dossier-card--reduced' : ''}`}
              >
                {roundState.role === 'impostor' ? (
                  <>
                    <p className="impostor-stage__dossier-tag">{t('Rol confidencial')}</p>
                    <p className="impostor-stage__dossier-impostor">{t('Eres el impostor')}</p>
                    <p className="impostor-stage__dossier-note">
                      {t('No conoces la palabra. Disimula para que no te descubran.')}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="impostor-stage__dossier-tag">{t('Tu palabra')}</p>
                    <p className="impostor-stage__dossier-word">{roundState.word}</p>
                  </>
                )}
                {!isFinished && (
                  <p className="impostor-stage__dossier-note">
                    {t('No enseñes tu pantalla a los demás jugadores.')}
                  </p>
                )}
              </section>
            ) : null}
          </div>

          <footer className="impostor-stage__bottom">
            {canOpenDossier && (
              <>
                <button
                  type="button"
                  onClick={toggleDossier}
                  aria-expanded={effectiveOpen}
                  aria-controls={effectiveOpen ? cardRegionId : undefined}
                  className="impostor-stage__toggle-btn"
                >
                  {effectiveOpen ? t('Cerrar expediente') : t('Abrir expediente')}
                </button>
                <p className="impostor-stage__hint">
                  {effectiveOpen
                    ? t('Toca el botón o el expediente para ocultarlo.')
                    : t('Toca para consultar tu palabra o rol en privado.')}
                </p>
              </>
            )}

            {config?.refreshFailed && (
              <div role="alert" className="impostor-stage__sync-alert">
                <span>{t('No se pudo actualizar la partida. Reintentando...')}</span>
                {config.onRetrySync && (
                  <button
                    type="button"
                    onClick={config.onRetrySync}
                    disabled={config.recovering}
                    className="impostor-stage__sync-retry"
                  >
                    {config.recovering ? t('Reintentando…') : t('Reintentar')}
                  </button>
                )}
              </div>
            )}
          </footer>
        </div>
      )}

      {showLocalBlocker && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="impostor-stage__blocker"
        >
          <div className="impostor-stage__blocker-card space-y-4">
            <h2 className="text-lg font-bold">
              {t(graphicsStatus === 'lost' ? 'Vista 3D interrumpida' : 'Vista 3D no disponible')}
            </h2>
            <p className="text-sm leading-relaxed text-[#d9d0c1]">
              {t(graphicsStatus === 'lost'
                ? 'Se perdió el contexto gráfico 3D. Tu estado confirmado se mantiene a salvo; pulsa Reintentar 3D para continuar.'
                : 'Esta experiencia requiere WebGL 3D para mostrar el expediente. Pulsa Reintentar 3D para continuar.')}
            </p>
            <button
              type="button"
              onClick={() => setLocalRetryKey((value) => value + 1)}
              className="impostor-stage__toggle-btn"
            >
              {t('Reintentar 3D')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { PublicGameResponse, PublicRankingEntry } from '../../api/publicApi'
import { ParticipantLanguageSelector, useParticipantLanguage } from '../participant/participantLanguage'
import ProfileAvatar from '../widgets/ProfileAvatar'
import {
  GAME_MODULE_CONTRACT_VERSION,
  type GamePlayerSummary,
  type GameStagePhase,
  type GameStageTheme,
  type PrizeOutcome,
  type StandaloneGameModule,
} from './contract'
import './overlayHost.css'

export type OverlayMode = 'hidden' | 'modal' | 'result'

export interface OverlayGraphicsBlocker {
  title: string
  message: string
  retryLabel: string
  onRetry: () => void
}

export interface OverlayGameHostProps<TConfig = Record<string, unknown>, TResult = unknown> {
  module: StandaloneGameModule<TConfig, TResult>
  viewportRef?: React.RefObject<HTMLDivElement>
  language: string
  quizActive?: boolean
  overlayMode: OverlayMode
  stagePhase: GameStagePhase
  theme: GameStageTheme
  player: GamePlayerSummary | null
  config: TConfig
  result: TResult | null
  prizeOutcome: PrizeOutcome
  submissionError?: string | null
  onStageReady?: () => void
  onStageStart?: () => void
  onStageComplete: (result: TResult) => void
  onRetrySubmit?: () => void
  onStageError?: (error: Error) => void
  /** Rendered inside the translucent overlay card when overlayMode !== 'hidden'. */
  overlayContent?: ReactNode
  /** Optional prize stickers above the overlay card. */
  prizePromo?: ReactNode
  /** Optional minimize toggle for result overlays so users can inspect the final scene. */
  allowMinimizeResult?: boolean
  /** Scope fixed-corner chrome & viewport height inside an embedded admin phone preview frame. */
  contained?: boolean
  exiting?: boolean
  /** When set, blocks the entire host above all layers (registration, quiz, play, prizes) while preserving state. */
  graphicsBlocked?: OverlayGraphicsBlocker | null
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  )
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])
  return reduced
}

export function OverlayPreplayCard({
  player,
  gameMeta,
  showValidationCode,
  showRanking,
  hint,
  onPlay,
}: {
  player: GamePlayerSummary
  gameMeta: PublicGameResponse | null
  showValidationCode?: boolean
  showRanking?: boolean
  hint?: string
  onPlay: () => void
}) {
  const { t } = useParticipantLanguage()
  const ranking: PublicRankingEntry[] = useMemo(
    () => (showRanking && Array.isArray(gameMeta?.ranking) ? gameMeta.ranking.slice(0, 3) : []),
    [showRanking, gameMeta?.ranking],
  )

  return (
    <div className="space-y-6 text-center">
      <div className="flex flex-col items-center gap-3">
        <ProfileAvatar profilePicUrl={player.profilePicUrl} username={player.displayName} size="lg" />
        <div className="space-y-0.5">
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-textSub">{t('Jugando como')}</p>
          <h1 className="text-2xl font-bold tracking-tight truncate max-w-full">{player.displayName}</h1>
        </div>
        {showValidationCode && player.validationCode != null && (
          <div className="overlay-game-host__code-badge" aria-label={t('Tu código')}>
            <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-textSub">{t('Tu código')}</span>
            <strong className="font-mono text-lg tracking-[0.2em] text-primary">
              {String(player.validationCode)}
            </strong>
          </div>
        )}
      </div>

      {hint && (
        <p className="text-sm leading-relaxed text-textSub max-w-xs mx-auto">
          {t(hint)}
        </p>
      )}

      {ranking.length > 0 && (
        <section aria-label={t('Ranking actual')} className="overlay-game-host__ranking text-left">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-textSub pb-2">
            {t('Ranking actual')}
          </h2>
          <ol className="text-sm">
            {ranking.map((entry) => (
              <li key={entry.playerId} className="flex items-center justify-between gap-3 py-2">
                <span className="truncate flex items-center gap-2">
                  <strong className="font-mono text-xs text-primary">#{entry.rank}</strong>
                  <span>{entry.username || t('Jugador')}</span>
                </span>
                <span className="font-mono text-xs text-textSub tabular-nums">
                  {typeof entry.timer === 'number'
                    ? `${entry.timer.toFixed(3)} s`
                    : ['DRIVE', 'CROSS'].includes(gameMeta?.gameType?.toUpperCase() ?? '')
                      ? `${entry.score} m`
                      : `${entry.score}`}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <button
        type="button"
        onClick={onPlay}
        className="participant-primary-action w-full py-3.5 text-lg font-bold"
      >
        {t('Jugar')}
      </button>
    </div>
  )
}

export default function OverlayGameHost<TConfig = Record<string, unknown>, TResult = unknown>({
  module,
  viewportRef,
  language,
  quizActive = false,
  overlayMode,
  stagePhase,
  theme,
  player,
  config,
  result,
  prizeOutcome,
  submissionError,
  onStageReady,
  onStageStart,
  onStageComplete,
  onRetrySubmit,
  onStageError,
  overlayContent,
  prizePromo,
  allowMinimizeResult = false,
  contained = false,
  exiting = false,
  graphicsBlocked = null,
}: OverlayGameHostProps<TConfig, TResult>) {
  const { t } = useParticipantLanguage()
  const reducedMotion = usePrefersReducedMotion()
  const [tabHidden, setTabHidden] = useState(() => (typeof document !== 'undefined' ? document.hidden : false))
  const [resultMinimized, setResultMinimized] = useState(false)

  useEffect(() => {
    const onVisibility = () => setTabHidden(document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  useEffect(() => {
    if (overlayMode !== 'result') setResultMinimized(false)
  }, [overlayMode])

  const Stage = module.StageComponent
  const isBlocked = Boolean(graphicsBlocked)
  const overlayVisible = overlayMode !== 'hidden' && !(overlayMode === 'result' && resultMinimized)
  const effectivePhase: GameStagePhase = overlayMode === 'modal' ? 'overlay_locked' : stagePhase

  return (
    <div
      ref={viewportRef}
      lang={language}
      className={`play-shell overlay-game-host${contained ? ' overlay-game-host--contained' : ''}${isBlocked ? ' overlay-game-host--graphics-blocked' : ''} font-sans`}
      data-quiz-active={quizActive ? 'true' : undefined}
      data-overlay-mode={overlayVisible ? overlayMode : 'hidden'}
      data-overlay-theme={theme.mode}
      data-graphics-blocked={isBlocked ? 'true' : undefined}
    >
      <div
        className={`overlay-game-host__stage${overlayVisible && overlayMode === 'modal' ? ' overlay-game-host__stage--locked' : ''}`}
        aria-hidden={isBlocked || (overlayVisible && overlayMode === 'modal') ? true : undefined}
      >
        <Stage
          contractVersion={GAME_MODULE_CONTRACT_VERSION}
          phase={effectivePhase}
          paused={tabHidden || (overlayVisible && overlayMode === 'modal')}
          reducedMotion={reducedMotion}
          theme={theme}
          player={player}
          config={config}
          result={result}
          prizeOutcome={prizeOutcome}
          submissionError={submissionError}
          onReady={onStageReady}
          onStart={onStageStart}
          onComplete={onStageComplete}
          onRetrySubmit={onRetrySubmit}
          onStageError={onStageError}
        />
      </div>

      {!overlayVisible && !isBlocked && (
        <div className="fixed top-3 right-3 z-30">
          <ParticipantLanguageSelector />
        </div>
      )}

      {overlayVisible && (
        <div
          className={`overlay-game-host__layer${overlayMode === 'result' ? ' overlay-game-host__layer--result' : ''}${exiting ? ' overlay-game-host__layer--exiting' : ''}${isBlocked ? ' overlay-game-host__layer--suspended' : ''}`}
          aria-hidden={isBlocked ? true : undefined}
        >
          <div className="overlay-game-host__viewport">
            {prizePromo}
            <div className="overlay-game-host__center relative w-full">
              <ParticipantLanguageSelector />
              <div className="play-card card relative overlay-game-host__card">
                {overlayContent}
                {allowMinimizeResult && overlayMode === 'result' && (
                  <button
                    type="button"
                    onClick={() => setResultMinimized(true)}
                    className="w-full text-xs text-textSub underline pt-1"
                  >
                    {t('Ver escena')}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {allowMinimizeResult && overlayMode === 'result' && resultMinimized && !isBlocked && (
        <button
          type="button"
          onClick={() => setResultMinimized(false)}
          className="overlay-game-host__float-toggle"
        >
          {t('Ver resultado y premios')}
        </button>
      )}

      {graphicsBlocked && (
        <div
          className="overlay-game-host__graphics-blocker"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="overlay-graphics-blocker-title"
          data-testid="global-webgl-blocker"
        >
          <div className="overlay-game-host__graphics-blocker-card space-y-4">
            <h2 id="overlay-graphics-blocker-title" className="text-xl font-bold">
              {graphicsBlocked.title}
            </h2>
            <p className="text-sm leading-relaxed opacity-80">
              {graphicsBlocked.message}
            </p>
            <button
              type="button"
              onClick={graphicsBlocked.onRetry}
              className="overlay-game-host__graphics-blocker-btn"
            >
              {graphicsBlocked.retryLabel}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AudioIcon,
  PieceVectorFallback,
  StandWordmark,
} from './Duel3Brand'
import { MOVE_LABELS } from './duel3Engine'
import {
  getOrRenderPieceThumbnails,
  preloadDuel3Models,
  subscribeDuel3AssetsLoaded,
} from './duel3Models'
import { createDuel3Scene, type Duel3SceneController } from './duel3Scene'
import type { RoundWinner, RpsMove, StagePhase } from './duel3Types'

export interface Duel3StageProps {
  phase: StagePhase
  roundNumber: number
  myAlias: string
  rivalAlias: string
  myScore: number
  rivalScore: number
  targetWins: number
  opponentConfirmed: boolean
  selectedMove: RpsMove | null
  locked: boolean
  reducedMotion: boolean
  isFinal?: boolean
  clash?: {
    key: string
    myMove: RpsMove
    rivalMove: RpsMove
    winner: RoundWinner
    mySide: 'p1' | 'p2'
  } | null
  muted: boolean
  onToggleMute: () => void
  onSelectMove: (move: RpsMove) => void
  onConfirmMove: () => void
  onAdvanceAfterClash?: () => void
  onLeave?: () => void
}

const MOVES: ReadonlyArray<{ id: RpsMove; label: string }> = [
  { id: 'rock', label: 'Piedra' },
  { id: 'paper', label: 'Papel' },
  { id: 'scissors', label: 'Tijera' },
]

function ClashOutcomeIcon({ winMove }: { winMove: RpsMove }) {
  return <PieceVectorFallback move={winMove} />
}

/**
 * Decoupled 3D Duel Stage matching STAND cobalt-crystal reference screens.
 * Never imports APIs, localStorage, or player tokens.
 */
export default function Duel3Stage({
  phase,
  roundNumber,
  myAlias,
  rivalAlias,
  myScore,
  rivalScore,
  targetWins,
  opponentConfirmed,
  selectedMove,
  locked,
  reducedMotion,
  isFinal = false,
  clash = null,
  muted,
  onToggleMute,
  onSelectMove,
  onConfirmMove,
  onAdvanceAfterClash,
  onLeave,
}: Duel3StageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const controllerRef = useRef<Duel3SceneController | null>(null)
  const [webglFailed, setWebglFailed] = useState(false)
  const [selectionNonce, setSelectionNonce] = useState(0)
  const [resolvedClashKey, setResolvedClashKey] = useState<string | null>(null)
  const [thumbnails, setThumbnails] = useState<Record<RpsMove, string> | null>(() =>
    getOrRenderPieceThumbnails(),
  )

  useEffect(() => {
    const unsub = subscribeDuel3AssetsLoaded(() => {
      setThumbnails(getOrRenderPieceThumbnails())
    })
    void preloadDuel3Models()
    return unsub
  }, [])

  const handleClashResolve = useCallback((clashKey: string) => {
    setResolvedClashKey(clashKey)
  }, [])

  // Reset resolution flag whenever clash ends or changes
  useEffect(() => {
    if (phase !== 'clash' || !clash) {
      setResolvedClashKey(null)
    }
  }, [phase, clash])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctrl = createDuel3Scene(canvas, {
      onError: () => setWebglFailed(true),
      onClashResolve: handleClashResolve,
    })
    if (!ctrl) {
      setWebglFailed(true)
      return
    }
    controllerRef.current = ctrl
    return () => {
      ctrl.dispose()
      controllerRef.current = null
    }
  }, [handleClashResolve])

  useEffect(() => {
    controllerRef.current?.updateState({
      phase,
      selectedMove,
      selectionNonce,
      locked,
      reducedMotion,
      clash,
    })
  }, [phase, selectedMove, selectionNonce, locked, reducedMotion, clash])

  // Synchronize visible scoreboard with the exact moment the 3D clash resolves!
  const isClashPhase = phase === 'clash' && Boolean(clash)
  const isClashResolved = Boolean(clash && (resolvedClashKey === clash.key || webglFailed))

  const iWonCurrentClash = Boolean(
    clash &&
      ((clash.winner === 'p1' && clash.mySide === 'p1') ||
        (clash.winner === 'p2' && clash.mySide === 'p2')),
  )
  const rivalWonCurrentClash = Boolean(
    clash && clash.winner !== 'tie' && !iWonCurrentClash,
  )

  const visibleMyScore =
    isClashPhase && !isClashResolved && iWonCurrentClash
      ? Math.max(0, myScore - 1)
      : myScore
  const visibleRivalScore =
    isClashPhase && !isClashResolved && rivalWonCurrentClash
      ? Math.max(0, rivalScore - 1)
      : rivalScore

  const headline = (() => {
    if (!isClashPhase) {
      return locked ? 'Jugada confirmada' : 'Elige tu jugada'
    }
    if (!isClashResolved || !clash) {
      return 'Resolviendo duelo...'
    }
    if (clash.winner === 'tie') return '¡Empate!'
    return iWonCurrentClash ? '¡Ronda para ti!' : `Ronda para ${rivalAlias}`
  })()

  const outcomeSummary = (() => {
    if (!isClashPhase || !isClashResolved || !clash) return null
    if (clash.winner === 'tie') {
      return {
        move: clash.myMove,
        text: `${MOVE_LABELS[clash.myMove]} vs ${MOVE_LABELS[clash.rivalMove]} · Se repite`,
      }
    }
    const winMove = iWonCurrentClash ? clash.myMove : clash.rivalMove
    const verb =
      winMove === 'paper'
        ? 'Papel envuelve piedra'
        : winMove === 'scissors'
          ? 'Tijera corta papel'
          : 'Piedra aplasta tijera'
    return { move: winMove, text: verb }
  })()

  const matchWillFinish = myScore >= targetWins || rivalScore >= targetWins

  return (
    <section className="duel3-stage" aria-label="Arena de combate 3D">
      {/* Top header matching reference: centered stand. + discrete utility buttons + 3-pill scoreboard */}
      <header className="duel3-stage__topbar">
        <div className="duel3-stage__brand-row">
          <span className="duel3-stage__brand-spacer" />
          <StandWordmark />
          <div className="duel3-stage__top-actions">
            <button
              type="button"
              className="duel3-icon-btn"
              aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
              onClick={onToggleMute}
            >
              <AudioIcon muted={muted} />
            </button>
            {onLeave && !isClashPhase && (
              <button type="button" className="duel3-icon-btn" onClick={onLeave}>
                Salir
              </button>
            )}
          </div>
        </div>

        <div className="duel3-scoreboard" aria-label="Marcador">
          <span className="duel3-scoreboard__pill duel3-scoreboard__pill--name">{myAlias}</span>
          <span
            className={`duel3-scoreboard__pill duel3-scoreboard__pill--score${
              isClashResolved ? ' duel3-scoreboard__pill--pulse' : ''
            }`}
            data-testid="duel3-scoreboard-score"
          >
            {visibleMyScore} – {visibleRivalScore}
          </span>
          <span className="duel3-scoreboard__pill duel3-scoreboard__pill--name">{rivalAlias}</span>
        </div>

        <div className="duel3-stage__round-meta">
          <span>
            {isFinal ? 'Gran Final · ' : ''}
            Ronda {roundNumber} · Al mejor de {targetWins * 2 - 1}
          </span>
          {!isClashPhase && (
            <span className="duel3-stage__rival-state">
              {opponentConfirmed ? `${rivalAlias} listo` : `${rivalAlias} eligiendo`}
            </span>
          )}
        </div>

        <h1 className="duel3-stage__headline" role="status">
          {headline}
        </h1>
      </header>

      {/* Center 3D Piece / Duel Viewport */}
      <div className="duel3-stage__viewport">
        {!webglFailed ? (
          <canvas
            ref={canvasRef}
            className="duel3-stage__canvas"
            aria-label={
              selectedMove
                ? `Vista 3D de ${MOVE_LABELS[selectedMove]}`
                : 'Escenario 3D de Piedra, Papel o Tijera'
            }
          />
        ) : (
          <div className="duel3-stage__fallback" role="status">
            <div className="duel3-stage__fallback-card">
              <div className="duel3-stage__fallback-art">
                <PieceVectorFallback move={selectedMove ?? 'rock'} />
              </div>
              <p className="duel3-stage__fallback-title">
                {isClashPhase && clash
                  ? `${MOVE_LABELS[clash.myMove]} vs ${MOVE_LABELS[clash.rivalMove]}`
                  : selectedMove
                    ? MOVE_LABELS[selectedMove]
                    : 'Elige una jugada'}
              </p>
              <p className="duel3-stage__fallback-sub">Vista 2D compatible</p>
            </div>
          </div>
        )}
      </div>

      {/* Bottom controls: 3 thumbnail tiles + confirm OR clash resolution footer */}
      {!isClashPhase ? (
        <div className="duel3-stage__controls">
          <div className="duel3-choices" role="radiogroup" aria-label="Elige tu jugada">
            {MOVES.map((m) => {
              const active = selectedMove === m.id
              const thumbSrc = thumbnails?.[m.id]
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={locked}
                  className={`duel3-choice${active ? ' duel3-choice--active' : ''}`}
                  onClick={() => {
                    setSelectionNonce((n) => n + 1)
                    onSelectMove(m.id)
                  }}
                >
                  <span className="duel3-choice__thumb">
                    {thumbSrc ? (
                      <img src={thumbSrc} alt="" className="duel3-choice__img" />
                    ) : (
                      <PieceVectorFallback move={m.id} />
                    )}
                  </span>
                  <span className="duel3-choice__label">{m.label}</span>
                </button>
              )
            })}
          </div>

          <button
            type="button"
            className="duel3-cta-white"
            disabled={!selectedMove || locked}
            onClick={onConfirmMove}
          >
            {locked
              ? opponentConfirmed
                ? 'Iniciando duelo...'
                : `Esperando a ${rivalAlias}...`
              : selectedMove
                ? `Confirmar ${MOVE_LABELS[selectedMove].toLowerCase()}`
                : 'Elige una opción'}
          </button>
        </div>
      ) : (
        <div className="duel3-stage__controls duel3-stage__controls--result">
          {outcomeSummary && (
            <div className="duel3-clash-summary" role="status">
              <span className="duel3-clash-summary__icon">
                <ClashOutcomeIcon winMove={outcomeSummary.move} />
              </span>
              <span className="duel3-clash-summary__text">{outcomeSummary.text}</span>
            </div>
          )}

          {isClashResolved && onAdvanceAfterClash && (
            <button type="button" className="duel3-cta-white" onClick={onAdvanceAfterClash}>
              {matchWillFinish ? 'Ver resultado' : 'Siguiente ronda'}
            </button>
          )}
        </div>
      )}
    </section>
  )
}

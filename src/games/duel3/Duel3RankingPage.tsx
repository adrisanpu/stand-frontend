import qrcode from 'qrcode-generator'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CrossedSwordsIcon,
  CrystalAvatar,
  CrystalMedal,
  StandWordmark,
} from './Duel3Brand'
import {
  fetchRoomOverview,
  startTopTwoFinal,
  type RoomPublicOverview,
} from './duel3Adapter'
import './duel3.css'

function buildJoinQr(url: string): string {
  const qr = qrcode(0, 'M')
  qr.addData(url)
  qr.make()
  const count = qr.getModuleCount()
  const margin = 2
  const total = count + margin * 2
  let d = ''
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        d += `M${c + margin} ${r + margin}h1v1h-1z`
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><path fill="#040b1d" d="${d}"/></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function renderHearts(lives: number, maxLives: number): string {
  const full = Math.max(0, Math.min(maxLives, lives))
  return '♥'.repeat(full) + '♡'.repeat(Math.max(0, maxLives - full))
}

export default function Duel3RankingPage() {
  const [overview, setOverview] = useState<RoomPublicOverview | null>(null)
  const [finalNotice, setFinalNotice] = useState<string | null>(null)
  const [finalActive, setFinalActive] = useState<string | null>(null)

  const rowRefs = useRef<Map<string, HTMLLIElement>>(new Map())
  const prevTopsRef = useRef<Map<string, number>>(new Map())

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const next = await fetchRoomOverview()
      if (!cancelled) setOverview(next)
    }
    void load()
    const id = window.setInterval(() => void load(), 1200)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [])

  const players = overview?.leaderboard ?? []
  const orderSignature = players.map((p) => p.playerId).join(',')

  // Smooth FLIP position transition when players climb or drop in the leaderboard
  useLayoutEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const nextTops = new Map<string, number>()
    for (const p of players) {
      const el = rowRefs.current.get(p.playerId)
      if (!el) continue
      const newTop = el.getBoundingClientRect().top
      nextTops.set(p.playerId, newTop)
      const oldTop = prevTopsRef.current.get(p.playerId)
      if (!prefersReduced && oldTop !== undefined && Math.abs(oldTop - newTop) > 1) {
        const dy = oldTop - newTop
        el.style.transition = 'none'
        el.style.transform = `translateY(${dy}px)`
        requestAnimationFrame(() => {
          el.style.transition = 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)'
          el.style.transform = ''
        })
      }
    }
    prevTopsRef.current = nextTops
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderSignature])

  const joinUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/duel3` : '/duel3'
  const qrUrl = useMemo(() => buildJoinQr(joinUrl), [joinUrl])

  const handleStartFinal = async () => {
    setFinalNotice(null)
    const res = await startTopTwoFinal()
    if (res.ok) {
      setFinalActive(`${res.p1} vs ${res.p2}`)
      setFinalNotice(`Gran Final lanzada: ${res.p1} vs ${res.p2}`)
    } else {
      setFinalNotice(res.message)
    }
  }

  const latestDuel = overview?.recentFeed?.[0] ?? null

  return (
    <main className="duel3-tv-shell">
      <div className="duel3-tv-grid">
        {/* Left: Live Leaderboard + Top 2 Highlight + Latest Duel + Organizer Controls */}
        <section className="duel3-tv-main" aria-label="Clasificación de la sala">
          <header className="duel3-tv-header">
            <div className="duel3-tv-brand-wrap">
              <StandWordmark className="duel3-brand-wordmark--lg" />
              <div className="duel3-tv-subtitle">
                PIEDRA, PAPEL O TIJERA • SUPERVIVENCIA EN DIRECTO
              </div>
            </div>

            <div className="duel3-tv-live-pills">
              <span className="duel3-tv-pill">
                <strong>{players.length}</strong> jugadores
              </span>
              <span className="duel3-tv-pill">
                <strong>{overview?.activeMatchesCount ?? 0}</strong> duelos activos
              </span>
              <span className="duel3-tv-pill">
                <strong>{overview?.queueCount ?? 0}</strong> en cola
              </span>
            </div>
          </header>

          {finalActive && (
            <div className="duel3-tv-final-banner" role="status">
              <span>GRAN FINAL TOP 2 EN CURSO</span>
              <strong>{finalActive}</strong>
            </div>
          )}

          {finalNotice && !finalActive && (
            <p className="duel3-tv-notice" role="status">
              {finalNotice}
            </p>
          )}

          {/* Leaderboard List (Top 2 highlighted with crystal medals) */}
          <div className="duel3-glass-panel duel3-tv-board">
            <div className="duel3-tv-board__head">
              <h2>Clasificación</h2>
              <span>Top 2 pasa a la Gran Final</span>
            </div>

            {players.length === 0 ? (
              <div className="duel3-tv-empty">
                Aún no hay jugadores conectados. Escanea el QR de la derecha para entrar.
              </div>
            ) : (
              <ol className="duel3-tv-rank-list">
                {players.slice(0, 8).map((p, idx) => {
                  const pos = idx + 1
                  const isTop2 = pos <= 2
                  return (
                    <li
                      key={p.playerId}
                      ref={(node) => {
                        if (node) rowRefs.current.set(p.playerId, node)
                        else rowRefs.current.delete(p.playerId)
                      }}
                      className={`duel3-tv-rank-row${isTop2 ? ' duel3-tv-rank-row--top2' : ''}`}
                    >
                      <div className="duel3-tv-rank-row__left">
                        {isTop2 ? (
                          <CrystalMedal rank={pos} />
                        ) : (
                          <span className="duel3-tv-rank-num">#{pos}</span>
                        )}
                        <CrystalAvatar alias={p.alias} />
                        <div className="duel3-tv-rank-row__identity">
                          <strong>{p.alias}</strong>
                          <span className="duel3-tv-rank-row__meta">
                            <span className="duel3-hearts-inline">
                              {renderHearts(p.lives, p.maxLives)}
                            </span>
                            {' • '}
                            Racha {p.streak}
                            {p.inMatch ? (
                              <>
                                {' • '}
                                <span className="duel3-status-busy-inline">
                                  <CrossedSwordsIcon /> En duelo
                                </span>
                              </>
                            ) : null}
                          </span>
                        </div>
                      </div>

                      <div className="duel3-tv-rank-row__pts">
                        <strong>{p.points}</strong>
                        <span>PTS</span>
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </div>

          {/* Latest Duel + Organizer Controls */}
          <div className="duel3-tv-bottom-row">
            <div className="duel3-glass-panel duel3-tv-latest">
              <span className="duel3-eyebrow">ÚLTIMO DUELO</span>
              {latestDuel ? (
                <p className="duel3-tv-latest__text">
                  <strong>{latestDuel.winnerAlias}</strong> venció a{' '}
                  <strong>{latestDuel.loserAlias}</strong> ({latestDuel.winnerScore}–
                  {latestDuel.loserScore})
                  <span className="duel3-tv-latest__pts">
                    {' '}
                    • +{latestDuel.pointsAwarded} pts
                    {latestDuel.pointsStolen > 0 ? ` (${latestDuel.pointsStolen} robados)` : ''}
                  </span>
                </p>
              ) : (
                <p className="duel3-tv-latest__empty">Esperando el primer combate de la sala...</p>
              )}
            </div>

            <div className="duel3-tv-organizer">
              <button
                type="button"
                className="duel3-cta-white"
                onClick={() => void handleStartFinal()}
              >
                Lanzar Duelo Final (Top 2)
              </button>
              <Link to="/duel3" className="duel3-glass-btn">
                Abrir vista móvil
              </Link>
            </div>
          </div>
        </section>

        {/* Right: Fixed Large Cobalt Crystal QR Ticket */}
        <aside className="duel3-tv-sidebar" aria-label="Código QR de entrada">
          <div className="duel3-qr-ticket duel3-qr-ticket--tv">
            <div className="duel3-qr-ticket__notch duel3-qr-ticket__notch--left" aria-hidden="true" />
            <div className="duel3-qr-ticket__notch duel3-qr-ticket__notch--right" aria-hidden="true" />
            <div className="duel3-tv-ticket-inner">
              <span className="duel3-eyebrow">ENTRA DESDE TU MÓVIL</span>
              <h2 className="duel3-tv-qr-title">ESCANEA PARA JUGAR</h2>
              <div className="duel3-qr-white-box duel3-qr-white-box--tv">
                <img src={qrUrl} alt="QR para unirse a DUEL3" className="duel3-tv-qr" />
              </div>
              <p className="duel3-tv-url">{joinUrl}</p>
              <ol className="duel3-tv-mini-steps">
                <li>1. Escanea el QR y pon tu apodo</li>
                <li>2. Reta a alguien cara a cara o en sala</li>
                <li>3. Gana al mejor de 3 y roba el 30 %</li>
              </ol>
            </div>
          </div>
        </aside>
      </div>
    </main>
  )
}

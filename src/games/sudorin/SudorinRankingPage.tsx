import { useCallback, useEffect, useRef, useState } from 'react'
import { getCharacterById } from './characterCatalog'
import { renderCrispQrToCanvas } from './qrCanvas'
import {
  getPublicLeaderboard,
  subscribeStandUpdates,
  type RankedLeaderboardRow,
} from './standStore'
import './sudorin.css'

/**
 * 16:9 Live Big-Screen Ranking Exhibition View (`/sudorin/ranking`).
 * Section 07 strict rules:
 * - Read-only public leaderboard designed for 16:9 event screens.
 * - Shows rank (shared ties), alias, avatar thumbnail, and best distance in meters.
 * - Updates in real time (< 5 s, instant locally via BroadcastChannel + storage + polling).
 * - Keeps last known table with reconnection badge if offline; refreshes automatically on reconnect.
 * - NEVER exposes individual vouchers, prize outcomes, or personal QR codes.
 * - Entry QR points exclusively to `/sudorin` (distinct from individual voucher URLs).
 */
export default function SudorinRankingPage() {
  const [rows, setRows] = useState<RankedLeaderboardRow[]>(() => getPublicLeaderboard())
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  )
  const [lastUpdated, setLastUpdated] = useState<number>(() => Date.now())
  const entryQrRef = useRef<HTMLCanvasElement | null>(null)

  const refreshLeaderboard = useCallback(() => {
    setRows(getPublicLeaderboard())
    setLastUpdated(Date.now())
  }, [])

  useEffect(() => {
    const unsubscribe = subscribeStandUpdates(refreshLeaderboard)
    const interval = window.setInterval(() => {
      if (navigator.onLine) {
        refreshLeaderboard()
      }
    }, 2500)

    const onOnline = () => {
      setIsOnline(true)
      refreshLeaderboard()
    }
    const onOffline = () => setIsOnline(false)

    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)

    return () => {
      unsubscribe()
      window.clearInterval(interval)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [refreshLeaderboard])

  // Render entry QR pointing to the game selector (`/sudorin`), never to any voucher
  useEffect(() => {
    const canvas = entryQrRef.current
    if (!canvas) return
    const joinUrl = `${window.location.origin}/sudorin`
    renderCrispQrToCanvas({
      canvas,
      value: joinUrl,
      targetCssSize: 196,
      quietZoneModules: 4,
    })
  }, [])

  return (
    <main className="sudorin-ranking-screen" aria-label="Clasificación en directo Sudorín">
      <div className="sudorin-ranking-frame">
        <header className="sudorin-ranking-header">
          <div>
            <div className="sudorin-ranking-kicker">ATARDECER EN BARCELONA · CLASIFICACIÓN EN DIRECTO</div>
            <h1 className="sudorin-ranking-title">SUDORÍN · Cruces de Barcelona</h1>
          </div>

          <div className="sudorin-ranking-status">
            {!isOnline ? (
              <span className="sudorin-status-pill sudorin-status-pill--offline" role="status">
                Reconectando... (mostrando última tabla)
              </span>
            ) : (
              <span className="sudorin-status-pill sudorin-status-pill--live">
                EN DIRECTO · {new Date(lastUpdated).toLocaleTimeString('es-ES')}
              </span>
            )}
          </div>
        </header>

        <div className="sudorin-ranking-layout">
          <section className="sudorin-ranking-board" aria-label="Tabla de mejores distancias">
            {rows.length === 0 ? (
              <div className="sudorin-ranking-empty">
                <p>¡Escanea el QR del stand y marca la primera distancia del evento!</p>
              </div>
            ) : (
              <table className="sudorin-ranking-table">
                <thead>
                  <tr>
                    <th>Puesto</th>
                    <th>Participante</th>
                    <th>Personaje</th>
                    <th className="is-right">Mejor marca</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 12).map((row) => {
                    const char = getCharacterById(row.characterId)
                    return (
                      <tr
                        key={row.participantId}
                        className={row.rank <= 3 ? `is-top-${row.rank}` : undefined}
                      >
                        <td className="sudorin-ranking-pos">#{row.rank}</td>
                        <td className="sudorin-ranking-alias">{row.alias}</td>
                        <td>
                          <span className="sudorin-ranking-avatar">
                            <span
                              className="sudorin-roster-chip__dot"
                              style={{
                                background: `linear-gradient(135deg, ${char.accentHex} 55%, ${char.secondaryHex} 55%)`,
                              }}
                            />
                            {char.name}
                          </span>
                        </td>
                        <td className="sudorin-ranking-meters is-right">
                          {row.bestMeters} <span>m</span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </section>

          <aside className="sudorin-ranking-aside">
            <div className="sudorin-ranking-join-card">
              <h2>¡Juega desde tu móvil!</h2>
              <p>Escanea para elegir personaje, cruzar calles y girar la máquina de bolas.</p>
              <div className="sudorin-qr-box sudorin-qr-box--compact">
                <canvas ref={entryQrRef} className="sudorin-qr-canvas" aria-label="QR de entrada al juego" />
              </div>
              <div className="sudorin-ranking-join-hint">
                Los puestos solo se ven aquí en pantalla grande
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  )
}

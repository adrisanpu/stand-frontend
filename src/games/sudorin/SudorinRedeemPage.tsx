import { useCallback, useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { Link, useSearchParams } from 'react-router-dom'
import { PRIZE_CATALOG_CONFIG, type PrizeCategoryId } from './gameConfig'
import {
  createRunId,
  drawPrizeForRun,
  getAllVouchers,
  getCurrentStock,
  lookupVoucher,
  recordRunCompletion,
  redeemVoucher,
  subscribeStandUpdates,
  type PrizeVoucher,
} from './standStore'
import './sudorin.css'

/**
 * Authorized stand staff redemption screen (`/sudorin/canje`).
 * - Scans QR via device camera (jsQR) OR looks up voucher code/URL manually.
 * - Looking up / scanning NEVER consumes the voucher.
 * - Only pressing «Confirmar entrega» atomically redeems `descuento`, `chupito`, or `agua` ONCE.
 * - Includes 1-click demo generators for all 5 categories so the full flow can be verified locally.
 */
export default function SudorinRedeemPage() {
  const [params] = useSearchParams()
  const [query, setQuery] = useState(params.get('code') ?? '')
  const [selectedVoucher, setSelectedVoucher] = useState<PrizeVoucher | null>(() => {
    const initial = params.get('code')
    return initial ? lookupVoucher(initial) : null
  })
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'warn' | 'err'; text: string } | null>(null)
  const [allVouchers, setAllVouchers] = useState<PrizeVoucher[]>(() => getAllVouchers())
  const [stock, setStock] = useState(() => getCurrentStock())
  const [cameraActive, setCameraActive] = useState(false)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null)

  const refreshData = useCallback(() => {
    setAllVouchers(getAllVouchers())
    setStock(getCurrentStock())
    setSelectedVoucher((prev) => (prev ? lookupVoucher(prev.voucherId) : null))
  }, [])

  useEffect(() => {
    return subscribeStandUpdates(refreshData)
  }, [refreshData])

  const handleLookup = useCallback((rawInput: string) => {
    setFeedback(null)
    const found = lookupVoucher(rawInput)
    setSelectedVoucher(found)
    if (!found && rawInput.trim()) {
      setFeedback({ tone: 'err', text: 'No se encontró ningún vale con ese código.' })
    }
  }, [])

  const handleConfirmDelivery = () => {
    if (!selectedVoucher) return
    const result = redeemVoucher(selectedVoucher.voucherId)
    refreshData()
    if (result.ok) {
      setSelectedVoucher(result.voucher)
      setFeedback({
        tone: 'ok',
        text: `Entrega confirmada: ${result.voucher.label} (${result.voucher.shortCode}).`,
      })
    } else if (result.reason === 'already_redeemed') {
      setSelectedVoucher(result.voucher ?? selectedVoucher)
      setFeedback({
        tone: 'warn',
        text: 'Este vale ya fue entregado anteriormente. No se puede canjear dos veces.',
      })
    } else if (result.reason === 'not_redeemable') {
      setFeedback({
        tone: 'warn',
        text: 'Esta tarjeta es solo informativa (Nada / Reto) y no habilita entrega física.',
      })
    } else {
      setFeedback({ tone: 'err', text: 'Vale no encontrado.' })
    }
  }

  // Camera QR scanner (jsQR)
  useEffect(() => {
    if (!cameraActive) return
    let active = true
    let stream: MediaStream | null = null
    let rafId = 0

    const startCamera = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        })
        if (!active || !videoRef.current) return
        videoRef.current.srcObject = stream
        await videoRef.current.play()

        const scanLoop = () => {
          if (!active) return
          const video = videoRef.current
          const canvas = scanCanvasRef.current
          if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
            canvas.width = video.videoWidth
            canvas.height = video.videoHeight
            const ctx = canvas.getContext('2d')
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height)
              const code = jsQR(imgData.data, imgData.width, imgData.height)
              if (code && code.data) {
                setQuery(code.data)
                handleLookup(code.data)
                setCameraActive(false)
                return
              }
            }
          }
          rafId = window.requestAnimationFrame(scanLoop)
        }
        rafId = window.requestAnimationFrame(scanLoop)
      } catch {
        setFeedback({
          tone: 'err',
          text: 'No se pudo abrir la cámara en este dispositivo. Usa el buscador manual.',
        })
        setCameraActive(false)
      }
    }

    void startCamera()
    return () => {
      active = false
      window.cancelAnimationFrame(rafId)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [cameraActive, handleLookup])

  const handleCreateDemoVoucher = (category: PrizeCategoryId) => {
    const runId = createRunId()
    recordRunCompletion({
      runId,
      participantId: 'demo_tester',
      alias: 'Demo-Stand',
      characterId: 'sudorin',
      distanceMeters: 28,
    })
    const draw = drawPrizeForRun(runId, { demoCategory: category })
    refreshData()
    if (draw.status === 'ok') {
      setQuery(draw.voucher.shortCode)
      setSelectedVoucher(draw.voucher)
      setFeedback({
        tone: 'ok',
        text: `Vale DEMO generado (${draw.voucher.label}: ${draw.voucher.shortCode}).`,
      })
    }
  }

  return (
    <main className="sudorin-staff-shell">
      <div className="sudorin-staff-container">
        <header className="sudorin-staff-header">
          <div>
            <div className="sudorin-selector__brand">SUDORÍN · PERSONAL DEL STAND</div>
            <h1>Validación y canje de premios</h1>
          </div>
          <nav className="sudorin-staff-nav">
            <Link to="/sudorin" className="sudorin-art-btn sudorin-art-btn--secondary">
              Móvil jugador
            </Link>
            <Link to="/sudorin/ranking" className="sudorin-art-btn sudorin-art-btn--secondary">
              Ranking 16:9
            </Link>
          </nav>
        </header>

        <section className="sudorin-staff-grid">
          {/* Left column: Scanner + lookup + active voucher confirmation */}
          <div className="sudorin-staff-panel">
            <h2>1. Escanear o consultar vale</h2>
            <p className="sudorin-staff-note">
              Consultar o escanear el QR nunca consume el vale. Solo «Confirmar entrega» lo marca como entregado.
            </p>

            <form
              className="sudorin-staff-search"
              onSubmit={(e) => {
                e.preventDefault()
                handleLookup(query)
              }}
            >
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Código (SUD-XXXXXX) o URL del QR..."
                aria-label="Código o URL del vale"
              />
              <button type="submit" className="sudorin-art-btn">
                Buscar
              </button>
              <button
                type="button"
                className="sudorin-art-btn sudorin-art-btn--secondary"
                onClick={() => setCameraActive((v) => !v)}
              >
                {cameraActive ? 'Cerrar cámara' : 'Escanear QR'}
              </button>
            </form>

            {cameraActive && (
              <div className="sudorin-camera-box">
                <video ref={videoRef} playsInline muted className="sudorin-camera-video" />
                <canvas ref={scanCanvasRef} style={{ display: 'none' }} />
              </div>
            )}

            {feedback && (
              <div
                className={`sudorin-staff-feedback sudorin-staff-feedback--${feedback.tone}`}
                role="status"
              >
                {feedback.text}
              </div>
            )}

            {selectedVoucher && (
              <div className="sudorin-staff-voucher-box" data-testid="staff-voucher-detail">
                <div className="sudorin-prize-card__badges">
                  <span
                    className="sudorin-prize-card__pill"
                    style={{ background: selectedVoucher.accentHex }}
                  >
                    {selectedVoucher.label}
                  </span>
                  {selectedVoucher.isDemo && (
                    <span className="sudorin-prize-card__demo">DEMO</span>
                  )}
                  <span
                    className={
                      selectedVoucher.redeemed
                        ? 'sudorin-prize-card__redeemed'
                        : 'sudorin-prize-card__pending'
                    }
                  >
                    {!selectedVoucher.redeemable
                      ? 'SOLO INFORMATIVO'
                      : selectedVoucher.redeemed
                        ? 'YA ENTREGADO'
                        : 'PENDIENTE DE ENTREGA'}
                  </span>
                </div>

                <h3>{selectedVoucher.headline}</h3>
                <p>{selectedVoucher.instruction}</p>
                {selectedVoucher.details && <p>{selectedVoucher.details}</p>}
                <p className="sudorin-staff-code">
                  Código: <strong>{selectedVoucher.shortCode}</strong> ·{' '}
                  <Link
                    to={`/sudorin/vale/${encodeURIComponent(selectedVoucher.voucherId)}`}
                    style={{ color: '#f89158' }}
                  >
                    Ver tarjeta móvil
                  </Link>
                </p>

                {selectedVoucher.redeemed && selectedVoucher.redeemedAt && (
                  <p className="sudorin-staff-note">
                    Entregado a las {new Date(selectedVoucher.redeemedAt).toLocaleTimeString('es-ES')}.
                  </p>
                )}

                {selectedVoucher.redeemable && !selectedVoucher.redeemed && (
                  <button
                    type="button"
                    className="sudorin-cta-primary"
                    onClick={handleConfirmDelivery}
                  >
                    Confirmar entrega
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Right column: Stock, demo testing buttons, and recent vouchers */}
          <div className="sudorin-staff-panel">
            <h2>Stock local en tiempo real</h2>
            <div className="sudorin-stock-row">
              {(['descuento', 'chupito', 'agua'] as PrizeCategoryId[]).map((cat) => (
                <div key={cat} className="sudorin-stock-card">
                  <span>{PRIZE_CATALOG_CONFIG[cat].label}</span>
                  <strong>{stock[cat] ?? '∞'}</strong>
                </div>
              ))}
            </div>

            <h3 style={{ marginTop: 18 }}>Pruebas rápidas (forzar 5 categorías demo)</h3>
            <div className="sudorin-demo-buttons">
              {(Object.keys(PRIZE_CATALOG_CONFIG) as PrizeCategoryId[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className="sudorin-art-btn sudorin-art-btn--secondary"
                  onClick={() => handleCreateDemoVoucher(cat)}
                >
                  + Demo {PRIZE_CATALOG_CONFIG[cat].label}
                </button>
              ))}
            </div>

            <h3 style={{ marginTop: 18 }}>Últimos vales emitidos ({allVouchers.length})</h3>
            <ul className="sudorin-vouchers-list">
              {allVouchers.slice(0, 12).map((v) => (
                <li key={v.voucherId} className="sudorin-vouchers-list__item">
                  <div>
                    <strong>{v.label}</strong>
                    {v.isDemo && ' (DEMO)'} · <code>{v.shortCode}</code>
                    <div className="sudorin-vouchers-list__status">
                      {!v.redeemable
                        ? 'Informativo'
                        : v.redeemed
                          ? 'Entregado'
                          : 'Pendiente'}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="sudorin-art-btn"
                    onClick={() => {
                      setQuery(v.shortCode)
                      handleLookup(v.voucherId)
                    }}
                  >
                    Revisar
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </main>
  )
}

import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { renderCrispQrToCanvas } from './qrCanvas'
import { buildVoucherUrl, type PrizeVoucher } from './standStore'

interface PrizeCardProps {
  voucher: PrizeVoucher
  showPlayAgain?: boolean
  showOpenVoucherLink?: boolean
  onPlayAgain?: () => void
}

/**
 * Stationary mobile prize result card (Section 06).
 * - Displays big headline, single clear instruction, details/taunt/challenge,
 *   and a razor-sharp 240x240 px QR code on uniform white with >=4-module quiet zone.
 * - Strictly NEVER displays rank, leaderboard position, or "Has quedado...".
 */
export default function PrizeCard({
  voucher,
  showPlayAgain = true,
  showOpenVoucherLink = true,
  onPlayAgain,
}: PrizeCardProps) {
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const voucherUrl = buildVoucherUrl(voucher.voucherId)

  useEffect(() => {
    const canvas = qrCanvasRef.current
    if (!canvas) return
    renderCrispQrToCanvas({
      canvas,
      value: voucherUrl,
      targetCssSize: 240,
      quietZoneModules: 4,
    })
  }, [voucherUrl])

  return (
    <article className="sudorin-prize-card" aria-label={`Resultado: ${voucher.label}`}>
      <div className="sudorin-prize-card__badges">
        <span
          className="sudorin-prize-card__pill"
          style={{ background: voucher.accentHex }}
        >
          {voucher.label}
        </span>
        {voucher.isDemo && <span className="sudorin-prize-card__demo">VALE DEMO</span>}
        {voucher.redeemable && voucher.redeemed && (
          <span className="sudorin-prize-card__redeemed">ENTREGADO</span>
        )}
      </div>

      <h1 className="sudorin-prize-card__headline">{voucher.headline}</h1>
      <p className="sudorin-prize-card__instruction">{voucher.instruction}</p>

      {voucher.details && (
        <p className="sudorin-prize-card__details">{voucher.details}</p>
      )}

      {/* Clean, unobstructed QR code container — zero smoke, confetti, or overlapping text */}
      <div className="sudorin-qr-box" data-testid="sudorin-prize-qr">
        <canvas
          ref={qrCanvasRef}
          className="sudorin-qr-canvas"
          aria-label={`Código QR del resultado ${voucher.shortCode}`}
        />
      </div>

      <div className="sudorin-prize-card__code" data-testid="sudorin-voucher-code">
        {voucher.shortCode}
      </div>

      <div className="sudorin-prize-card__actions">
        {showOpenVoucherLink && (
          <Link
            to={`/sudorin/vale/${encodeURIComponent(voucher.voucherId)}`}
            className="sudorin-cta-secondary"
          >
            Abrir mi vale
          </Link>
        )}

        {showPlayAgain && onPlayAgain && (
          <button
            type="button"
            className="sudorin-cta-primary"
            onClick={onPlayAgain}
          >
            Otra partida
          </button>
        )}
      </div>
    </article>
  )
}

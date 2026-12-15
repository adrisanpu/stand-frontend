import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import PrizeCard from './PrizeCard'
import { lookupVoucher, subscribeStandUpdates, type PrizeVoucher } from './standStore'
import './sudorin.css'

/**
 * Individual player voucher route (`/sudorin/vale/:voucherId`).
 * Read-only: viewing or scanning NEVER consumes the voucher.
 */
export default function SudorinVoucherPage() {
  const { voucherId = '' } = useParams()
  const [voucher, setVoucher] = useState<PrizeVoucher | null>(() => lookupVoucher(voucherId))

  useEffect(() => {
    const refresh = () => setVoucher(lookupVoucher(voucherId))
    refresh()
    return subscribeStandUpdates(refresh)
  }, [voucherId])

  return (
    <main className="sudorin-viewport-shell sudorin-viewport-shell--mobile">
      <div className="sudorin-stage-frame sudorin-stage-frame--mobile">
        <div className="sudorin-prize-screen">
          {voucher ? (
            <>
              <PrizeCard
                voucher={voucher}
                showPlayAgain={false}
                showOpenVoucherLink={false}
              />
              <Link to="/sudorin" className="sudorin-cta-secondary" style={{ width: '100%' }}>
                Volver al juego
              </Link>
            </>
          ) : (
            <div className="sudorin-prize-card">
              <h1 className="sudorin-prize-card__headline">Vale no encontrado</h1>
              <p className="sudorin-prize-card__instruction">
                No existe ningún vale local con el código «{voucherId}» en este navegador.
              </p>
              <Link to="/sudorin" className="sudorin-cta-primary">
                Ir a jugar
              </Link>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}

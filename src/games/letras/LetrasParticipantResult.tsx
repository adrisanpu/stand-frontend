import type { PlayerPrize } from '../../api/publicApi'
import type { PrizeOutcome } from '../../core/gameRuntime/contract'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import type { PrizeCatalog } from '../../core/prizes'
import PrizePresentation from '../../core/widgets/PrizePresentation'
import QRCode from '../../core/widgets/QRCode'
import type { LetrasStageResult } from './letrasTypes'

const PRIZE_LABEL: Record<string, string> = {
  validation: 'Premio por validación',
  raffle: 'Premio del sorteo',
}

export interface LetrasParticipantResultProps {
  result: LetrasStageResult
  prizeOutcome: PrizeOutcome
  prizes?: PlayerPrize[]
  prizeCatalog?: PrizeCatalog
  loading?: boolean
  loadError?: boolean
  onRetryRefresh?: () => void
}

/**
 * Minimalist result card rendered inside OverlayGameHost for LETRAS.
 * Displays only server-confirmed album completion and verifiable backend prizes (no ranking or scores).
 */
export default function LetrasParticipantResult({
  result,
  prizeOutcome,
  prizes = [],
  prizeCatalog,
  loading = false,
  loadError = false,
  onRetryRefresh,
}: LetrasParticipantResultProps) {
  const { t } = useParticipantLanguage()
  const pending = prizes.filter((p) => !p.delivered)
  const delivered = prizes.filter((p) => p.delivered)

  return (
    <div className="text-center space-y-4" data-testid="letras-result-card">
      <div className="text-4xl font-bold text-emerald-500" aria-hidden="true">✓</div>
      <div className="space-y-1">
        <h2 className="text-2xl font-bold text-textMain">{t('¡Álbum completado!')}</h2>
        <p className="text-sm font-semibold tracking-[0.18em] text-textSub uppercase">
          {result.objectiveWord}
        </p>
      </div>

      {pending.length === 0 && delivered.length > 0 && (
        <p className="text-sm text-textSub">
          {t('Premio entregado. ¡Gracias por participar!')}
        </p>
      )}

      {loading && prizes.length === 0 && (
        <p className="text-sm text-textSub">{t('Cargando premios...')}</p>
      )}

      {loadError && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-red-400">
            {t('No se pudieron actualizar los premios.')}
          </p>
          {onRetryRefresh && (
            <button
              type="button"
              onClick={onRetryRefresh}
              className="text-xs underline text-primary"
            >
              {t('Comprobar estado')}
            </button>
          )}
        </div>
      )}

      {pending.map((p) => (
        <div key={p.kind} className="space-y-2">
          <p className="text-sm font-medium">{t(PRIZE_LABEL[p.kind] || p.kind)}</p>
          <PrizePresentation prize={prizeCatalog?.[p.kind]} />
          <QRCode
            data={p.token}
            size={220}
            alt={`QR ${t(PRIZE_LABEL[p.kind] || p.kind)}`}
            className="!bg-white !p-3"
          />
        </div>
      ))}

      {delivered.length > 0 && pending.length === 0 && (
        <div className="space-y-3">
          {delivered.map((prize) => (
            <PrizePresentation key={prize.kind} prize={prizeCatalog?.[prize.kind]} />
          ))}
        </div>
      )}

      {!loading && pending.length === 0 && delivered.length === 0 && (
        <>
          {prizeOutcome === 'won' && (
            <p className="text-sm font-semibold text-emerald-400">
              {t('¡Premio confirmado! Consulta abajo cómo recogerlo.')}
            </p>
          )}
          {prizeOutcome === 'lost' && (
            <p className="text-sm text-textSub">
              {t('No quedan premios disponibles para esta ronda. ¡Gracias por participar!')}
            </p>
          )}
          {prizeOutcome === 'pending' && (
            <p className="text-sm text-textSub">
              {t('Comprobando el estado de tu premio...')}
            </p>
          )}
          {prizeOutcome === 'not_applicable' && (
            <p className="text-sm text-textSub">
              {t('Palabra validada correctamente. ¡Gracias por participar!')}
            </p>
          )}
        </>
      )}
    </div>
  )
}

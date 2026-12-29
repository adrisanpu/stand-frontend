import type { PlayerPrize } from '../../api/publicApi'
import type { PrizeOutcome } from '../../core/gameRuntime/contract'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import type { PrizeCatalog } from '../../core/prizes'
import PrizePresentation from '../../core/widgets/PrizePresentation'
import QRCode from '../../core/widgets/QRCode'
import type { Empareja2StageResult } from './empareja2Types'

const PRIZE_LABEL: Record<string, string> = {
  validation: 'Premio por pareja',
  raffle: 'Premio del sorteo',
}

export interface Empareja2ParticipantResultProps {
  result: Empareja2StageResult
  prizeOutcome: PrizeOutcome
  prizes?: PlayerPrize[]
  prizeCatalog?: PrizeCatalog
  loading?: boolean
  loadError?: boolean
  onRetryRefresh?: () => void
}

/**
 * Minimalist result card rendered inside OverlayGameHost for EMPAREJA2.
 * Displays only server-confirmed pair validation and verifiable backend prizes (no ranking or scores).
 */
export default function Empareja2ParticipantResult({
  result,
  prizeOutcome,
  prizes = [],
  prizeCatalog,
  loading = false,
  loadError = false,
  onRetryRefresh,
}: Empareja2ParticipantResultProps) {
  const { t } = useParticipantLanguage()
  const pending = prizes.filter((p) => !p.delivered)
  const delivered = prizes.filter((p) => p.delivered)

  return (
    <div className="text-center space-y-3" data-testid="empareja2-result-card">
      <div className="space-y-1">
        <h2 className="flex items-center justify-center gap-2 text-2xl font-bold text-textMain">
          <span className="text-emerald-500" aria-hidden="true">✓</span>
          {t('¡Pareja válida!')}
        </h2>
        <p className="text-sm text-textSub">
          {result.yourCharacterName} &amp; {result.partnerCharacterName}
        </p>
      </div>

      {pending.length === 0 && delivered.length > 0 && (
        <p className="text-sm text-textSub">
          {t('Mirad la pantalla del evento para ver el resultado en vivo.')}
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
              {t('Pareja validada correctamente. ¡Gracias por participar!')}
            </p>
          )}
        </>
      )}
    </div>
  )
}

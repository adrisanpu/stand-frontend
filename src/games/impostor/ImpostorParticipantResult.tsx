import type { PrizeOutcome } from '../../core/gameRuntime/contract'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import type { ImpostorStageResult } from './impostorTypes'

export interface ImpostorParticipantResultProps {
  result: ImpostorStageResult
  prizeOutcome: PrizeOutcome
  eventClosed?: boolean
}

/**
 * Minimalist round result card rendered inside OverlayGameHost for IMPOSTOR.
 * Keeps round outcome strictly separated from backend-verified prize status.
 */
export default function ImpostorParticipantResult({
  result,
  prizeOutcome,
  eventClosed = false,
}: ImpostorParticipantResultProps) {
  const { t } = useParticipantLanguage()

  return (
    <div className="text-center space-y-4" data-testid="impostor-result-card">
      <div className="space-y-1">
        {result.round > 0 && (
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-textSub">
            {t('Ronda')} {result.round}
          </p>
        )}
        <h2 className="text-xl font-bold text-textMain">
          {result.winner === 'crew' ? t('Ganan los jugadores') : t('Gana el impostor')}
        </h2>
        {result.won !== null && (
          <p className="text-2xl font-bold text-primary">
            {result.won ? t('¡Has ganado!') : t('Has perdido')}
          </p>
        )}
      </div>

      {prizeOutcome === 'won' && (
        <p className="text-sm font-semibold text-emerald-400">
          {t('¡Premio confirmado! Consulta abajo cómo recogerlo.')}
        </p>
      )}
      {prizeOutcome === 'pending' && (
        <p className="text-xs text-textSub">
          {t('Ganar una ronda no garantiza premio. Los premios confirmados del evento aparecerán aquí.')}
        </p>
      )}
      {prizeOutcome === 'lost' && (
        <p className="text-xs text-textSub">
          {t('El evento ha finalizado sin premio asignado para tu participación.')}
        </p>
      )}

      {!eventClosed && (
        <p className="text-xs text-textSub">
          {t('Cuando el equipo inicie la siguiente ronda, continuarás automáticamente.')}
        </p>
      )}
    </div>
  )
}

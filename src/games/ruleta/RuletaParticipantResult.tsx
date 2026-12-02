import type { PrizeOutcome } from '../../core/gameRuntime/contract'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import type { RuletaResult } from './ruletaLogic'

type RuletaParticipantResultProps = {
  result: RuletaResult
  prizeOutcome: PrizeOutcome
}

/**
 * Minimal result summary displayed inside OverlayGameHost after a confirmed RULETA spin.
 * Shows only backend-verified outcome states (never local prize deductions) and no ranking.
 */
export default function RuletaParticipantResult({ result, prizeOutcome }: RuletaParticipantResultProps) {
  const { t } = useParticipantLanguage()
  const swatchColor = result.panel.color || '#B91C1C'

  return (
    <div className="space-y-4 text-center" data-testid="ruleta-result-card">
      <p className="text-xs font-semibold uppercase tracking-widest text-textSub">
        {t('Tu resultado')}
      </p>
      <div className="mx-auto inline-flex items-center gap-3 rounded-2xl border border-white/15 bg-white/5 px-5 py-3">
        <span
          className="h-4 w-4 shrink-0 rounded-full border border-white/40"
          style={{ backgroundColor: swatchColor }}
          aria-hidden="true"
        />
        <span className="text-2xl font-extrabold text-textMain">{result.panel.label}</span>
      </div>

      {prizeOutcome === 'won' && (
        <p className="text-sm font-semibold text-emerald-300">
          {t('¡Premio confirmado! Consulta abajo cómo recogerlo.')}
        </p>
      )}
      {prizeOutcome === 'lost' && (
        <p className="text-sm text-textSub">
          {t('Esta vez no ha tocado premio. ¡Gracias por participar!')}
        </p>
      )}
      {prizeOutcome === 'pending' && (
        <p className="text-sm text-amber-200">
          {t('Comprobando el estado de tu premio...')}
        </p>
      )}
      {prizeOutcome === 'not_applicable' && (
        <p className="text-sm text-textSub">
          {t('¡Giro completado! Gracias por participar.')}
        </p>
      )}
    </div>
  )
}

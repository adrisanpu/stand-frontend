import type { PublicRankingEntry } from '../../api/publicApi'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import ScoreResultView from '../../core/participant/ScoreResultView'

type Props = {
  displayName: string
  profilePicUrl?: string | null
  score: number
  rank?: number | null
  provisional?: boolean
  ranking?: PublicRankingEntry[]
  expired?: boolean
}

export default function BasketParticipantResult({
  displayName,
  profilePicUrl,
  score,
  rank,
  ranking, provisional,
  expired = false,
}: Props) {
  const { t } = useParticipantLanguage()

  return (
    <ScoreResultView
      title={expired ? t('Intento caducado') : t('¡Fin de la partida!')}
      displayName={displayName}
      profilePicUrl={profilePicUrl}
      rank={expired ? null : rank}
      ranking={ranking} provisional={provisional}
      playerScore={expired ? null : score}
      notice={
        expired
          ? t('El tiempo de envío de tu intento caducó en el servidor. No se puede iniciar otro intento.')
          : t('Tu puntuación ya está validada en el ranking. Solo un intento por participante.')
      }
    >
      {expired ? (
        <div className="space-y-1">
          <p className="text-sm text-textSub">
            {t('Tu intento ya se consumió y no pudo confirmarse antes del límite del servidor.')}
          </p>
        </div>
      ) : (
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-[0.16em] text-textSub">{t('Canastas')}</p>
          <p className="text-5xl font-black tabular-nums text-primary" data-testid="basket-final-score">
            {score}
          </p>
        </div>
      )}
    </ScoreResultView>
  )
}

import type { PublicRankingEntry } from '../../api/publicApi'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import ScoreResultView from '../../core/participant/ScoreResultView'

type Props = {
  displayName: string
  profilePicUrl?: string | null
  score: number | null
  rank?: number | null
  provisional?: boolean
  ranking?: PublicRankingEntry[]
  excluded?: boolean
  blocked?: boolean
  submitting?: boolean
  errorMessage?: string | null
  storageWarning?: string | null
  canRetryFinish?: boolean
  onRetryFinish?: () => void
}

export default function StackParticipantResult({
  displayName,
  profilePicUrl,
  score,
  rank,
  ranking, provisional,
  excluded = false,
  blocked = false,
  submitting = false,
  errorMessage,
  storageWarning,
  canRetryFinish = false,
  onRetryFinish,
}: Props) {
  const { t } = useParticipantLanguage()

  const noScore = excluded || blocked || score == null

  const title = excluded
    ? t('Intento cerrado')
    : blocked
    ? t('Intento ya utilizado')
    : t('Fin de la partida')

  const notice = excluded
    ? t('Tu intento quedó sin terminar al cerrar el juego. No tiene puntuación ni premios.')
    : blocked
    ? t('Tu intento no está disponible. Si ya empezó, recargar esta página no permite otra partida.')
    : submitting
    ? t('Validando y guardando resultado...')
    : t('Resultado validado y guardado en el ranking. Tu único intento ya se ha utilizado.')

  return (
    <div className="space-y-3">
      <ScoreResultView
        title={title}
        displayName={displayName}
        profilePicUrl={profilePicUrl}
        rank={noScore ? null : rank}
        ranking={ranking} provisional={provisional}
        playerScore={noScore ? null : score}
        notice={notice}
      >
        {noScore ? (
          <div className="space-y-1">
            <p className="text-sm text-textSub">
              {excluded
                ? t('No es posible iniciar un segundo intento.')
                : t('No se ha registrado puntuación para este intento.')}
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            <p className="text-xs uppercase tracking-[0.16em] text-textSub">{t('Bloques apilados')}</p>
            <p className="text-5xl font-black tabular-nums text-primary" data-testid="stack-final-score">
              {score}
            </p>
          </div>
        )}
      </ScoreResultView>

      {errorMessage && (
        <p role="alert" className="text-center text-sm text-red-300">
          {t(errorMessage)}
        </p>
      )}
      {storageWarning && (
        <p role="alert" className="text-center text-xs text-amber-200">
          {t(storageWarning)}
        </p>
      )}
      {canRetryFinish && onRetryFinish && (
        <button
          type="button"
          onClick={onRetryFinish}
          className="participant-primary-action w-full py-3 font-bold"
        >
          {t('Reintentar guardado')}
        </button>
      )}
    </div>
  )
}

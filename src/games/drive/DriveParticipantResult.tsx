import type { PublicRankingEntry } from '../../api/publicApi'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import ScoreResultView from '../../core/participant/ScoreResultView'
import type { DriveFinishReason } from './driveTypes'

type Props = {
  displayName: string
  profilePicUrl?: string | null
  distance: number
  rank?: number | null
  ranking?: PublicRankingEntry[]
  expired?: boolean
  unrecoverable?: boolean
  interruptedRecovered?: boolean
  finishReason?: DriveFinishReason
}

export default function DriveParticipantResult({
  displayName,
  profilePicUrl,
  distance,
  rank,
  ranking,
  expired = false,
  unrecoverable = false,
  interruptedRecovered = false,
  finishReason,
}: Props) {
  const { t } = useParticipantLanguage()

  const noScore = expired || unrecoverable

  const title = expired
    ? t('Intento cerrado')
    : unrecoverable
    ? t('Intento ya utilizado')
    : t('¡Fin del recorrido!')

  const reasonLabel =
    finishReason === 'lag'
      ? t('Te has quedado atrás')
      : finishReason === 'offroad'
      ? t('Salida de la calzada')
      : finishReason === 'collision'
      ? t('Colisión en la avenida')
      : finishReason === 'interrupted' || interruptedRecovered
      ? t('Partida interrumpida · distancia guardada')
      : null

  const notice = expired
    ? t('Tu intento se cerró sin distancia confirmada antes del cierre del juego. Solo un intento por participante.')
    : unrecoverable
    ? t('Tu intento ya había comenzado y no se pudo recuperar el progreso local del navegador. Solo se permite un intento por participante.')
    : interruptedRecovered
    ? t('La partida se interrumpió al recargar o cerrar; hemos registrado la última distancia guardada en el ranking.')
    : t('Tu distancia ha quedado registrada en el ranking. Solo un intento por participante.')

  return (
    <ScoreResultView
      title={title}
      displayName={displayName}
      profilePicUrl={profilePicUrl}
      rank={noScore ? null : rank}
      ranking={ranking}
      playerScore={noScore ? null : distance}
      scoreSuffix=" m"
      notice={notice}
    >
      {noScore ? (
        <div className="space-y-1">
          <p className="text-sm text-textSub">
            {expired
              ? t('No es posible iniciar un segundo intento.')
              : t('No se ha registrado distancia para este intento.')}
          </p>
        </div>
      ) : (
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-[0.16em] text-textSub">{t('Distancia recorrida')}</p>
          <p className="text-5xl font-black tabular-nums text-primary" data-testid="drive-final-score">
            {distance} m
          </p>
          {reasonLabel && <p className="text-xs text-textSub">{reasonLabel}</p>}
        </div>
      )}
    </ScoreResultView>
  )
}

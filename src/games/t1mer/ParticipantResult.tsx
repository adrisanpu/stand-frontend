import type { PublicRankingEntry } from '../../api/publicApi'
import ScoreResultView from '../../core/participant/ScoreResultView'
import { loadAssignment } from '../../core/participant/playerSession'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import type { PrizeCatalog } from '../../core/prizes'
import ParticipantPrizePromo from '../../core/participant/ParticipantPrizePromo'

type Props = {
  gameId: string
  time: number
  rank: number | null
  provisional?: boolean
  ranking?: PublicRankingEntry[]
  prizeCatalog?: PrizeCatalog
  showPrizePromo?: boolean
}

export default function T1merParticipantResult({ gameId, time, rank, ranking, provisional, prizeCatalog, showPrizePromo = true }: Props) {
  const { t } = useParticipantLanguage()
  const assignment = loadAssignment(gameId)
  const displayName =
    assignment && 'displayName' in assignment ? assignment.displayName ?? t('Jugador') : t('Jugador')
  const profilePicUrl =
    assignment && 'profilePicUrl' in assignment ? assignment.profilePicUrl : null
  return (
    <ScoreResultView
      title={t('¡Hecho!')}
      displayName={displayName}
      profilePicUrl={profilePicUrl}
      rank={ranking?.find(entry => entry.playerId === assignment?.playerId)?.rank ?? rank}
      ranking={ranking} provisional={provisional}
      playerTime={time}
      notice={t('Solo un intento. Mira el ranking en la pantalla del evento.')}
    >
      {showPrizePromo && <ParticipantPrizePromo catalog={prizeCatalog} slots={['ranking']} />}
    </ScoreResultView>
  )
}

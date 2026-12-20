import { useState } from 'react'
import { GAME_MODULE_CONTRACT_VERSION, type PrizeOutcome } from '../../core/gameRuntime/contract'
import { loadAssignment } from '../../core/participant/playerSession'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import T1merBombStage from './T1merBombStage'
import { submitT1merAttempt } from './t1merAdapter'
import type { T1merAttemptResult } from './t1merEngine'

type Props = {
  gameId: string
  playerToken: string
  prizeOutcome?: PrizeOutcome
  onFinished: (result: { time: number; difference: number; rank: number | null }) => void
}

/**
 * Compatibility wrapper around the decoupled T1merBombStage + t1merAdapter.
 * New mobile flows mount T1merBombStage directly via OverlayGameHost.
 */
export default function T1merParticipantPlay({
  gameId,
  playerToken,
  prizeOutcome = 'pending',
  onFinished,
}: Props) {
  const { t } = useParticipantLanguage()
  const assignment = loadAssignment(gameId)
  const displayName =
    assignment && 'displayName' in assignment ? assignment.displayName || t('Jugador') : t('Jugador')
  const profilePicUrl =
    assignment && 'profilePicUrl' in assignment ? assignment.profilePicUrl : null
  const validationCode =
    assignment && 'validationCode' in assignment ? assignment.validationCode ?? null : null

  const [phase, setPhase] = useState<'ready' | 'playing' | 'submitting' | 'finished'>('ready')
  const [pendingAttempt, setPendingAttempt] = useState<Omit<T1merAttemptResult, 'rank'> | null>(null)
  const [error, setError] = useState<string | null>(null)

  const submit = async (attempt: Omit<T1merAttemptResult, 'rank'>) => {
    setPhase('submitting')
    setError(null)
    const outcome = await submitT1merAttempt(gameId, playerToken, attempt)
    if (outcome.ok) {
      setPhase('finished')
      onFinished({
        time: outcome.result.time,
        difference: outcome.result.difference,
        rank: outcome.result.rank,
      })
      return
    }
    setError(outcome.message)
  }

  return (
    <T1merBombStage
      contractVersion={GAME_MODULE_CONTRACT_VERSION}
      phase={phase}
      paused={false}
      reducedMotion={false}
      theme={{
        primary: '#EF4444',
        accent: '#3B82F6',
        background: '#0B0A12',
        surface: 'rgba(255,255,255,0.04)',
        textMain: '#EAEAF2',
        textSub: '#9AA0A6',
        mode: 'dark',
      }}
      player={{ displayName, profilePicUrl, validationCode }}
      config={{}}
      result={pendingAttempt}
      prizeOutcome={prizeOutcome}
      submissionError={error}
      onStart={() => setPhase('playing')}
      onComplete={(attempt) => {
        setPendingAttempt(attempt)
        void submit(attempt)
      }}
      onRetrySubmit={pendingAttempt ? () => void submit(pendingAttempt) : undefined}
    />
  )
}

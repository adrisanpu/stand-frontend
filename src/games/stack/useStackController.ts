import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  PlayerResponse,
  StackAssignment,
  StackAttempt,
  StackFinishResponse,
} from '../../api/publicApi'
import {
  clearPendingStackResult,
  loadPendingStackResult,
  savePendingStackResult,
  type PendingStackResult,
} from './stackResultStorage'
import {
  createStackAttemptId,
  finishStackAttemptViaAdapter,
  startStackAttemptViaAdapter,
} from './stackAdapter'
import type { StackConfig } from './stackLogic'
import type { StackAttemptView, StackStageResult } from './stackTypes'

type UseStackAttemptControllerParams = {
  gameId: string
  playerToken: string | null
  assignment: StackAssignment | null
  fallbackConfig?: StackConfig
  startSupported: boolean
  finishSupported: boolean
  gameActive: boolean
  onPlayerRecovered?: (player: PlayerResponse) => void
  onFinishConfirmed?: (response: StackFinishResponse) => void
  t: (es: string, en?: string) => string
}

export type StackAttemptController = {
  view: StackAttemptView
  startAttempt: () => Promise<void>
  finishAttempt: (result: StackStageResult) => Promise<void>
  retryAction: () => Promise<void>
}

export function useStackAttemptController({
  gameId,
  playerToken,
  assignment,
  fallbackConfig,
  startSupported,
  finishSupported,
  gameActive,
  onPlayerRecovered,
  onFinishConfirmed,
  t,
}: UseStackAttemptControllerParams): StackAttemptController {
  const playerId = assignment?.playerId ?? 0
  const startLockRef = useRef(false)
  const finishLockRef = useRef(false)
  const attemptIdRef = useRef<string | null>(null)
  const confirmedAttemptRef = useRef<StackAttempt | undefined>(assignment?.attempt ?? undefined)
  const playingInSessionRef = useRef(false)
  const autoFinishRef = useRef<string | null>(null)
  const pendingEvidenceRef = useRef<PendingStackResult | null>(null)

  const [view, setView] = useState<StackAttemptView>({ phase: 'ready' })

  const onPlayerRecoveredRef = useRef(onPlayerRecovered)
  onPlayerRecoveredRef.current = onPlayerRecovered
  const onFinishConfirmedRef = useRef(onFinishConfirmed)
  onFinishConfirmedRef.current = onFinishConfirmed
  const tRef = useRef(t)
  tRef.current = t

  const submitFinish = useCallback(
    async (evidence: PendingStackResult) => {
      if (!playerToken || !assignment || finishLockRef.current) return
      if (!finishSupported) {
        setView({
          phase: 'error',
          attemptId: evidence.attemptId,
          score: Math.max(0, evidence.placements.length - 1),
          errorMessage: tRef.current(
            'El backend necesita actualizarse para guardar este resultado. No se iniciará otra partida.',
            'The backend must be updated to save this result. Another game will not be started.'
          ),
          canRetryFinish: false,
          needsBackendUpdate: true,
        })
        return
      }

      finishLockRef.current = true
      pendingEvidenceRef.current = evidence
      const localScore = Math.max(0, evidence.placements.length - 1)
      setView((prev) => ({
        phase: 'submitting',
        attemptId: evidence.attemptId,
        activeConfig: prev.activeConfig,
        score: localScore,
        storageWarning: prev.storageWarning,
      }))

      try {
        const outcome = await finishStackAttemptViaAdapter({
          gameId,
          playerToken,
          assignment,
          attemptId: evidence.attemptId,
          placements: evidence.placements,
          confirmedAttempt: confirmedAttemptRef.current,
        })

        if (outcome.kind === 'finished') {
          pendingEvidenceRef.current = null
          playingInSessionRef.current = false
          setView({
            phase: 'finished',
            attemptId: outcome.response.attemptId,
            score: outcome.response.score,
            rank: outcome.response.rank,
            storageWarning: outcome.storageWarning,
          })
          onFinishConfirmedRef.current?.(outcome.response)
          return
        }

        if (outcome.kind === 'recovered_player') {
          pendingEvidenceRef.current = null
          playingInSessionRef.current = false
          const recovered = outcome.assignment
          if (recovered.score != null || recovered.attempt?.status === 'finished') {
            setView({
              phase: 'finished',
              attemptId: recovered.attempt?.attemptId ?? evidence.attemptId,
              score: recovered.score ?? localScore,
              rank: recovered.rank ?? null,
            })
          } else if (recovered.attempt?.status === 'excluded') {
            setView({
              phase: 'excluded',
              attemptId: recovered.attempt.attemptId,
            })
          }
          onPlayerRecoveredRef.current?.(outcome.player)
          return
        }

        setView({
          phase: 'error',
          attemptId: evidence.attemptId,
          score: localScore,
          errorMessage: outcome.message,
          canRetryFinish: outcome.retryable,
        })
      } finally {
        finishLockRef.current = false
      }
    },
    [assignment, finishSupported, gameId, playerToken]
  )

  // Reconcile server assignment and saved pending finish evidence on load / refresh
  useEffect(() => {
    if (!assignment || !playerId) {
      playingInSessionRef.current = false
      confirmedAttemptRef.current = undefined
      setView((prev) => (prev.phase === 'ready' && !prev.errorMessage ? prev : { phase: 'ready' }))
      return
    }

    if (assignment.attempt) {
      confirmedAttemptRef.current = assignment.attempt
    }

    if (assignment.score != null || assignment.attempt?.status === 'finished') {
      playingInSessionRef.current = false
      try {
        clearPendingStackResult(gameId)
      } catch {
        // ignore
      }
      const nextScore = assignment.score ?? 0
      const nextRank = assignment.rank ?? null
      const nextAttemptId = assignment.attempt?.attemptId
      setView((prev) =>
        prev.phase === 'finished' &&
        prev.score === nextScore &&
        prev.rank === nextRank &&
        prev.attemptId === nextAttemptId
          ? prev
          : {
              phase: 'finished',
              attemptId: nextAttemptId,
              score: nextScore,
              rank: nextRank,
            }
      )
      return
    }

    if (assignment.attempt?.status === 'excluded') {
      playingInSessionRef.current = false
      try {
        clearPendingStackResult(gameId)
      } catch {
        // ignore
      }
      const nextAttemptId = assignment.attempt.attemptId
      setView((prev) =>
        prev.phase === 'excluded' && prev.attemptId === nextAttemptId
          ? prev
          : {
              phase: 'excluded',
              attemptId: nextAttemptId,
            }
      )
      return
    }

    if (assignment.attempt?.status === 'started') {
      // Do not interrupt an active in-memory session for this exact attempt
      if (playingInSessionRef.current && attemptIdRef.current === assignment.attempt.attemptId) {
        return
      }

      let pending: PendingStackResult | null = null
      let storageWarning: string | undefined
      try {
        pending = loadPendingStackResult(gameId, playerId, assignment.attempt.attemptId)
      } catch (cause) {
        storageWarning =
          cause instanceof Error ? cause.message : tRef.current('No se pudo recuperar el resultado pendiente.')
      }

      if (pending) {
        pendingEvidenceRef.current = pending
        if (autoFinishRef.current !== pending.attemptId) {
          autoFinishRef.current = pending.attemptId
          void submitFinish(pending)
        }
        return
      }

      playingInSessionRef.current = false
      const nextAttemptId = assignment.attempt.attemptId
      const blockedMsg = tRef.current(
        'Tu intento no está disponible. Si ya empezó, recargar esta página no permite otra partida.',
        'Your attempt is unavailable. If it has already started, reloading this page will not allow another game.'
      )
      setView((prev) =>
        prev.phase === 'blocked' && prev.attemptId === nextAttemptId && prev.storageWarning === storageWarning
          ? prev
          : {
              phase: 'blocked',
              attemptId: nextAttemptId,
              storageWarning,
              errorMessage: blockedMsg,
            }
      )
      return
    }

    if (!playingInSessionRef.current) {
      setView((prev) =>
        prev.phase === 'ready' || prev.phase === 'starting' || prev.phase === 'error' || prev.phase === 'submitting'
          ? prev
          : { phase: 'ready' }
      )
    }
  }, [assignment, gameId, playerId, submitFinish])

  const startAttempt = useCallback(async () => {
    if (!playerToken || !assignment || !gameActive || startLockRef.current) return
    if (!startSupported || !finishSupported) {
      setView({
        phase: 'error',
        errorMessage: t(
          'El backend necesita la actualización de Fase 3 antes de empezar. Tu intento no se ha consumido.',
          'The backend needs the Phase 3 update before you can start. Your attempt has not been used.'
        ),
        canRetryStart: false,
        needsBackendUpdate: true,
      })
      return
    }
    if (assignment.attempt || assignment.score != null) return

    startLockRef.current = true
    if (!attemptIdRef.current) {
      attemptIdRef.current = createStackAttemptId()
    }
    const attemptId = attemptIdRef.current
    setView({ phase: 'starting', attemptId })

    try {
      const outcome = await startStackAttemptViaAdapter({
        gameId,
        playerToken,
        assignment,
        attemptId,
      })

      if (outcome.kind === 'started') {
        confirmedAttemptRef.current = outcome.attempt
        playingInSessionRef.current = true
        setView({
          phase: 'playing',
          attemptId: outcome.attempt.attemptId,
          activeConfig: outcome.configSnapshot,
          storageWarning: outcome.storageWarning,
        })
        return
      }

      if (outcome.kind === 'recovered_player') {
        onPlayerRecovered?.(outcome.player)
        const recovered = outcome.assignment
        if (recovered.score != null || recovered.attempt?.status === 'finished') {
          setView({
            phase: 'finished',
            attemptId: recovered.attempt?.attemptId,
            score: recovered.score ?? 0,
            rank: recovered.rank ?? null,
          })
        } else if (recovered.attempt?.status === 'excluded') {
          setView({ phase: 'excluded', attemptId: recovered.attempt.attemptId })
        } else if (recovered.attempt?.status === 'started') {
          if (recovered.attempt.attemptId === attemptId && fallbackConfig) {
            confirmedAttemptRef.current = recovered.attempt
            playingInSessionRef.current = true
            setView({
              phase: 'playing',
              attemptId,
              activeConfig: fallbackConfig,
            })
          } else {
            setView({
              phase: 'blocked',
              attemptId: recovered.attempt.attemptId,
              errorMessage: t(
                'Tu intento no está disponible. Si ya empezó, recargar esta página no permite otra partida.',
                'Your attempt is unavailable. If it has already started, reloading this page will not allow another game.'
              ),
            })
          }
        }
        return
      }

      const prefix = outcome.confirmed
        ? t(
            'El backend ya ha consumido tu intento, pero no se pudo iniciar el juego: ',
            'The backend has already used your attempt, but the game could not be started: '
          )
        : ''
      setView({
        phase: outcome.confirmed || !outcome.retryable ? 'blocked' : 'error',
        attemptId,
        errorMessage: `${prefix}${outcome.message}`,
        canRetryStart: outcome.retryable,
      })
    } finally {
      startLockRef.current = false
    }
  }, [
    assignment,
    fallbackConfig,
    finishSupported,
    gameActive,
    gameId,
    onPlayerRecovered,
    playerToken,
    startSupported,
    t,
  ])

  const finishAttempt = useCallback(
    async (result: StackStageResult) => {
      if (!assignment) return
      playingInSessionRef.current = false
      const attemptId =
        confirmedAttemptRef.current?.attemptId ??
        attemptIdRef.current ??
        assignment.attempt?.attemptId
      if (!attemptId) return

      const evidence: PendingStackResult = {
        playerId: assignment.playerId,
        attemptId,
        placements: result.placements,
      }
      pendingEvidenceRef.current = evidence

      let storageWarning: string | undefined
      try {
        savePendingStackResult(gameId, evidence)
      } catch {
        storageWarning = t(
          'No se pudo conservar el envío en este navegador. No cierres ni recargues hasta confirmar el guardado.',
          'Could not keep the submission in this browser. Do not close or reload until saving is confirmed.'
        )
      }

      if (storageWarning) {
        setView((prev) => ({ ...prev, storageWarning }))
      }

      autoFinishRef.current = attemptId
      await submitFinish(evidence)
    },
    [assignment, gameId, submitFinish, t]
  )

  const retryAction = useCallback(async () => {
    if (view.canRetryFinish && pendingEvidenceRef.current) {
      await submitFinish(pendingEvidenceRef.current)
      return
    }
    if (view.canRetryStart) {
      await startAttempt()
    }
  }, [view.canRetryFinish, view.canRetryStart, submitFinish, startAttempt])

  return {
    view,
    startAttempt,
    finishAttempt,
    retryAction,
  }
}

/**
 * Isolated local-only controller for admin previews.
 * Performs zero API calls, zero browser storage writes, and issues zero real prizes.
 */
export function useLocalStackPreviewController() {
  const [phase, setPhase] = useState<'ready' | 'playing' | 'finished'>('ready')
  const [lastResult, setLastResult] = useState<StackStageResult | null>(null)
  const [resetNonce, setResetNonce] = useState(0)

  const start = useCallback(() => {
    setLastResult(null)
    setPhase('playing')
  }, [])

  const finish = useCallback((result: StackStageResult) => {
    setLastResult(result)
    setPhase('finished')
  }, [])

  const reset = useCallback(() => {
    setLastResult(null)
    setPhase('ready')
    setResetNonce((n) => n + 1)
  }, [])

  return {
    phase,
    lastResult,
    resetNonce,
    start,
    finish,
    reset,
  }
}

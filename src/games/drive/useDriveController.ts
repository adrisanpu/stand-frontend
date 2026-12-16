import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  DistanceAssignment,
  DriveFinishResponse,
  PlayerResponse,
} from '../../api/publicApi'
import { isCrossConfig } from '../cross/crossTypes'
import {
  clearStoredDriveAttempt,
  createDriveAttemptId,
  loadStoredDriveAttempt,
  saveStoredDriveAttempt,
} from './driveAttemptStorage'
import {
  finishDriveAttemptViaAdapter,
  startDriveAttemptViaAdapter,
} from './driveAdapter'
import { confirmedDistanceMeters } from './driveLogic'
import type {
  DriveAttemptView,
  DriveFinishReason,
  DriveStageResult,
} from './driveTypes'

type UseDriveControllerParams = {
  gameId: string
  playerToken: string | null
  assignment: DistanceAssignment | null
  gameActive: boolean
  onPlayerRecovered?: (player: PlayerResponse) => void
  onFinishConfirmed?: (response: DriveFinishResponse) => void
  t: (es: string, en?: string) => string
}

export type DriveController = {
  view: DriveAttemptView
  startAttempt: () => Promise<void>
  recordDistanceProgress: (distanceMeters: number) => void
  finishAttempt: (result: DriveStageResult) => Promise<void>
  retryAction: () => Promise<void>
}

export function useDistanceController({
  gameId,
  playerToken,
  assignment,
  gameActive,
  onPlayerRecovered,
  onFinishConfirmed,
  t,
}: UseDriveControllerParams): DriveController {
  const playerId = assignment?.playerId ?? 0
  const gameType = assignment?.gameType
  const starting = useRef(false)
  const callbacks = useRef({ onFinishConfirmed, onPlayerRecovered, t })
  callbacks.current = { onFinishConfirmed, onPlayerRecovered, t }
  const activeAttemptIdRef = useRef<string | null>(null)
  const latestDistanceRef = useRef<number>(0)
  const lastSavedDistanceRef = useRef<number>(-1)
  const lastSaveTsRef = useRef<number>(0)
  const autoRecoveryTriggeredRef = useRef<string | null>(null)
  const playingInSessionRef = useRef<boolean>(false)
  const pendingFinishRef = useRef<{
    attemptId: string
    distance: number
    reason: DriveFinishReason
  } | null>(null)

  const [view, setView] = useState<DriveAttemptView>({ phase: 'ready' })

  const submitFinish = useCallback(
    async (
      attemptId: string,
      distance: number,
      reason: DriveFinishReason,
      interruptedRecovered = false
    ) => {
      if (!playerToken || !playerId) return
      const safeDistance = confirmedDistanceMeters(distance)
      pendingFinishRef.current = { attemptId, distance: safeDistance, reason }
      saveStoredDriveAttempt({
        gameId,
        playerId,
        attemptId,
        phase: 'finished_pending',
        distance: safeDistance,
        finishReason: reason,
      })

      setView({
        phase: 'submitting',
        attemptId,
        distance: safeDistance,
        finishReason: reason,
        interruptedRecovered,
      })

      const outcome = await finishDriveAttemptViaAdapter({
        gameId,
        playerToken,
        attemptId,
        distance: safeDistance,
        reason,
      }, gameType)

      if (outcome.kind === 'finished') {
        pendingFinishRef.current = null
        playingInSessionRef.current = false
        clearStoredDriveAttempt(gameId, playerId)
        setView({
          phase: 'finished',
          attemptId,
          distance: outcome.response.score,
          finishReason: reason,
          rank: outcome.response.rank,
          interruptedRecovered,
        })
        callbacks.current.onFinishConfirmed?.(outcome.response)
        return
      }

      if (outcome.kind === 'recovered_player') {
        pendingFinishRef.current = null
        playingInSessionRef.current = false
        clearStoredDriveAttempt(gameId, playerId)
        const a = outcome.assignment
        if (a.attempt?.status === 'finished' && typeof a.score === 'number') {
          setView({
            phase: 'finished',
            attemptId: a.attempt.attemptId,
            distance: a.score,
            rank: a.rank ?? null,
            interruptedRecovered,
          })
        } else if (a.attempt?.status === 'expired' || a.attempt?.status === 'excluded') {
          setView({ phase: 'expired', attemptId: a.attempt.attemptId })
        }
        callbacks.current.onPlayerRecovered?.(outcome.player)
        return
      }

      setView({
        phase: 'error',
        attemptId,
        distance: safeDistance,
        finishReason: reason,
        errorMessage: outcome.retryable
          ? callbacks.current.t(
              'No se pudo enviar tu distancia. Pulsa reintentar para volver a enviarla.',
              'Could not submit your distance. Tap retry to send it again.'
            )
          : outcome.message,
        canRetryFinish: outcome.retryable,
        interruptedRecovered,
      })
    },
    [gameId, gameType, playerId, playerToken]
  )

  // Reconcile server assignment & local browser storage on load / refresh
  useEffect(() => {
    if (!assignment || !playerId) {
      setView(prev => prev.phase === 'ready' ? prev : { phase: 'ready' })
      return
    }

    const attempt = assignment.attempt
    if (attempt?.status === 'finished' && typeof assignment.score === 'number') {
      playingInSessionRef.current = false
      clearStoredDriveAttempt(gameId, playerId)
      setView({
        phase: 'finished',
        attemptId: attempt.attemptId,
        distance: assignment.score,
        rank: assignment.rank ?? null,
        finishReason: attempt.finishReason,
      })
      return
    }

    if (attempt?.status === 'expired' || attempt?.status === 'excluded') {
      playingInSessionRef.current = false
      clearStoredDriveAttempt(gameId, playerId)
      setView({ phase: 'expired', attemptId: attempt.attemptId })
      return
    }

    if (attempt?.status === 'started') {
      // If we are actively driving this exact attempt in-memory, do not interrupt!
      if (activeAttemptIdRef.current === attempt.attemptId || autoRecoveryTriggeredRef.current === attempt.attemptId) {
        return
      }

      // Reload / reopen after attempt was started: terminate attempt and submit locally saved distance if available.
      const stored = loadStoredDriveAttempt(gameId, playerId)
      if (stored && stored.attemptId === attempt.attemptId) {
        autoRecoveryTriggeredRef.current = attempt.attemptId
        void submitFinish(attempt.attemptId, stored.distance, stored.finishReason ?? 'interrupted', true)
        return
      }

      // Attempt exists on server as started, but local distance is missing -> consumed without retry.
      playingInSessionRef.current = false
      setView({
        phase: 'consumed_unrecoverable',
        attemptId: attempt.attemptId,
        errorMessage: callbacks.current.t(
          'Tu intento ya fue iniciado anteriormente y no se pudo recuperar la distancia local. Solo se permite un intento por participante.',
          'Your attempt was already started earlier and local progress could not be recovered. Only one attempt per participant is allowed.'
        ),
      })
      return
    }

    // An assignment loaded before start must not overwrite an in-flight or finished attempt.
  }, [assignment, gameId, playerId, submitFinish])

  // Flush latest local distance on tab hide / page unload so reload recovery preserves accurate meters
  useEffect(() => {
    if (view.phase !== 'playing' || !playerId) return

    const flush = () => {
      const attemptId = activeAttemptIdRef.current
      if (!attemptId || !playingInSessionRef.current) return
      saveStoredDriveAttempt({
        gameId,
        playerId,
        attemptId,
        phase: 'started',
        distance: latestDistanceRef.current,
      })
    }

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [view.phase, gameId, playerId])

  const startAttempt = useCallback(async () => {
    if (!playerToken || !playerId || !gameActive || starting.current || playingInSessionRef.current) return
    starting.current = true

    const existing = loadStoredDriveAttempt(gameId, playerId)
    const attemptId =
      existing && existing.phase === 'pending'
        ? existing.attemptId
        : createDriveAttemptId()

    activeAttemptIdRef.current = attemptId
    latestDistanceRef.current = 0
    lastSavedDistanceRef.current = 0
    lastSaveTsRef.current = Date.now()

    saveStoredDriveAttempt({
      gameId,
      playerId,
      attemptId,
      phase: 'pending',
      distance: 0,
    })

    setView({ phase: 'starting', attemptId })

    const outcome = await startDriveAttemptViaAdapter({
      gameId,
      playerToken,
      attemptId,
    }, gameType)
    starting.current = false

    if (outcome.kind === 'started') {
      playingInSessionRef.current = true
      saveStoredDriveAttempt({
        gameId,
        playerId,
        attemptId,
        phase: 'started',
        startedAt: outcome.response.startedAt,
        distance: 0,
      })
      const snapshot = outcome.response.configSnapshot
      setView({ phase: 'playing', attemptId, distance: 0, crossConfig: isCrossConfig(snapshot) ? snapshot : undefined })
      return
    }

    if (outcome.kind === 'recovered_player') {
      onPlayerRecovered?.(outcome.player)
      const a = outcome.assignment
      if (a.attempt?.status === 'finished' && typeof a.score === 'number') {
        clearStoredDriveAttempt(gameId, playerId)
        setView({
          phase: 'finished',
          attemptId: a.attempt.attemptId,
          distance: a.score,
          rank: a.rank ?? null,
        })
      } else if (a.attempt?.status === 'expired' || a.attempt?.status === 'excluded') {
        clearStoredDriveAttempt(gameId, playerId)
        setView({ phase: 'expired', attemptId: a.attempt.attemptId })
      } else if (a.attempt?.status === 'started') {
        if (a.attempt.attemptId === attemptId) {
          playingInSessionRef.current = true
          saveStoredDriveAttempt({
            gameId,
            playerId,
            attemptId,
            phase: 'started',
            startedAt: a.attempt.startedAt,
            distance: 0,
          })
          const snapshot = a.attempt.configSnapshot
          setView({ phase: 'playing', attemptId, distance: 0, crossConfig: isCrossConfig(snapshot) ? snapshot : undefined })
        } else {
          setView({
            phase: 'consumed_unrecoverable',
            attemptId: a.attempt.attemptId,
            errorMessage: t(
              'Tu intento ya fue iniciado anteriormente. Solo se permite un intento por participante.',
              'Your attempt was already started earlier. Only one attempt per participant is allowed.'
            ),
          })
        }
      }
      return
    }

    setView({
      phase: 'error',
      attemptId,
      errorMessage: outcome.retryable
        ? t('No se pudo iniciar la partida. Comprueba tu conexión y reintenta.', 'Could not start the run. Check your connection and retry.')
        : outcome.message,
      canRetryStart: outcome.retryable,
    })
  }, [gameId, gameType, playerId, playerToken, gameActive, onPlayerRecovered, t])

  const recordDistanceProgress = useCallback(
    (distanceMeters: number) => {
      if (!playingInSessionRef.current || !playerId) return
      const attemptId = activeAttemptIdRef.current
      if (!attemptId) return
      const safe = confirmedDistanceMeters(distanceMeters)
      latestDistanceRef.current = safe
      const now = Date.now()
      if ((gameType === 'CROSS' && safe !== lastSavedDistanceRef.current)
        || now - lastSaveTsRef.current >= 250 || safe - lastSavedDistanceRef.current >= 15) {
        lastSaveTsRef.current = now
        lastSavedDistanceRef.current = safe
        saveStoredDriveAttempt({
          gameId,
          playerId,
          attemptId,
          phase: 'started',
          distance: safe,
        })
      }
    },
    [gameId, gameType, playerId]
  )

  const finishAttempt = useCallback(
    async (result: DriveStageResult) => {
      playingInSessionRef.current = false
      const attemptId = activeAttemptIdRef.current ?? assignment?.attempt?.attemptId
      if (!attemptId) return
      await submitFinish(attemptId, result.distance, result.finishReason, false)
    },
    [assignment?.attempt?.attemptId, submitFinish]
  )

  const retryAction = useCallback(async () => {
    if (view.canRetryFinish && pendingFinishRef.current) {
      const p = pendingFinishRef.current
      await submitFinish(p.attemptId, p.distance, p.reason, Boolean(view.interruptedRecovered))
      return
    }
    if (view.canRetryStart) {
      await startAttempt()
    }
  }, [view.canRetryFinish, view.canRetryStart, view.interruptedRecovered, submitFinish, startAttempt])

  return {
    view,
    startAttempt,
    recordDistanceProgress,
    finishAttempt,
    retryAction,
  }
}

/**
 * Isolated local-only controller for admin previews.
 * Performs zero API calls, zero localStorage writes, and issues zero real prizes.
 */
export function useLocalDrivePreviewController() {
  const [phase, setPhase] = useState<'ready' | 'playing' | 'finished'>('ready')
  const [lastResult, setLastResult] = useState<DriveStageResult | null>(null)
  const [resetNonce, setResetNonce] = useState(0)

  const start = useCallback(() => {
    setLastResult(null)
    setPhase('playing')
  }, [])

  const finish = useCallback((result: DriveStageResult) => {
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

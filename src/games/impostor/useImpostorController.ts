import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  ImpostorAssignment,
  NativePrizeAward,
  PlayerResponse,
} from '../../api/publicApi'
import type { PrizeOutcome } from '../../core/gameRuntime/contract'
import {
  isImpostorAssignment,
  refreshImpostorPlayerState,
  shouldAcceptImpostorSync,
  toImpostorRoundView,
  toImpostorStageResult,
  type ImpostorRefreshOutcome,
} from './impostorAdapter'
import type { ImpostorRoundView, ImpostorStageResult } from './impostorTypes'

export const IMPOSTOR_POLL_MS = 3000

export interface UseImpostorControllerOptions {
  enabled: boolean
  gameId: string
  playerToken: string | null
  initialAssignment: ImpostorAssignment | null
  onRoundResult?: (result: ImpostorStageResult) => void
  onNextRound?: (roundView: ImpostorRoundView) => void
  onPrizesSynced?: (payload: {
    nativePrizes: NativePrizeAward[]
    prizeUnavailable: NonNullable<PlayerResponse['prizeUnavailable']>
    prizeEmailOnly: boolean
    prizeOutcome?: PrizeOutcome
  }) => void
  onAssignmentSynced?: (assignment: ImpostorAssignment) => void
}

export interface ImpostorControllerState {
  assignment: ImpostorAssignment | null
  roundView: ImpostorRoundView | null
  result: ImpostorStageResult | null
  refreshFailed: boolean
  recovering: boolean
  retrySync: () => Promise<void>
}

export function useImpostorController({
  enabled,
  gameId,
  playerToken,
  initialAssignment,
  onRoundResult,
  onNextRound,
  onPrizesSynced,
  onAssignmentSynced,
}: UseImpostorControllerOptions): ImpostorControllerState {
  const [assignment, setAssignment] = useState<ImpostorAssignment | null>(initialAssignment)
  const [roundView, setRoundView] = useState<ImpostorRoundView | null>(() =>
    initialAssignment && isImpostorAssignment(initialAssignment)
      ? toImpostorRoundView(initialAssignment)
      : null,
  )
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [recovering, setRecovering] = useState(false)

  const roundViewRef = useRef<ImpostorRoundView | null>(roundView)
  roundViewRef.current = roundView
  const inFlightRef = useRef(false)
  const requestSeqRef = useRef(0)
  const appliedSeqRef = useRef(0)
  const lastReportedResultRoundRef = useRef<number | null>(null)
  const activeResultRoundRef = useRef<number | null>(null)

  const onRoundResultRef = useRef(onRoundResult)
  const onNextRoundRef = useRef(onNextRound)
  const onPrizesSyncedRef = useRef(onPrizesSynced)
  const onAssignmentSyncedRef = useRef(onAssignmentSynced)
  onRoundResultRef.current = onRoundResult
  onNextRoundRef.current = onNextRound
  onPrizesSyncedRef.current = onPrizesSynced
  onAssignmentSyncedRef.current = onAssignmentSynced

  // Reset when gameId or playerToken changes
  useEffect(() => {
    inFlightRef.current = false
    requestSeqRef.current = 0
    appliedSeqRef.current = 0
    lastReportedResultRoundRef.current = null
    activeResultRoundRef.current = null
    setRefreshFailed(false)
    setRecovering(false)
    if (initialAssignment && isImpostorAssignment(initialAssignment)) {
      const nextView = toImpostorRoundView(initialAssignment)
      setAssignment(initialAssignment)
      setRoundView(nextView)
      const initialResult = toImpostorStageResult(nextView)
      if (initialResult) {
        lastReportedResultRoundRef.current = initialResult.round
        activeResultRoundRef.current = initialResult.round
      }
    } else {
      setAssignment(null)
      setRoundView(null)
    }
  }, [gameId, playerToken])

  // Sync external initialAssignment updates (e.g. immediately after registration)
  useEffect(() => {
    if (!initialAssignment || !isImpostorAssignment(initialAssignment)) return
    const nextView = toImpostorRoundView(initialAssignment)
    if (!shouldAcceptImpostorSync(roundViewRef.current, nextView)) return
    setAssignment(initialAssignment)
    setRoundView(nextView)
    const initialResult = toImpostorStageResult(nextView)
    if (initialResult && lastReportedResultRoundRef.current !== initialResult.round) {
      lastReportedResultRoundRef.current = initialResult.round
      activeResultRoundRef.current = initialResult.round
      onRoundResultRef.current?.(initialResult)
    }
  }, [initialAssignment])

  const applyOutcome = useCallback((outcome: ImpostorRefreshOutcome) => {
    const prev = roundViewRef.current
    if (!shouldAcceptImpostorSync(prev, outcome.roundView)) {
      setRefreshFailed(false)
      return
    }
    setAssignment(outcome.assignment)
    setRoundView(outcome.roundView)
    setRefreshFailed(false)
    onAssignmentSyncedRef.current?.(outcome.assignment)
    onPrizesSyncedRef.current?.({
      nativePrizes: outcome.nativePrizes,
      prizeUnavailable: outcome.prizeUnavailable,
      prizeEmailOnly: outcome.prizeNotification?.play === false,
      prizeOutcome: outcome.prizeOutcome,
    })

    const nextResult = outcome.stageResult
    if (nextResult) {
      if (lastReportedResultRoundRef.current !== nextResult.round) {
        lastReportedResultRoundRef.current = nextResult.round
        activeResultRoundRef.current = nextResult.round
        onRoundResultRef.current?.(nextResult)
      }
    } else if (
      activeResultRoundRef.current !== null
      && (outcome.roundView.round > activeResultRoundRef.current || outcome.roundView.phase === 'lobby')
    ) {
      // A new round started (or room reset to lobby): close result sheet and return to active stage automatically
      activeResultRoundRef.current = null
      onNextRoundRef.current?.(outcome.roundView)
    }
  }, [])

  const syncOnce = useCallback(async (manual: boolean) => {
    if (!enabled || !gameId || !playerToken) return
    if (inFlightRef.current && !manual) return
    inFlightRef.current = true
    const seq = ++requestSeqRef.current
    if (manual) setRecovering(true)
    try {
      const outcome = await refreshImpostorPlayerState({ gameId, playerToken })
      if (seq < appliedSeqRef.current) return
      appliedSeqRef.current = seq
      applyOutcome(outcome)
    } catch {
      if (seq >= appliedSeqRef.current) {
        setRefreshFailed(true)
      }
    } finally {
      inFlightRef.current = false
      if (manual) setRecovering(false)
    }
  }, [enabled, gameId, playerToken, applyOutcome])

  const retrySync = useCallback(async () => {
    await syncOnce(true)
  }, [syncOnce])

  // Serialized polling without overlapping requests
  useEffect(() => {
    if (!enabled || !gameId || !playerToken) return
    let cancelled = false
    let timer: number | null = null

    const schedule = () => {
      if (cancelled) return
      timer = window.setTimeout(async () => {
        if (cancelled) return
        if (!document.hidden) {
          await syncOnce(false)
        }
        schedule()
      }, IMPOSTOR_POLL_MS)
    }

    void syncOnce(false).then(schedule)

    const onVisibility = () => {
      if (!document.hidden && !cancelled) {
        void syncOnce(false)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      cancelled = true
      if (timer !== null) window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [enabled, gameId, playerToken, syncOnce])

  const result = useMemo(() => toImpostorStageResult(roundView), [roundView])

  return {
    assignment,
    roundView,
    result,
    refreshFailed,
    recovering,
    retrySync,
  }
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  LetrasAssignment,
  NativePrizeAward,
  PlayerPrize,
  PlayerResponse,
  PrizeNotification,
} from '../../api/publicApi'
import type { PrizeOutcome } from '../../core/gameRuntime/contract'
import type { PrizeCatalog } from '../../core/prizes'
import {
  isLetrasAssignment,
  mergeLetrasPrizes,
  nextLetrasRequestId,
  refreshLetrasPlayerState,
  resetLetrasProgress,
  sanitizeLetrasPlayState,
  submitLetrasCode,
} from './letrasAdapter'
import {
  normalizeObjectiveWord,
  type LetrasFeedback,
  type LetrasPlayState,
  type LetrasStageResult,
} from './letrasTypes'

const PRIZE_POLL_MS = 30000

export interface UseLetrasControllerOptions {
  enabled: boolean
  gameId: string
  objectiveWord: string
  playerToken: string | null
  initialAssignment: LetrasAssignment | null
  initialPrizeCatalog?: PrizeCatalog
  language: 'es' | 'en'
  onValidated?: () => void
  onAssignmentSynced?: (assignment: LetrasAssignment) => void
}

export interface WebglRecoveryResetResult {
  ok: boolean
  preservedConfirmed: boolean
  errorMessage?: string
}

export interface LetrasControllerState {
  assignment: LetrasAssignment | null
  ownLetter: string | null
  play: LetrasPlayState
  validated: boolean
  result: LetrasStageResult | null
  feedback: LetrasFeedback | null
  submitting: boolean
  recovering: boolean
  prizes: PlayerPrize[]
  nativePrizes: NativePrizeAward[]
  prizeNotification?: PrizeNotification
  prizeUnavailable: NonNullable<PlayerResponse['prizeUnavailable']>
  prizeCatalog?: PrizeCatalog
  prizeOutcome: PrizeOutcome
  prizesLoading: boolean
  prizesError: boolean
  submitCode: (code: string) => Promise<void>
  resetWord: () => Promise<void>
  recoverStatus: () => Promise<void>
  /**
   * Called after WebGL recovers from failure/context loss.
   * Always checks authoritative server state first:
   * - Preserves server-confirmed finished/validated results without resetting.
   * - Resets ONLY incomplete progress on the server.
   * - Fails closed if server check or reset fails so the host keeps 3D blocked.
   */
  handleWebglRecoveryReset: () => Promise<WebglRecoveryResetResult>
}

export function useLetrasController({
  enabled,
  gameId,
  objectiveWord,
  playerToken,
  initialAssignment,
  initialPrizeCatalog,
  language,
  onValidated,
  onAssignmentSynced,
}: UseLetrasControllerOptions): LetrasControllerState {
  const normalizedWord = normalizeObjectiveWord(objectiveWord)
  const [serverAssignment, setServerAssignment] = useState<LetrasAssignment | null>(initialAssignment)
  const [ownStickerStuck, setOwnStickerStuck] = useState(false)
  const [lastStuckIndex, setLastStuckIndex] = useState<number | null>(null)
  const [feedback, setFeedback] = useState<LetrasFeedback | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [recovering, setRecovering] = useState(false)
  const [prizes, setPrizes] = useState<PlayerPrize[]>([])
  const [nativePrizes, setNativePrizes] = useState<NativePrizeAward[]>([])
  const [prizeNotification, setPrizeNotification] = useState<PrizeNotification | undefined>(undefined)
  const [prizeUnavailable, setPrizeUnavailable] = useState<NonNullable<PlayerResponse['prizeUnavailable']>>([])
  const [prizeCatalog, setPrizeCatalog] = useState<PrizeCatalog | undefined>(initialPrizeCatalog)
  const [prizeOutcome, setPrizeOutcome] = useState<PrizeOutcome>('pending')
  const [prizesLoading, setPrizesLoading] = useState(false)
  const [prizesError, setPrizesError] = useState(false)

  const busyRef = useRef(false)
  const prevSlotsRef = useRef<Array<string | null>>(Array.from(normalizedWord, () => null))
  const onValidatedRef = useRef(onValidated)
  const onAssignmentSyncedRef = useRef(onAssignmentSynced)
  onValidatedRef.current = onValidated
  onAssignmentSyncedRef.current = onAssignmentSynced

  // onValidated remounts the prize panel, so it must not repeat on every refresh.
  const validatedNotifiedRef = useRef(false)
  const syncedRef = useRef(false)
  const pendingQrRef = useRef(false)
  pendingQrRef.current = prizes.some((prize) => !prize.delivered)
  useEffect(() => {
    validatedNotifiedRef.current = false
    syncedRef.current = false
  }, [gameId, playerToken])

  useEffect(() => {
    if (initialAssignment && isLetrasAssignment(initialAssignment)) {
      setServerAssignment((prev) => {
        if (!prev) return initialAssignment
        return {
          ...initialAssignment,
          validated: Boolean(prev.validated || initialAssignment.validated),
        }
      })
    } else if (!initialAssignment && !playerToken) {
      setServerAssignment(null)
      setOwnStickerStuck(false)
      setLastStuckIndex(null)
    }
  }, [initialAssignment, playerToken])

  useEffect(() => {
    if (initialPrizeCatalog !== undefined) {
      setPrizeCatalog((prev) => prev ?? initialPrizeCatalog)
    }
  }, [initialPrizeCatalog])

  const effectiveAssignment = serverAssignment ?? initialAssignment
  const validated = Boolean(effectiveAssignment?.validated || effectiveAssignment?.play?.phase === 'finished')

  const applyRefreshOutcome = useCallback(
    (refreshed: Awaited<ReturnType<typeof refreshLetrasPlayerState>>) => {
      if (refreshed.assignment) {
        const nextValidated = Boolean(
          refreshed.assignment.validated || refreshed.assignment.play?.phase === 'finished',
        )
        const nextPlay = sanitizeLetrasPlayState(
          refreshed.assignment.play,
          normalizedWord,
          nextValidated,
          prevSlotsRef.current,
        )
        prevSlotsRef.current = nextPlay.slots
        setLastStuckIndex(nextPlay.lastStuckIndex ?? null)
        if (nextPlay.phase === 'idle') {
          setOwnStickerStuck(false)
        } else if (nextPlay.phase === 'finished') {
          setOwnStickerStuck(true)
        }
        setServerAssignment((prev) => {
          const merged: LetrasAssignment =
            prev && prev.playerId === refreshed.assignment!.playerId && prev.validated
              ? { ...refreshed.assignment!, validated: true }
              : refreshed.assignment!
          onAssignmentSyncedRef.current?.(merged)
          return merged
        })
        if (!nextValidated) {
          validatedNotifiedRef.current = false
        } else if (!validatedNotifiedRef.current) {
          validatedNotifiedRef.current = true
          onValidatedRef.current?.()
        }
      }
      setPrizes((prev) => mergeLetrasPrizes(prev, refreshed.prizes))
      setNativePrizes(refreshed.nativePrizes)
      setPrizeNotification(refreshed.prizeNotification)
      setPrizeUnavailable(refreshed.prizeUnavailable)
      if (refreshed.prizeCatalog !== undefined) {
        setPrizeCatalog(refreshed.prizeCatalog)
      }
      setPrizeOutcome(refreshed.prizeOutcome)
      setPrizesError(false)
      setPrizesLoading(false)
    },
    [normalizedWord],
  )

  const recoverStatus = useCallback(async () => {
    if (!enabled || !gameId || !playerToken) return
    setRecovering(true)
    setPrizesLoading(true)
    try {
      const refreshed = await refreshLetrasPlayerState({ gameId, playerToken })
      applyRefreshOutcome(refreshed)
      setFeedback(null)
    } catch {
      setPrizesError(true)
      setPrizesLoading(false)
    } finally {
      setRecovering(false)
    }
  }, [enabled, gameId, playerToken, applyRefreshOutcome])

  // Sync confirmed server state on mount/restore and poll prizes while validated
  useEffect(() => {
    if (!enabled || !gameId || !playerToken) return
    let cancelled = false

    const sync = async () => {
      // Background refreshes stay silent so the panel does not flicker.
      if (!syncedRef.current) setPrizesLoading(true)
      syncedRef.current = true
      try {
        const refreshed = await refreshLetrasPlayerState({ gameId, playerToken })
        if (!cancelled) applyRefreshOutcome(refreshed)
      } catch {
        if (!cancelled) {
          setPrizesLoading(false)
          setPrizesError(true)
        }
      }
    }

    void sync()
    if (!validated) {
      return () => {
        cancelled = true
      }
    }

    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') void sync()
    }
    const pollId = window.setInterval(() => {
      if (pendingQrRef.current) refreshIfVisible()
    }, PRIZE_POLL_MS)
    document.addEventListener('visibilitychange', refreshIfVisible)

    return () => {
      cancelled = true
      window.clearInterval(pollId)
      document.removeEventListener('visibilitychange', refreshIfVisible)
    }
  }, [enabled, gameId, playerToken, validated, applyRefreshOutcome])

  const submitCode = useCallback(
    async (rawCode: string) => {
      if (!enabled || !gameId || !playerToken || !effectiveAssignment) return
      if (busyRef.current) return
      busyRef.current = true
      setSubmitting(true)
      setFeedback(null)

      const cleanCode = rawCode.replace(/\D/g, '').slice(0, 4)
      const revision = effectiveAssignment.play?.revision ?? 0
      const ownCode = effectiveAssignment.validationCode != null ? String(effectiveAssignment.validationCode) : ''

      try {
        const outcome = await submitLetrasCode({
          gameId,
          playerToken,
          code: cleanCode,
          revision,
          requestId: nextLetrasRequestId('code'),
          language,
        })

        if (outcome.ok) {
          if (ownCode && cleanCode === ownCode) {
            setOwnStickerStuck(true)
          }
          applyRefreshOutcome(outcome.refreshed)
          const finished = Boolean(
            outcome.refreshed.assignment?.validated || outcome.refreshed.assignment?.play?.phase === 'finished',
          )
          setFeedback({
            kind: finished ? 'finished' : 'added',
            message: finished
              ? (language === 'en' ? 'Album completed!' : '¡Álbum completado!')
              : (language === 'en' ? 'Sticker stuck in the album!' : '¡Cromo pegado en el álbum!'),
          })
        } else {
          if (outcome.refreshed) {
            applyRefreshOutcome(outcome.refreshed)
          }
          setFeedback(outcome.feedback)
        }
      } finally {
        busyRef.current = false
        setSubmitting(false)
      }
    },
    [enabled, gameId, playerToken, effectiveAssignment, language, applyRefreshOutcome],
  )

  const resetWord = useCallback(async () => {
    if (!enabled || !gameId || !playerToken || !effectiveAssignment || validated) return
    if (busyRef.current) return
    busyRef.current = true
    setSubmitting(true)
    setFeedback(null)

    const revision = effectiveAssignment.play?.revision ?? 0
    try {
      const outcome = await resetLetrasProgress({
        gameId,
        playerToken,
        revision,
        requestId: nextLetrasRequestId('reset'),
        language,
      })
      if (outcome.ok) {
        applyRefreshOutcome(outcome.refreshed)
        const nowFinished = Boolean(
          outcome.refreshed.assignment?.validated || outcome.refreshed.assignment?.play?.phase === 'finished',
        )
        if (!nowFinished) {
          setOwnStickerStuck(false)
          setFeedback({
            kind: 'reset',
            message: language === 'en' ? 'Album cleared. Start again!' : 'Álbum reiniciado. ¡Vuelve a empezar!',
          })
        }
      } else {
        if (outcome.refreshed) applyRefreshOutcome(outcome.refreshed)
        setFeedback(outcome.feedback)
      }
    } finally {
      busyRef.current = false
      setSubmitting(false)
    }
  }, [enabled, gameId, playerToken, effectiveAssignment, validated, language, applyRefreshOutcome])

  const handleWebglRecoveryReset = useCallback(async (): Promise<WebglRecoveryResetResult> => {
    if (!enabled || !gameId || !playerToken) {
      return { ok: true, preservedConfirmed: false }
    }
    const failMsg = language === 'en'
      ? 'Could not verify or reset your incomplete word on the server. Try again.'
      : 'No pudimos verificar o reiniciar tu palabra incompleta en el servidor. Inténtalo de nuevo.'

    // Step 1: Always inspect latest authoritative server state first
    let refreshed: Awaited<ReturnType<typeof refreshLetrasPlayerState>>
    try {
      refreshed = await refreshLetrasPlayerState({ gameId, playerToken })
    } catch {
      return { ok: false, preservedConfirmed: false, errorMessage: failMsg }
    }

    const serverConfirmedFinished = Boolean(
      refreshed.assignment?.validated || refreshed.assignment?.play?.phase === 'finished',
    )
    if (serverConfirmedFinished) {
      applyRefreshOutcome(refreshed)
      return { ok: true, preservedConfirmed: true }
    }

    const currentPlay = sanitizeLetrasPlayState(refreshed.assignment?.play, normalizedWord, false)
    const hasIncompleteProgress = currentPlay.slots.some((slot) => slot !== null)
    if (!hasIncompleteProgress) {
      applyRefreshOutcome(refreshed)
      setOwnStickerStuck(false)
      return { ok: true, preservedConfirmed: false }
    }

    // Step 2: Incomplete progress exists — reset on server before unlocking 3D stage
    const resetOutcome = await resetLetrasProgress({
      gameId,
      playerToken,
      revision: currentPlay.revision,
      requestId: nextLetrasRequestId('webgl-reset'),
      language,
    })

    if (!resetOutcome.ok) {
      if (resetOutcome.refreshed) {
        const recoveredFinished = Boolean(
          resetOutcome.refreshed.assignment?.validated
            || resetOutcome.refreshed.assignment?.play?.phase === 'finished',
        )
        applyRefreshOutcome(resetOutcome.refreshed)
        if (recoveredFinished) {
          return { ok: true, preservedConfirmed: true }
        }
      }
      return {
        ok: false,
        preservedConfirmed: false,
        errorMessage: resetOutcome.feedback.message || failMsg,
      }
    }

    const afterFinished = Boolean(
      resetOutcome.refreshed.assignment?.validated
        || resetOutcome.refreshed.assignment?.play?.phase === 'finished',
    )
    applyRefreshOutcome(resetOutcome.refreshed)
    if (!afterFinished) {
      setOwnStickerStuck(false)
      setFeedback({
        kind: 'reset',
        message: language === 'en'
          ? '3D view restored. Your incomplete word was restarted.'
          : 'Vista 3D recuperada. Tu palabra incompleta se reinició.',
      })
    }
    return { ok: true, preservedConfirmed: afterFinished }
  }, [enabled, gameId, playerToken, normalizedWord, language, applyRefreshOutcome])

  const play = useMemo<LetrasPlayState>(() => {
    const sanitized = sanitizeLetrasPlayState(effectiveAssignment?.play, normalizedWord, validated)
    return {
      ...sanitized,
      ownStickerStuck: validated || ownStickerStuck,
      lastStuckIndex,
    }
  }, [effectiveAssignment?.play, normalizedWord, validated, ownStickerStuck, lastStuckIndex])

  const result = useMemo<LetrasStageResult | null>(() => {
    if (!validated) return null
    return {
      validated: true,
      objectiveWord: normalizedWord,
      slots: play.slots.map((s, idx) => s ?? normalizedWord[idx] ?? ''),
    }
  }, [validated, normalizedWord, play.slots])

  return {
    assignment: effectiveAssignment,
    ownLetter: effectiveAssignment?.letter ?? null,
    play,
    validated,
    result,
    feedback,
    submitting,
    recovering,
    prizes,
    nativePrizes,
    prizeNotification,
    prizeUnavailable,
    prizeCatalog,
    prizeOutcome,
    prizesLoading,
    prizesError,
    submitCode,
    resetWord,
    recoverStatus,
    handleWebglRecoveryReset,
  }
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  Empareja2Assignment,
  NativePrizeAward,
  PlayerPrize,
  PrizeNotification,
  PlayerResponse,
} from '../../api/publicApi'
import type { PrizeOutcome } from '../../core/gameRuntime/contract'
import type { PrizeCatalog } from '../../core/prizes'
import {
  fetchEmpareja2CatalogPage,
  isEmpareja2Assignment,
  mergeEmpareja2Prizes,
  refreshEmpareja2PlayerState,
  toEmpareja2AssignmentState,
  validateEmpareja2Pair,
} from './empareja2Adapter'
import type {
  Empareja2AssignmentState,
  Empareja2CatalogPair,
  Empareja2StageResult,
  Empareja2ValidationFeedback,
} from './empareja2Types'
import { participantPair } from './storyCards'

const CATALOG_PAGE_LIMIT = 6
const PRIZE_POLL_MS = 30000
const PENDING_POLL_MS = 10000
const SEARCH_POLL_MS = 2000

export interface UseEmpareja2ControllerOptions {
  enabled: boolean
  searching: boolean
  gameId: string
  playerToken: string | null
  initialAssignment: Empareja2Assignment | null
  initialPrizeCatalog?: PrizeCatalog
  language: 'es' | 'en'
  onValidated?: () => void
  onAssignmentSynced?: (assignment: Empareja2Assignment) => void
}

export interface Empareja2ControllerState {
  catalogPairs: Empareja2CatalogPair[]
  catalogStatus: 'idle' | 'loading' | 'ready' | 'error'
  assignment: Empareja2AssignmentState | null
  validated: boolean
  result: Empareja2StageResult | null
  validationFeedback: Empareja2ValidationFeedback | null
  submittingValidation: boolean
  recoveringStatus: boolean
  prizes: PlayerPrize[]
  nativePrizes: NativePrizeAward[]
  prizeNotification?: PrizeNotification
  prizeUnavailable: NonNullable<PlayerResponse['prizeUnavailable']>
  prizeCatalog?: PrizeCatalog
  prizeOutcome: PrizeOutcome
  prizesLoading: boolean
  prizesError: boolean
  submitPartnerCode: (partnerCode: string) => Promise<void>
  recoverStatus: () => Promise<void>
}

export function useEmpareja2Controller({
  enabled,
  searching,
  gameId,
  playerToken,
  initialAssignment,
  initialPrizeCatalog,
  language,
  onValidated,
  onAssignmentSynced,
}: UseEmpareja2ControllerOptions): Empareja2ControllerState {
  const [catalogPairs, setCatalogPairs] = useState<Empareja2CatalogPair[]>([])
  const [catalogStatus, setCatalogStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [serverAssignment, setServerAssignment] = useState<Empareja2Assignment | null>(initialAssignment)
  const [validationFeedback, setValidationFeedback] = useState<Empareja2ValidationFeedback | null>(null)
  const [submittingValidation, setSubmittingValidation] = useState(false)
  const [recoveringStatus, setRecoveringStatus] = useState(false)
  const [prizes, setPrizes] = useState<PlayerPrize[]>([])
  const [nativePrizes, setNativePrizes] = useState<NativePrizeAward[]>([])
  const [prizeNotification, setPrizeNotification] = useState<PrizeNotification | undefined>(undefined)
  const [prizeUnavailable, setPrizeUnavailable] = useState<NonNullable<PlayerResponse['prizeUnavailable']>>([])
  const [prizeCatalog, setPrizeCatalog] = useState<PrizeCatalog | undefined>(initialPrizeCatalog)
  const [prizeOutcome, setPrizeOutcome] = useState<PrizeOutcome>('pending')
  const [prizesLoading, setPrizesLoading] = useState(false)
  const [prizesError, setPrizesError] = useState(false)

  const submittingRef = useRef(false)
  const onValidatedRef = useRef(onValidated)
  const onAssignmentSyncedRef = useRef(onAssignmentSynced)
  onValidatedRef.current = onValidated
  onAssignmentSyncedRef.current = onAssignmentSynced

  // onValidated remounts the prize panel, so it must not repeat on every refresh.
  const validatedNotifiedRef = useRef(false)
  const syncedRef = useRef(false)
  const pendingQrRef = useRef(false)
  pendingQrRef.current = prizes.some((prize) => !prize.delivered) || prizeOutcome === 'pending'
    || nativePrizes.some(prize => prize.state === 'available' && prize.token)
  const notifyValidated = useCallback(() => {
    if (validatedNotifiedRef.current) return
    validatedNotifiedRef.current = true
    onValidatedRef.current?.()
  }, [])
  useEffect(() => {
    validatedNotifiedRef.current = false
    syncedRef.current = false
  }, [gameId, playerToken])

  useEffect(() => {
    if (initialAssignment && isEmpareja2Assignment(initialAssignment)) {
      setServerAssignment((prev) => {
        if (!prev) return initialAssignment
        // Preserve confirmed validated state if already known
        return {
          ...initialAssignment,
          validated: Boolean(prev.validated || initialAssignment.validated),
        }
      })
    } else if (!initialAssignment && !playerToken) {
      setServerAssignment(null)
    }
  }, [initialAssignment, playerToken])

  useEffect(() => {
    if (initialPrizeCatalog !== undefined) {
      setPrizeCatalog((prev) => prev ?? initialPrizeCatalog)
    }
  }, [initialPrizeCatalog])

  const effectiveAssignment = serverAssignment ?? initialAssignment
  const validated = Boolean(effectiveAssignment?.validated)

  // Keep the preview available through session recovery and the assignment reveal.
  useEffect(() => {
    if (!enabled || !gameId || validated) return
    let cancelled = false
    let refreshTimer: number | null = null
    let nextOffset = 0

    const loadCatalog = async (offset: number, append: boolean) => {
      if (!append) setCatalogStatus('loading')
      try {
        const page = await fetchEmpareja2CatalogPage({
          gameId,
          offset,
          limit: CATALOG_PAGE_LIMIT,
        })
        if (cancelled) return
        setCatalogPairs((prev) => (append ? [...prev, ...page.pairs] : page.pairs))
        setCatalogStatus('ready')
        nextOffset = page.hasMore ? page.offset + page.pairs.length : 0

        // Refresh signed image URLs before expiration (at 75% of TTL, min 45s)
        const refreshMs = Math.max(45000, Math.floor(page.expiresIn * 750))
        refreshTimer = window.setTimeout(() => {
          if (!cancelled) void loadCatalog(nextOffset, false)
        }, refreshMs)
      } catch {
        if (cancelled) return
        setCatalogStatus('error')
      }
    }

    void loadCatalog(0, false)
    return () => {
      cancelled = true
      if (refreshTimer !== null) window.clearTimeout(refreshTimer)
    }
  }, [enabled, gameId, validated])

  const applyRefreshOutcome = useCallback((refreshed: Awaited<ReturnType<typeof refreshEmpareja2PlayerState>>) => {
    if (refreshed.assignment) {
      setServerAssignment((prev) => {
        const nextAssignment = prev && prev.playerId === refreshed.assignment!.playerId && prev.validated
          ? { ...refreshed.assignment!, validated: true }
          : refreshed.assignment!
        onAssignmentSyncedRef.current?.(nextAssignment)
        return nextAssignment
      })
      if (refreshed.assignment.validated) {
        setValidationFeedback({ kind: 'validated' })
        notifyValidated()
      } else {
        validatedNotifiedRef.current = false
      }
    }
    setPrizes((prev) => mergeEmpareja2Prizes(prev, refreshed.prizes))
    setNativePrizes(refreshed.nativePrizes)
    setPrizeNotification(refreshed.prizeNotification)
    setPrizeUnavailable(refreshed.prizeUnavailable)
    if (refreshed.prizeCatalog !== undefined) {
      setPrizeCatalog(refreshed.prizeCatalog)
    }
    setPrizeOutcome(refreshed.prizeOutcome)
    setPrizesError(false)
    setPrizesLoading(false)
  }, [notifyValidated])

  const recoverStatus = useCallback(async () => {
    if (!enabled || !gameId || !playerToken) return
    setRecoveringStatus(true)
    setPrizesLoading(true)
    try {
      const refreshed = await refreshEmpareja2PlayerState({ gameId, playerToken })
      applyRefreshOutcome(refreshed)
      if (!refreshed.assignment?.validated) {
        setValidationFeedback(null)
      }
    } catch {
      setPrizesError(true)
      setPrizesLoading(false)
    } finally {
      setRecoveringStatus(false)
    }
  }, [enabled, gameId, playerToken, applyRefreshOutcome])

  // Sync confirmed server state on mount/session restore and poll prizes while validated
  useEffect(() => {
    if (!enabled || !gameId || !playerToken) return
    let cancelled = false

    let inFlight = false
    const sync = async () => {
      if (cancelled || inFlight || submittingRef.current) return
      inFlight = true
      // Background refreshes stay silent so the panel does not flicker.
      if (!syncedRef.current) setPrizesLoading(true)
      syncedRef.current = true
      try {
        const refreshed = await refreshEmpareja2PlayerState({ gameId, playerToken })
        if (!cancelled) applyRefreshOutcome(refreshed)
      } catch {
        if (!cancelled) {
          setPrizesLoading(false)
          setPrizesError(true)
        }
      } finally {
        inFlight = false
      }
    }

    void sync()

    // Until validated, poll faster so the partner's phone moves on once the pair is validated elsewhere.
    const pollId = window.setInterval(() => {
      if (validated && !pendingQrRef.current) return
      if (document.visibilityState === 'visible') void sync()
    }, validated ? PRIZE_POLL_MS : searching ? SEARCH_POLL_MS : PENDING_POLL_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void sync()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('participant-quiz-completed', onVisible)

    return () => {
      cancelled = true
      window.clearInterval(pollId)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('participant-quiz-completed', onVisible)
    }
  }, [enabled, gameId, playerToken, validated, searching, applyRefreshOutcome])

  const submitPartnerCode = useCallback(async (partnerCode: string) => {
    if (!enabled || !gameId || !playerToken || !effectiveAssignment) return
    if (submittingRef.current) return

    const ownCode = effectiveAssignment.validationCode != null
      ? String(effectiveAssignment.validationCode)
      : ''

    submittingRef.current = true
    setSubmittingValidation(true)
    setValidationFeedback(null)

    try {
      const outcome = await validateEmpareja2Pair({
        gameId,
        playerToken,
        ownCode,
        partnerCode,
        language,
      })

      if (outcome.ok) {
        if (outcome.refreshed) {
          applyRefreshOutcome(outcome.refreshed)
        } else {
          setServerAssignment((prev) => (prev ? { ...prev, validated: true } : effectiveAssignment ? { ...effectiveAssignment, validated: true } : null))
          setValidationFeedback({ kind: 'validated' })
          notifyValidated()
          // Fetch authoritative prizes right after confirmation
          void recoverStatus()
        }
      } else {
        setValidationFeedback(outcome.feedback)
      }
    } finally {
      submittingRef.current = false
      setSubmittingValidation(false)
    }
  }, [enabled, gameId, playerToken, effectiveAssignment, language, applyRefreshOutcome, recoverStatus, notifyValidated])

  const displayPairs = useMemo(() => catalogPairs.map(participantPair), [catalogPairs])
  const assignmentState = useMemo(() => {
    if (!effectiveAssignment) return null
    const state = toEmpareja2AssignmentState(effectiveAssignment)
    const [yourCharacter, partnerCharacter] = participantPair({
      characters: [state.yourCharacter, state.partnerCharacter],
    }).characters
    return { ...state, yourCharacter, partnerCharacter }
  }, [effectiveAssignment])

  const result = useMemo<Empareja2StageResult | null>(() => {
    if (!effectiveAssignment || !validated) return null
    return {
      validated: true,
      yourCharacterName: effectiveAssignment.characterName,
      partnerCharacterName: effectiveAssignment.partnerCharacterName,
    }
  }, [effectiveAssignment, validated])

  return {
    catalogPairs: displayPairs,
    catalogStatus,
    assignment: assignmentState,
    validated,
    result,
    validationFeedback,
    submittingValidation,
    recoveringStatus,
    prizes,
    nativePrizes,
    prizeNotification,
    prizeUnavailable,
    prizeCatalog,
    prizeOutcome,
    prizesLoading,
    prizesError,
    submitPartnerCode,
    recoverStatus,
  }
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PublicApiError, type BasketAssignment } from '../../api/publicApi'
import type { GameStagePhase } from '../../core/gameRuntime/contract'
import {
  DEFAULT_BASKET_CONFIG,
  basketShotFromGesture,
  replayBasketShots,
  validateBasketShots,
  type BasketConfig,
  type BasketShot,
} from './basketLogic'
import {
  basketAttemptStorageKey,
  clearBasketAttemptRecord,
  persistBasketAttemptRecord,
  readBasketAttemptRecord,
  type BasketAttemptRecord,
} from './basketAttemptStorage'

function createAttemptId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `basket-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function gestureToSample(input: BasketShotGestureInput, atMs: number) {
  return {
    deltaX: input.endX - input.startX,
    upwardPixels: input.startY - input.endY,
    width: input.viewportWidth,
    height: input.viewportHeight,
    durationMs: Math.max(1, input.durationMs),
    atMs,
  }
}
import { finishBasketAttempt, fixedBasketConfig, startBasketAttempt, validBasketClock } from './basketAdapter'
import type {
  BasketShotGestureInput,
  BasketShotOutcome,
  BasketStageConfig,
  BasketStageResult,
  BasketStageStatus,
} from './basketTypes'

type TranslateFn = (es: string, en?: string) => string

export type UseBasketAttemptControllerArgs = {
  enabled: boolean
  gameId: string
  playerToken: string | null
  config: BasketConfig | undefined
  assignment: BasketAssignment | null
  startSupported: boolean
  finishSupported: boolean
  canStart: boolean
  prizeState: 'open' | 'closing' | 'closed'
  recoveryLatencyMs: number
  t: TranslateFn
  onFinished?: (result: BasketStageResult) => void
}

export type BasketControllerState = {
  stagePhase: GameStagePhase
  stageConfig: BasketStageConfig
  result: BasketStageResult | null
  submissionError: string | null
  status: BasketStageStatus
  startOrRetry: () => void
  retrySubmit: () => void
}

type InitOutcome = {
  status: BasketStageStatus
  attemptId: string | null
  shots: BasketShot[]
  elapsedMs: number
  clockBaseMs: number | null
  error: string | null
  result: BasketStageResult | null
}

function buildInitialState(
  gameId: string,
  assignment: BasketAssignment,
  config: BasketConfig | undefined,
  startSupported: boolean,
  finishSupported: boolean,
  recoveryLatencyMs: number,
  t: TranslateFn,
): InitOutcome {
  const attempt = assignment.attempt
  if (attempt?.status === 'finished') {
    if (Number.isInteger(assignment.score) && (assignment.score ?? -1) >= 0) {
      return {
        status: 'finished',
        attemptId: attempt.attemptId,
        shots: [],
        elapsedMs: DEFAULT_BASKET_CONFIG.durationMs,
        clockBaseMs: null,
        error: null,
        result: { score: assignment.score!, rank: assignment.rank ?? null, shots: [] },
      }
    }
    return {
      status: 'blocked',
      attemptId: null,
      shots: [],
      elapsedMs: 0,
      clockBaseMs: null,
      error: t('Tu resultado confirmado no llegó completo. Recarga para comprobar tu estado.'),
      result: null,
    }
  }

  if (attempt?.status === 'expired') {
    return {
      status: 'expired',
      attemptId: attempt.attemptId,
      shots: [],
      elapsedMs: DEFAULT_BASKET_CONFIG.durationMs,
      clockBaseMs: null,
      error: null,
      result: { score: 0, rank: null, shots: [], expired: true },
    }
  }

  const storageKey = basketAttemptStorageKey(gameId, assignment.playerId)
  const stored = readBasketAttemptRecord(storageKey, gameId, assignment.playerId)
  if (stored.kind === 'invalid' || stored.kind === 'unavailable') {
    return {
      status: 'blocked',
      attemptId: null,
      shots: [],
      elapsedMs: 0,
      clockBaseMs: null,
      error: stored.kind === 'invalid'
        ? t('Los datos locales de tu intento están dañados. No se iniciará otro intento.')
        : t('Este navegador no permite guardar el intento. No se puede iniciar la partida.'),
      result: null,
    }
  }
  const localRecord = stored.kind === 'ok' ? stored.record : null

  if (attempt?.status === 'started') {
    if (!finishSupported) {
      return {
        status: 'blocked',
        attemptId: null,
        shots: [],
        elapsedMs: 0,
        clockBaseMs: null,
        error: t('El backend necesita actualizarse para guardar este intento. No se iniciará otro intento.'),
        result: null,
      }
    }
    if (!fixedBasketConfig(attempt.configSnapshot) || !validBasketClock(attempt.startedAt, attempt.serverNow, attempt.expiresAt)) {
      return {
        status: 'blocked',
        attemptId: null,
        shots: [],
        elapsedMs: 0,
        clockBaseMs: null,
        error: t('Los datos del intento activo no son válidos. No se iniciará otro intento.'),
        result: null,
      }
    }
    if (!localRecord || localRecord.attemptId !== attempt.attemptId) {
      return {
        status: 'blocked',
        attemptId: null,
        shots: [],
        elapsedMs: 0,
        clockBaseMs: null,
        error: t('Tu intento ya se inició y no se conservan sus lanzamientos en este navegador. No se puede iniciar otro intento.'),
        result: null,
      }
    }
    const elapsed = Math.max(0, Date.parse(attempt.serverNow) - Date.parse(attempt.startedAt) + Math.max(0, recoveryLatencyMs))
    return {
      status: 'playing',
      attemptId: attempt.attemptId,
      shots: localRecord.shots,
      elapsedMs: elapsed,
      clockBaseMs: elapsed,
      error: null,
      result: null,
    }
  }

  if (localRecord) {
    if (localRecord.phase === 'pending') {
      return {
        status: 'start-retry',
        attemptId: localRecord.attemptId,
        shots: [],
        elapsedMs: 0,
        clockBaseMs: null,
        error: t('Quedó un inicio pendiente sin confirmar. Reintenta con el mismo intento.'),
        result: null,
      }
    }
    return {
      status: 'blocked',
      attemptId: null,
      shots: [],
      elapsedMs: 0,
      clockBaseMs: null,
      error: t('Hay un intento local que no coincide con el estado del servidor. Recarga antes de continuar.'),
      result: null,
    }
  }

  if (!startSupported || !finishSupported) {
    return {
      status: 'blocked',
      attemptId: null,
      shots: [],
      elapsedMs: 0,
      clockBaseMs: null,
      error: t('El backend necesita actualizarse antes de empezar BASKET. Tu intento no se ha consumido.'),
      result: null,
    }
  }

  if (!fixedBasketConfig(config)) {
    return {
      status: 'blocked',
      attemptId: null,
      shots: [],
      elapsedMs: 0,
      clockBaseMs: null,
      error: t('No se ha recibido una configuración válida de BASKET.'),
      result: null,
    }
  }

  return {
    status: 'ready',
    attemptId: null,
    shots: [],
    elapsedMs: 0,
    clockBaseMs: null,
    error: null,
    result: null,
  }
}

function toStagePhase(status: BasketStageStatus): GameStagePhase {
  switch (status) {
    case 'playing':
      return 'playing'
    case 'sending':
    case 'finish-error':
      return 'submitting'
    case 'finished':
    case 'expired':
      return 'finished'
    default:
      return 'ready'
  }
}

export function useBasketAttemptController({
  enabled,
  gameId,
  playerToken,
  config,
  assignment,
  startSupported,
  finishSupported,
  canStart,
  prizeState,
  recoveryLatencyMs,
  t,
  onFinished,
}: UseBasketAttemptControllerArgs): BasketControllerState {
  const [status, setStatus] = useState<BasketStageStatus>('idle')
  const [attemptId, setAttemptId] = useState<string | null>(null)
  const [shots, setShots] = useState<BasketShot[]>([])
  const [elapsedMs, setElapsedMs] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<BasketStageResult | null>(null)

  const statusRef = useRef<BasketStageStatus>('idle')
  const attemptIdRef = useRef<string | null>(null)
  const shotsRef = useRef<BasketShot[]>([])
  const clockRef = useRef<{ baseMs: number; sinceMs: number } | null>(null)
  const finishInFlightRef = useRef(false)
  const startInFlightRef = useRef(false)
  const onFinishedRef = useRef(onFinished)
  const tRef = useRef(t)
  const activeKeyRef = useRef<string | null>(null)

  onFinishedRef.current = onFinished
  tRef.current = t
  statusRef.current = status
  attemptIdRef.current = attemptId
  shotsRef.current = shots

  const playerId = assignment?.playerId ?? null
  const attemptFingerprint = assignment?.attempt
    ? `${assignment.attempt.attemptId}:${assignment.attempt.status}:${assignment.attempt.serverNow}`
    : 'none'
  const sessionKey = enabled && assignment ? `${gameId}:${assignment.playerId}:${attemptFingerprint}` : null

  useEffect(() => {
    if (!enabled || !assignment) {
      activeKeyRef.current = null
      clockRef.current = null
      finishInFlightRef.current = false
      startInFlightRef.current = false
      setStatus('idle')
      setAttemptId(null)
      setShots([])
      setElapsedMs(0)
      setError(null)
      setResult(null)
      return
    }
    if (activeKeyRef.current === sessionKey) return
    activeKeyRef.current = sessionKey
    finishInFlightRef.current = false
    startInFlightRef.current = false

    const init = buildInitialState(
      gameId,
      assignment,
      config,
      startSupported,
      finishSupported,
      recoveryLatencyMs,
      tRef.current,
    )
    clockRef.current = init.clockBaseMs !== null
      ? { baseMs: init.clockBaseMs, sinceMs: performance.now() }
      : null
    setStatus(init.status)
    setAttemptId(init.attemptId)
    setShots(init.shots)
    setElapsedMs(init.elapsedMs)
    setError(init.error)
    setResult(init.result)
  }, [enabled, sessionKey, gameId, assignment, config, startSupported, finishSupported, recoveryLatencyMs])

  const currentElapsedMs = useCallback(() => {
    const clock = clockRef.current
    if (!clock) return 0
    return Math.max(0, clock.baseMs + (performance.now() - clock.sinceMs))
  }, [])

  const submitFinish = useCallback(async (id: string, submittedShots: BasketShot[]) => {
    if (!playerToken || playerId === null || finishInFlightRef.current) return
    finishInFlightRef.current = true
    setStatus('sending')
    setError(null)
    try {
      const response = await finishBasketAttempt(
        { gameId, playerToken, playerId, attemptId: id },
        submittedShots,
        tRef.current('El servidor no confirmó un resultado válido. Reintenta el mismo envío.'),
      )
      clearBasketAttemptRecord(basketAttemptStorageKey(gameId, playerId))
      const confirmed: BasketStageResult = {
        score: response.score,
        rank: response.rank,
        shots: submittedShots,
      }
      setResult(confirmed)
      setStatus('finished')
      onFinishedRef.current?.(confirmed)
    } catch (reason) {
      if (reason instanceof PublicApiError && reason.code === 'AttemptExpired') {
        const expiredResult: BasketStageResult = {
          score: 0,
          rank: null,
          shots: submittedShots,
          expired: true,
        }
        setResult(expiredResult)
        setStatus('expired')
        setError(null)
        onFinishedRef.current?.(expiredResult)
      } else {
        setStatus('finish-error')
        setError(reason instanceof Error ? reason.message : tRef.current('No se pudo guardar tu resultado. Reintenta el envío.'))
      }
    } finally {
      finishInFlightRef.current = false
    }
  }, [gameId, playerId, playerToken])

  useEffect(() => {
    if (!enabled || status !== 'playing') return
    const tick = () => {
      const nowMs = currentElapsedMs()
      setElapsedMs(nowMs)
      const id = attemptIdRef.current
      if (id && statusRef.current === 'playing' && !finishInFlightRef.current) {
        const currentShots = shotsRef.current
        const endMs = replayBasketShots(currentShots).technicalEndMs
        if (nowMs >= endMs) {
          void submitFinish(id, currentShots)
        }
      }
    }
    tick()
    const timer = window.setInterval(tick, 50)
    return () => window.clearInterval(timer)
  }, [enabled, status, currentElapsedMs, submitFinish])

  const startOrRetry = useCallback(() => {
    if (!enabled || !playerToken || playerId === null || startInFlightRef.current) return
    if (statusRef.current !== 'ready' && statusRef.current !== 'start-retry') return
    if (!canStart) {
      setError(
        prizeState === 'closed'
          ? tRef.current('La partida ya está cerrada. No se puede iniciar un intento nuevo.')
          : tRef.current('La partida está cerrando. No se puede iniciar un intento nuevo.'),
      )
      return
    }
    const id = attemptIdRef.current ?? createAttemptId()
    const storageKey = basketAttemptStorageKey(gameId, playerId)
    const pending: BasketAttemptRecord = {
      schemaVersion: 1,
      gameId,
      playerId,
      attemptId: id,
      phase: 'pending',
      configVersion: '1',
      shots: [],
    }
    if (!persistBasketAttemptRecord(storageKey, pending)) {
      setStatus('blocked')
      setError(tRef.current('No se pudo guardar el intento en este navegador. No se ha iniciado la partida.'))
      return
    }
    startInFlightRef.current = true
    setAttemptId(id)
    setStatus('starting')
    setError(null)
    const sentAt = performance.now()
    void startBasketAttempt(
      { gameId, playerToken, playerId, attemptId: id },
      tRef.current('El servidor no devolvió un inicio válido para BASKET.'),
    ).then((response) => {
      const requestMs = Math.max(0, performance.now() - sentAt)
      const startedRecord: BasketAttemptRecord = {
        ...pending,
        phase: 'started',
        startedAt: response.startedAt,
        serverNow: response.serverNow,
        expiresAt: response.expiresAt,
      }
      if (!persistBasketAttemptRecord(storageKey, startedRecord)) {
        setStatus('blocked')
        setError(tRef.current('El intento empezó en el servidor, pero no se pudo actualizar este navegador.'))
        return
      }
      const initialElapsed = Math.max(0, Date.parse(response.serverNow) - Date.parse(response.startedAt) + requestMs)
      clockRef.current = { baseMs: initialElapsed, sinceMs: performance.now() }
      setShots([])
      setElapsedMs(initialElapsed)
      setStatus('playing')
    }).catch((reason) => {
      setStatus('start-retry')
      setError(reason instanceof Error ? reason.message : tRef.current('No se pudo confirmar el inicio de la partida.'))
    }).finally(() => {
      startInFlightRef.current = false
    })
  }, [enabled, playerToken, playerId, canStart, prizeState, gameId])

  const handleShoot = useCallback((input: BasketShotGestureInput): BasketShotOutcome => {
    if (statusRef.current !== 'playing' || playerId === null) return { accepted: false }
    const id = attemptIdRef.current
    if (!id) return { accepted: false }
    const atMs = Math.round(currentElapsedMs())
    if (atMs >= DEFAULT_BASKET_CONFIG.durationMs) return { accepted: false }
    const shot = basketShotFromGesture(gestureToSample(input, atMs))
    if (!shot) {
      return { accepted: false, feedback: tRef.current('Desliza hacia arriba para lanzar.') }
    }
    const nextShots = [...shotsRef.current, shot]
    if (!validateBasketShots(nextShots)) {
      return { accepted: false, feedback: tRef.current('Espera al siguiente balón.') }
    }
    const storageKey = basketAttemptStorageKey(gameId, playerId)
    const stored = readBasketAttemptRecord(storageKey, gameId, playerId)
    const record: BasketAttemptRecord = stored.kind === 'ok' && stored.record.attemptId === id
      ? { ...stored.record, phase: 'started', shots: nextShots }
      : { schemaVersion: 1, gameId, playerId, attemptId: id, phase: 'started', configVersion: '1', shots: nextShots }
    if (!persistBasketAttemptRecord(storageKey, record)) {
      return {
        accepted: false,
        feedback: tRef.current('No se pudo guardar el lanzamiento en este navegador. No se ha registrado.'),
      }
    }
    shotsRef.current = nextShots
    setShots(nextShots)
    return { accepted: true, shot }
  }, [currentElapsedMs, gameId, playerId])

  const retrySubmit = useCallback(() => {
    const id = attemptIdRef.current
    if (statusRef.current === 'finish-error' && id) {
      void submitFinish(id, shotsRef.current)
    }
  }, [submitFinish])

  const stageConfig: BasketStageConfig = useMemo(() => ({
    status,
    canStart,
    prizeState,
    elapsedMs,
    durationMs: DEFAULT_BASKET_CONFIG.durationMs,
    shots,
    errorMessage: error,
    onShoot: handleShoot,
  }), [status, canStart, prizeState, elapsedMs, shots, error, handleShoot])

  return {
    stagePhase: toStagePhase(status),
    stageConfig,
    result,
    submissionError: status === 'finish-error' ? error : null,
    status,
    startOrRetry,
    retrySubmit,
  }
}

export function useLocalBasketPreviewController(t: TranslateFn): BasketControllerState & { reset: () => void } {
  const [status, setStatus] = useState<BasketStageStatus>('ready')
  const [shots, setShots] = useState<BasketShot[]>([])
  const [elapsedMs, setElapsedMs] = useState(0)
  const [result, setResult] = useState<BasketStageResult | null>(null)

  const statusRef = useRef<BasketStageStatus>('ready')
  const shotsRef = useRef<BasketShot[]>([])
  const startedAtRef = useRef<number | null>(null)
  const tRef = useRef(t)

  statusRef.current = status
  shotsRef.current = shots
  tRef.current = t

  const currentElapsedMs = useCallback(() => {
    if (startedAtRef.current === null) return 0
    return Math.max(0, performance.now() - startedAtRef.current)
  }, [])

  useEffect(() => {
    if (status !== 'playing') return
    const timer = window.setInterval(() => {
      const nowMs = currentElapsedMs()
      setElapsedMs(nowMs)
      const currentShots = shotsRef.current
      const replay = replayBasketShots(currentShots)
      if (nowMs >= replay.technicalEndMs) {
        setResult({ score: replay.score, rank: null, shots: currentShots })
        setStatus('finished')
      }
    }, 50)
    return () => window.clearInterval(timer)
  }, [status, currentElapsedMs])

  const start = useCallback(() => {
    startedAtRef.current = performance.now()
    shotsRef.current = []
    setShots([])
    setElapsedMs(0)
    setResult(null)
    setStatus('playing')
  }, [])

  const reset = useCallback(() => {
    startedAtRef.current = null
    shotsRef.current = []
    setShots([])
    setElapsedMs(0)
    setResult(null)
    setStatus('ready')
  }, [])

  const handleShoot = useCallback((input: BasketShotGestureInput): BasketShotOutcome => {
    if (statusRef.current !== 'playing') return { accepted: false }
    const atMs = Math.round(currentElapsedMs())
    if (atMs >= DEFAULT_BASKET_CONFIG.durationMs) return { accepted: false }
    const shot = basketShotFromGesture(gestureToSample(input, atMs))
    if (!shot) {
      return { accepted: false, feedback: tRef.current('Desliza hacia arriba para lanzar.') }
    }
    const nextShots = [...shotsRef.current, shot]
    if (!validateBasketShots(nextShots)) {
      return { accepted: false, feedback: tRef.current('Espera al siguiente balón.') }
    }
    shotsRef.current = nextShots
    setShots(nextShots)
    return { accepted: true, shot }
  }, [currentElapsedMs])

  const stageConfig: BasketStageConfig = useMemo(() => ({
    status,
    canStart: true,
    prizeState: 'open',
    elapsedMs,
    durationMs: DEFAULT_BASKET_CONFIG.durationMs,
    shots,
    onShoot: handleShoot,
    onResetPreview: reset,
    previewMode: true,
  }), [status, elapsedMs, shots, handleShoot, reset])

  return {
    stagePhase: toStagePhase(status),
    stageConfig,
    result,
    submissionError: null,
    status,
    startOrRetry: start,
    retrySubmit: () => {},
    reset,
  }
}

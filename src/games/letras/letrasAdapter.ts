import { PublicApiError, publicApi } from '../../api/publicApi'
import type {
  LetrasAssignment,
  MobilePlayState,
  NativePrizeAward,
  PlayerPrize,
  PlayerResponse,
  PrizeNotification,
} from '../../api/publicApi'
import type { PrizeOutcome } from '../../core/gameRuntime/contract'
import type { PrizeCatalog } from '../../core/prizes'
import { loadAssignment, savePlayerSession } from '../../core/participant/playerSession'
import {
  emptySlotsForWord,
  normalizeObjectiveWord,
  type LetrasFeedback,
  type LetrasPlayPhase,
  type LetrasPlayState,
} from './letrasTypes'

export function isLetrasAssignment(assignment: unknown): assignment is LetrasAssignment {
  if (!assignment || typeof assignment !== 'object') return false
  const candidate = assignment as Partial<LetrasAssignment>
  return candidate.gameType === 'LETRAS' || typeof candidate.letter === 'string'
}

export function deriveLetrasPrizeOutcome(response: PlayerResponse): PrizeOutcome {
  const explicit = response.prizeOutcome
  if (explicit === 'won' || explicit === 'lost' || explicit === 'pending' || explicit === 'not_applicable') {
    return explicit
  }
  const hasNative = (response.nativePrizes?.length ?? 0) > 0
  const hasLegacy = (response.prizes?.length ?? 0) > 0
  if (hasNative || hasLegacy) return 'won'
  if ((response.prizeUnavailable?.length ?? 0) > 0) return 'lost'
  const catalog = response.prizeCatalog
  if (catalog && (catalog.validation || catalog.raffle)) return 'pending'
  return 'not_applicable'
}

/** Keep the first pending token per kind so QR images stay stable across polls. */
export function mergeLetrasPrizes(prev: PlayerPrize[], next: PlayerPrize[]): PlayerPrize[] {
  return next.map((n) => {
    const old = prev.find((p) => p.kind === n.kind)
    if (old && !n.delivered && !old.delivered) {
      return { ...n, token: old.token }
    }
    return n
  })
}

export function sanitizeLetrasPlayState(
  rawPlay: MobilePlayState | null | undefined,
  objectiveWord: string,
  validated: boolean,
  prevSlots?: Array<string | null>,
): LetrasPlayState {
  const word = normalizeObjectiveWord(objectiveWord)
  const expectedLen = word.length
  const rawSlots = Array.isArray(rawPlay?.slots) ? rawPlay.slots : []
  const slots: Array<string | null> = Array.from({ length: expectedLen }, (_, idx) => {
    const val = rawSlots[idx]
    return typeof val === 'string' && val.trim() ? val.trim().toUpperCase() : null
  })

  if (validated && slots.some((s) => s === null)) {
    for (let i = 0; i < expectedLen; i += 1) {
      if (!slots[i]) slots[i] = word[i]
    }
  }

  let phase: LetrasPlayPhase = 'idle'
  if (validated || rawPlay?.phase === 'finished') {
    phase = 'finished'
  } else if (slots.some((s) => s !== null)) {
    phase = 'collecting'
  }

  let lastStuckIndex: number | null = null
  if (prevSlots && prevSlots.length === slots.length) {
    for (let i = 0; i < slots.length; i += 1) {
      if (!prevSlots[i] && slots[i]) {
        lastStuckIndex = i
        break
      }
    }
  }

  return {
    revision: typeof rawPlay?.revision === 'number' && Number.isFinite(rawPlay.revision) ? rawPlay.revision : 0,
    phase,
    slots,
    lastStuckIndex,
  }
}

export function nextLetrasRequestId(prefix = 'letras'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  return `${prefix}-${rand}`
}

export function mapLetrasApiError(code: string | undefined, message: string | undefined, language: 'es' | 'en'): string {
  const en = language === 'en'
  switch (code) {
    case 'InvalidCode':
      return en ? 'Enter a valid 4-digit code.' : 'Introduce un código válido de 4 dígitos.'
    case 'PlayerNotFound':
      return en ? 'Code not found in this game.' : 'Código no encontrado en esta partida.'
    case 'QuizNotCompleted':
      return en
        ? 'That player must complete the questionnaire first.'
        : 'Esa persona debe completar el cuestionario primero.'
    case 'AlreadyValidated':
      return en ? 'That code has already been validated.' : 'Ese código ya ha sido validado.'
    case 'DuplicateCode':
      return en ? 'You already added that person’s sticker.' : 'Ya has pegado el cromo de esa persona.'
    case 'LetterNotNeeded':
      return en
        ? 'That sticker’s letter is not needed for the remaining slots.'
        : 'La letra de ese cromo ya está completa o no forma parte de la palabra.'
    case 'OwnCodeRequired':
      return en
        ? 'Include your own sticker code to complete the word.'
        : 'Debes incluir tu propio código para completar la palabra.'
    case 'PlayChanged':
      return en
        ? 'Progress changed on the server. Syncing your album...'
        : 'El estado cambió en el servidor. Sincronizando tu álbum...'
    case 'GameInactive':
      return en ? 'This game is no longer active.' : 'Esta partida ya no está activa.'
    default:
      return message || (en ? 'Could not add that sticker. Try again.' : 'No se pudo pegar ese cromo. Inténtalo de nuevo.')
  }
}

export interface LetrasRefreshOutcome {
  assignment: LetrasAssignment | null
  prizes: PlayerPrize[]
  nativePrizes: NativePrizeAward[]
  prizeNotification?: PrizeNotification
  prizeUnavailable: NonNullable<PlayerResponse['prizeUnavailable']>
  prizeCatalog?: PrizeCatalog
  prizeOutcome: PrizeOutcome
}

function toRefreshOutcome(
  gameId: string,
  playerToken: string,
  response: PlayerResponse,
): LetrasRefreshOutcome {
  let assignment = isLetrasAssignment(response.assignment) ? response.assignment : null
  if (assignment) {
    const cached = loadAssignment(gameId)
    if (
      cached
      && isLetrasAssignment(cached)
      && cached.playerId === assignment.playerId
      && cached.validated
      && !assignment.validated
    ) {
      assignment = { ...assignment, validated: true }
    }
    savePlayerSession(gameId, playerToken, assignment)
  }
  return {
    assignment,
    prizes: response.prizes ?? [],
    nativePrizes: response.nativePrizes ?? [],
    prizeNotification: response.prizeNotification,
    prizeUnavailable: response.prizeUnavailable ?? [],
    prizeCatalog: response.prizeCatalog,
    prizeOutcome: deriveLetrasPrizeOutcome(response),
  }
}

export async function refreshLetrasPlayerState(params: {
  gameId: string
  playerToken: string
}): Promise<LetrasRefreshOutcome> {
  const response = await publicApi.getPlayer(params.playerToken, params.gameId)
  if (!response.ok || response.gameId !== params.gameId || response.gameType !== 'LETRAS' || !response.playerToken) {
    throw new Error('Invalid LETRAS player session response')
  }
  return toRefreshOutcome(params.gameId, params.playerToken, response)
}

export type LetrasActionOutcome =
  | { ok: true; refreshed: LetrasRefreshOutcome; recoveredFromServer?: boolean }
  | { ok: false; feedback: LetrasFeedback; refreshed?: LetrasRefreshOutcome }

export async function submitLetrasCode(params: {
  gameId: string
  playerToken: string
  code: string
  revision: number
  requestId: string
  language: 'es' | 'en'
}): Promise<LetrasActionOutcome> {
  const cleanCode = params.code.replace(/\D/g, '').slice(0, 4)
  if (!cleanCode) {
    return {
      ok: false,
      feedback: {
        kind: 'error',
        message: mapLetrasApiError('InvalidCode', undefined, params.language),
      },
    }
  }

  try {
    const response = await publicApi.play(
      params.gameId,
      params.playerToken,
      params.revision,
      params.requestId,
      { move: 'code', code: cleanCode },
    )
    return {
      ok: true,
      refreshed: toRefreshOutcome(params.gameId, params.playerToken, response),
    }
  } catch (error) {
    if (error instanceof PublicApiError && error.code === 'PlayChanged') {
      try {
        const refreshed = await refreshLetrasPlayerState({
          gameId: params.gameId,
          playerToken: params.playerToken,
        })
        return {
          ok: false,
          refreshed,
          feedback: {
            kind: 'network',
            message: mapLetrasApiError('PlayChanged', error.message, params.language),
          },
        }
      } catch {
        // Fall through to ambiguous
      }
    }

    if (error instanceof PublicApiError && error.status >= 400 && error.status < 500 && error.code !== 'PlayChanged') {
      return {
        ok: false,
        feedback: {
          kind: 'error',
          message: mapLetrasApiError(error.code, error.message, params.language),
        },
      }
    }

    // Network/5xx/ambiguous error: confirm latest server state before letting user retry
    try {
      const refreshed = await refreshLetrasPlayerState({
        gameId: params.gameId,
        playerToken: params.playerToken,
      })
      const newRev = refreshed.assignment?.play?.revision ?? 0
      if (refreshed.assignment?.validated || newRev > params.revision) {
        return { ok: true, refreshed, recoveredFromServer: true }
      }
      return {
        ok: false,
        refreshed,
        feedback: {
          kind: 'network',
          message: params.language === 'en'
            ? 'Connection error while adding the sticker. Please try again.'
            : 'Error de conexión al pegar el cromo. Inténtalo de nuevo.',
        },
      }
    } catch {
      return {
        ok: false,
        feedback: {
          kind: 'ambiguous',
          message: params.language === 'en'
            ? 'Could not confirm whether the sticker was saved. Check status before retrying.'
            : 'No pudimos confirmar si el cromo se guardó. Comprueba el estado antes de reintentar.',
        },
      }
    }
  }
}

export async function resetLetrasProgress(params: {
  gameId: string
  playerToken: string
  revision: number
  requestId: string
  language: 'es' | 'en'
}): Promise<LetrasActionOutcome> {
  try {
    const response = await publicApi.play(
      params.gameId,
      params.playerToken,
      params.revision,
      params.requestId,
      { move: 'reset' },
    )
    return {
      ok: true,
      refreshed: toRefreshOutcome(params.gameId, params.playerToken, response),
    }
  } catch (error) {
    if (error instanceof PublicApiError && error.code === 'PlayChanged') {
      try {
        const refreshed = await refreshLetrasPlayerState({
          gameId: params.gameId,
          playerToken: params.playerToken,
        })
        if (refreshed.assignment?.validated || refreshed.assignment?.play?.phase === 'finished') {
          return { ok: true, refreshed, recoveredFromServer: true }
        }
        return {
          ok: false,
          refreshed,
          feedback: {
            kind: 'network',
            message: mapLetrasApiError('PlayChanged', error.message, params.language),
          },
        }
      } catch {
        // Fall through to ambiguous
      }
    }
    if (error instanceof PublicApiError && error.status >= 400 && error.status < 500) {
      return {
        ok: false,
        feedback: {
          kind: 'error',
          message: mapLetrasApiError(error.code, error.message, params.language),
        },
      }
    }
    return {
      ok: false,
      feedback: {
        kind: 'ambiguous',
        message: params.language === 'en'
          ? 'Could not reset the album right now. Check status and retry.'
          : 'No se pudo reiniciar el álbum ahora mismo. Comprueba el estado y reintenta.',
      },
    }
  }
}

export interface LocalLetrasPreviewPlayer {
  code: string
  letter: string
  isOwn: boolean
}

export interface LocalLetrasPreviewAdapter {
  readonly objectiveWord: string
  readonly ownCode: number
  readonly ownLetter: string
  readonly roster: readonly LocalLetrasPreviewPlayer[]
  getState(): LetrasPlayState
  submitCode(
    code: string,
    language: 'es' | 'en',
  ): { ok: true; state: LetrasPlayState; completed: boolean } | { ok: false; state: LetrasPlayState; feedback: LetrasFeedback }
  reset(): LetrasPlayState
}

/**
 * Pure local preview adapter for admin previews.
 * Never calls publicApi, never writes localStorage, and never consumes real prizes.
 */
export function createLocalLetrasPreviewAdapter(rawWord?: string | null): LocalLetrasPreviewAdapter {
  const objectiveWord = normalizeObjectiveWord(rawWord)
  const letters = Array.from(objectiveWord)
  const roster: LocalLetrasPreviewPlayer[] = letters.map((letter, idx) => ({
    code: String(1001 + idx),
    letter,
    isOwn: idx === 0,
  }))
  const ownCode = 1001
  const ownLetter = letters[0] ?? 'S'

  let revision = 0
  let slots: Array<string | null> = emptySlotsForWord(objectiveWord)
  let usedCodes = new Set<string>()
  let ownStickerStuck = false
  let lastStuckIndex: number | null = null

  const snapshot = (): LetrasPlayState => {
    const filledCount = slots.filter(Boolean).length
    const finished = filledCount === letters.length
    return {
      revision,
      phase: finished ? 'finished' : filledCount > 0 ? 'collecting' : 'idle',
      slots: [...slots],
      ownStickerStuck: ownStickerStuck || finished,
      lastStuckIndex,
    }
  }

  return {
    objectiveWord,
    ownCode,
    ownLetter,
    roster,
    getState: snapshot,
    submitCode(code, language) {
      const clean = code.replace(/\D/g, '').slice(0, 4)
      const en = language === 'en'
      if (!clean) {
        return {
          ok: false,
          state: snapshot(),
          feedback: { kind: 'error', message: mapLetrasApiError('InvalidCode', undefined, language) },
        }
      }
      if (slots.every(Boolean)) {
        return { ok: true, state: snapshot(), completed: true }
      }
      const match = roster.find((p) => p.code === clean)
      if (!match) {
        return {
          ok: false,
          state: snapshot(),
          feedback: {
            kind: 'error',
            message: en
              ? `Simulated code not found. Try ${roster.map((r) => r.code).slice(0, 5).join(', ')}.`
              : `Código simulado no encontrado. Prueba con ${roster.map((r) => r.code).slice(0, 5).join(', ')}.`,
          },
        }
      }
      if (usedCodes.has(clean)) {
        return {
          ok: false,
          state: snapshot(),
          feedback: { kind: 'error', message: mapLetrasApiError('DuplicateCode', undefined, language) },
        }
      }
      const targetIndex = letters.findIndex((ch, idx) => ch === match.letter && slots[idx] === null)
      if (targetIndex < 0) {
        return {
          ok: false,
          state: snapshot(),
          feedback: { kind: 'error', message: mapLetrasApiError('LetterNotNeeded', undefined, language) },
        }
      }
      const nextSlots = [...slots]
      nextSlots[targetIndex] = match.letter
      const willFinish = nextSlots.every(Boolean)
      const nextOwnStuck = ownStickerStuck || match.isOwn
      if (willFinish && !nextOwnStuck) {
        return {
          ok: false,
          state: snapshot(),
          feedback: { kind: 'error', message: mapLetrasApiError('OwnCodeRequired', undefined, language) },
        }
      }

      slots = nextSlots
      usedCodes.add(clean)
      ownStickerStuck = nextOwnStuck
      lastStuckIndex = targetIndex
      revision += 1
      return { ok: true, state: snapshot(), completed: willFinish }
    },
    reset() {
      slots = emptySlotsForWord(objectiveWord)
      usedCodes = new Set<string>()
      ownStickerStuck = false
      lastStuckIndex = null
      revision += 1
      return snapshot()
    },
  }
}

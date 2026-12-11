import { PublicApiError, publicApi } from '../../api/publicApi'
import type {
  Empareja2Assignment,
  NativePrizeAward,
  PlayerPrize,
  PlayerResponse,
  PrizeNotification,
} from '../../api/publicApi'
import type { PrizeOutcome } from '../../core/gameRuntime/contract'
import type { PrizeCatalog } from '../../core/prizes'
import { loadAssignment, savePlayerSession } from '../../core/participant/playerSession'
import {
  EMPAREJA2_PREVIEW_SAMPLE_PAIRS,
  type Empareja2AssignmentState,
  type Empareja2CatalogPair,
  type Empareja2CharacterCard,
  type Empareja2ValidationFeedback,
} from './empareja2Types'

export function isEmpareja2Assignment(assignment: unknown): assignment is Empareja2Assignment {
  if (!assignment || typeof assignment !== 'object') return false
  const candidate = assignment as Partial<Empareja2Assignment>
  return typeof candidate.characterName === 'string' && typeof candidate.partnerCharacterName === 'string'
}

export function toEmpareja2AssignmentState(assignment: Empareja2Assignment): Empareja2AssignmentState {
  return {
    yourCharacter: {
      name: assignment.characterName,
      imageUrl: assignment.characterImageUrl ?? null,
    },
    partnerCharacter: {
      name: assignment.partnerCharacterName,
      imageUrl: assignment.partnerCharacterImageUrl ?? null,
    },
    validated: Boolean(assignment.validated),
  }
}

export function deriveEmpareja2PrizeOutcome(response: PlayerResponse): PrizeOutcome {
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
export function mergeEmpareja2Prizes(prev: PlayerPrize[], next: PlayerPrize[]): PlayerPrize[] {
  return next.map((n) => {
    const old = prev.find((p) => p.kind === n.kind)
    if (old && !n.delivered && !old.delivered) {
      return { ...n, token: old.token }
    }
    return n
  })
}

export interface Empareja2CatalogPageResult {
  pairs: Empareja2CatalogPair[]
  total: number
  offset: number
  limit: number
  hasMore: boolean
  expiresIn: number
}

function sanitizeCard(raw: { name?: unknown; imageUrl?: unknown } | null | undefined): Empareja2CharacterCard {
  const name = typeof raw?.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Personaje'
  const imageUrl = typeof raw?.imageUrl === 'string' && raw.imageUrl.trim() ? raw.imageUrl.trim() : null
  return { name, imageUrl }
}

export async function fetchEmpareja2CatalogPage(params: {
  gameId: string
  offset?: number
  limit?: number
}): Promise<Empareja2CatalogPageResult> {
  const res = await publicApi.getEmpareja2Catalog(params.gameId, {
    offset: params.offset ?? 0,
    limit: params.limit ?? 6,
  })
  const pairs: Empareja2CatalogPair[] = []
  for (const entry of res.pairs ?? []) {
    if (!Array.isArray(entry.characters) || entry.characters.length < 2) continue
    pairs.push({
      characters: [sanitizeCard(entry.characters[0]), sanitizeCard(entry.characters[1])],
    })
  }
  return {
    pairs,
    total: typeof res.total === 'number' ? res.total : pairs.length,
    offset: typeof res.offset === 'number' ? res.offset : (params.offset ?? 0),
    limit: typeof res.limit === 'number' ? res.limit : (params.limit ?? 6),
    hasMore: Boolean(res.hasMore),
    expiresIn: typeof res.expiresIn === 'number' && res.expiresIn > 0 ? res.expiresIn : 120,
  }
}

export interface Empareja2RefreshOutcome {
  assignment: Empareja2Assignment | null
  prizes: PlayerPrize[]
  nativePrizes: NativePrizeAward[]
  prizeNotification?: PrizeNotification
  prizeUnavailable: NonNullable<PlayerResponse['prizeUnavailable']>
  prizeCatalog?: PrizeCatalog
  prizeOutcome: PrizeOutcome
}

export async function refreshEmpareja2PlayerState(params: {
  gameId: string
  playerToken: string
}): Promise<Empareja2RefreshOutcome> {
  const response = await publicApi.getPlayer(params.playerToken, params.gameId)
  let assignment = isEmpareja2Assignment(response.assignment) ? response.assignment : null
  if (assignment) {
    const cached = loadAssignment(params.gameId)
    if (cached && isEmpareja2Assignment(cached) && cached.playerId === assignment.playerId && cached.validated && !assignment.validated) {
      assignment = { ...assignment, validated: true }
    }
    savePlayerSession(params.gameId, params.playerToken, assignment)
  }
  return {
    assignment,
    prizes: response.prizes ?? [],
    nativePrizes: response.nativePrizes ?? [],
    prizeNotification: response.prizeNotification,
    prizeUnavailable: response.prizeUnavailable ?? [],
    prizeCatalog: response.prizeCatalog,
    prizeOutcome: deriveEmpareja2PrizeOutcome(response),
  }
}

export type Empareja2ValidationOutcome =
  | {
      ok: true
      recoveredFromServer: boolean
      refreshed?: Empareja2RefreshOutcome
    }
  | {
      ok: false
      feedback: Empareja2ValidationFeedback
    }

export async function validateEmpareja2Pair(params: {
  gameId: string
  playerToken: string
  ownCode: string
  partnerCode: string
  language: 'es' | 'en'
}): Promise<Empareja2ValidationOutcome> {
  const { gameId, playerToken, ownCode, partnerCode, language } = params
  const codes = [ownCode.trim(), partnerCode.trim()].filter(Boolean)
  if (codes.length !== 2) {
    return {
      ok: false,
      feedback: {
        kind: 'wrong_pair',
        message: language === 'en'
          ? 'Enter both pair codes.'
          : 'Introduce los dos códigos de la pareja.',
      },
    }
  }

  try {
    const res = await publicApi.validate({ gameId, playerToken, codes })
    if (res.valid) {
      const cached = loadAssignment(gameId)
      if (cached && isEmpareja2Assignment(cached)) {
        savePlayerSession(gameId, playerToken, { ...cached, validated: true })
      }
      return { ok: true, recoveredFromServer: false }
    }
    return {
      ok: false,
      feedback: {
        kind: 'wrong_pair',
        message: res.message || (language === 'en'
          ? 'You are not the right pair.'
          : 'No sois la pareja correcta.'),
      },
    }
  } catch (error) {
    // Check if the server already persisted validation (e.g. partner validated or response dropped)
    try {
      const refreshed = await refreshEmpareja2PlayerState({ gameId, playerToken })
      if (refreshed.assignment?.validated) {
        return { ok: true, recoveredFromServer: true, refreshed }
      }
      if (error instanceof PublicApiError && error.status >= 400 && error.status < 500) {
        return {
          ok: false,
          feedback: {
            kind: 'wrong_pair',
            message: error.message || (language === 'en'
              ? 'Could not validate those codes.'
              : 'No se pudieron validar esos códigos.'),
          },
        }
      }
      return {
        ok: false,
        feedback: {
          kind: 'network',
          message: language === 'en'
            ? 'Connection error while validating. Please try again.'
            : 'Error de conexión al validar. Inténtalo de nuevo.',
        },
      }
    } catch {
      return {
        ok: false,
        feedback: {
          kind: 'ambiguous',
          message: language === 'en'
            ? 'Could not confirm whether validation succeeded. Check your status before retrying.'
            : 'No pudimos confirmar si la validación se completó. Comprueba el estado antes de reintentar.',
        },
      }
    }
  }
}

export type LocalEmpareja2PreviewSimulation = 'ok' | 'wrong_pair' | 'network' | 'ambiguous'

export interface LocalEmpareja2PreviewAdapter {
  readonly ownCode: number
  readonly expectedPartnerCode: string
  getCatalogPairs(): readonly Empareja2CatalogPair[]
  getAssignment(pairIndex?: number): Empareja2AssignmentState
  validate(
    partnerCode: string,
    mode: LocalEmpareja2PreviewSimulation,
    language: 'es' | 'en',
  ): { ok: true } | { ok: false; feedback: Empareja2ValidationFeedback }
}

/**
 * Pure local preview adapter for admin previews.
 * Never calls publicApi, never writes localStorage, and never consumes real prizes.
 */
export function createLocalEmpareja2PreviewAdapter(
  pairs?: readonly Empareja2CatalogPair[],
): LocalEmpareja2PreviewAdapter {
  const effectivePairs = pairs && pairs.length > 0 ? pairs : EMPAREJA2_PREVIEW_SAMPLE_PAIRS
  const ownCode = 1000
  const expectedPartnerCode = '1001'

  return {
    ownCode,
    expectedPartnerCode,
    getCatalogPairs() {
      return effectivePairs
    },
    getAssignment(pairIndex = 0) {
      const pair = effectivePairs[pairIndex % effectivePairs.length]
      return {
        yourCharacter: pair.characters[0],
        partnerCharacter: pair.characters[1],
        validated: false,
      }
    },
    validate(partnerCode, mode, language) {
      if (mode === 'network') {
        return {
          ok: false,
          feedback: {
            kind: 'network',
            message: language === 'en'
              ? 'Simulated connection error. Retry to continue.'
              : 'Error de conexión simulado. Reintenta para continuar.',
          },
        }
      }
      if (mode === 'ambiguous') {
        return {
          ok: false,
          feedback: {
            kind: 'ambiguous',
            message: language === 'en'
              ? 'Simulated ambiguous response. Press "Check status" to recover.'
              : 'Respuesta ambigua simulada. Pulsa «Comprobar estado» para recuperar.',
          },
        }
      }
      if (partnerCode.trim() === String(ownCode)) {
        return {
          ok: false,
          feedback: {
            kind: 'wrong_pair',
            message: language === 'en'
              ? 'Enter another person’s code.'
              : 'Introduce el código de otra persona.',
          },
        }
      }
      if (mode === 'wrong_pair' || partnerCode.trim() !== expectedPartnerCode) {
        return {
          ok: false,
          feedback: {
            kind: 'wrong_pair',
            message: language === 'en'
              ? `That is not your simulated partner’s code (${expectedPartnerCode}).`
              : `Ese código no es el de tu pareja simulada (${expectedPartnerCode}).`,
          },
        }
      }
      return { ok: true }
    },
  }
}

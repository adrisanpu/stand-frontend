import { PublicApiError, publicApi } from '../../api/publicApi'
import type { NativePrizeAward, PlayerResponse, PrizeNotification } from '../../api/publicApi'
import type { PrizeOutcome } from '../../core/gameRuntime/contract'
import { loadAssignment, savePlayerSession } from '../../core/participant/playerSession'
import {
  isRuletaAssignment,
  isRuletaResult,
  pickPreviewRuletaSpin,
} from './ruletaLogic'
import type { RuletaAssignment, RuletaResult, RuletaSettings } from './ruletaLogic'

export type RuletaSpinOutcome =
  | {
      ok: true
      result: RuletaResult
      recoveredFromServer?: boolean
    }
  | {
      ok: false
      code: 'NoPrizesAvailable' | 'RecoverableError'
      message: string
    }

export type RuletaRefreshOutcome = {
  assignment: RuletaAssignment | null
  nativePrizes: NativePrizeAward[]
  prizeNotification?: PrizeNotification
  prizeUnavailable: NonNullable<PlayerResponse['prizeUnavailable']>
  prizeOutcome: PrizeOutcome
}

function isNoPrizesError(error: unknown): boolean {
  if (!(error instanceof PublicApiError)) return false
  return error.status === 409 && (error.code === 'NoPrizesAvailable' || error.message.includes('NoPrizesAvailable'))
}

export function ruletaErrorMessage(error: unknown, language: 'es' | 'en'): string {
  if (isNoPrizesError(error)) {
    return language === 'en'
      ? 'No prizes are available right now.'
      : 'No hay premios disponibles en este momento.'
  }
  if (error instanceof PublicApiError && error.message && !/^HTTP \d+$/.test(error.message)) {
    return error.message
  }
  return language === 'en'
    ? 'Could not confirm your spin. Please try again.'
    : 'No se pudo confirmar tu giro. Inténtalo de nuevo.'
}

/**
 * Platform adapter for RULETA spins.
 * Keeps all network, token, session cache, recovery, and prize-verification logic
 * outside RuletaStage.
 */
export async function requestRuletaSpin(params: {
  gameId: string
  playerToken: string
  language: 'es' | 'en'
}): Promise<RuletaSpinOutcome> {
  const { gameId, playerToken, language } = params
  try {
    const result = await publicApi.spinRuleta(gameId, playerToken)
    if (!isRuletaResult(result)) {
      return {
        ok: false,
        code: 'RecoverableError',
        message: ruletaErrorMessage(null, language),
      }
    }
    const cached = loadAssignment(gameId)
    if (cached && isRuletaAssignment(cached)) {
      savePlayerSession(gameId, playerToken, { ...cached, result })
    }
    return { ok: true, result }
  } catch (error) {
    if (isNoPrizesError(error)) {
      return {
        ok: false,
        code: 'NoPrizesAvailable',
        message: ruletaErrorMessage(error, language),
      }
    }
    // Check if the spin was already persisted before the network/timeout failure.
    try {
      const recovered = await publicApi.getPlayer(playerToken, gameId)
      if (isRuletaAssignment(recovered.assignment) && isRuletaResult(recovered.assignment.result)) {
        savePlayerSession(gameId, playerToken, recovered.assignment)
        return {
          ok: true,
          result: recovered.assignment.result,
          recoveredFromServer: true,
        }
      }
    } catch {
      // Keep original error if recovery lookup also fails.
    }
    return {
      ok: false,
      code: 'RecoverableError',
      message: ruletaErrorMessage(error, language),
    }
  }
}

export function deriveRuletaPrizeOutcome(response: PlayerResponse): PrizeOutcome {
  const explicit = response.prizeOutcome
  if (explicit === 'won' || explicit === 'lost' || explicit === 'pending' || explicit === 'not_applicable') {
    return explicit
  }
  const awards = response.nativePrizes ?? []
  if (awards.length > 0) return 'won'
  return 'not_applicable'
}

export async function refreshRuletaPlayerState(params: {
  gameId: string
  playerToken: string
}): Promise<RuletaRefreshOutcome> {
  const response = await publicApi.getPlayer(params.playerToken, params.gameId)
  const assignment = isRuletaAssignment(response.assignment) ? response.assignment : null
  if (assignment) {
    savePlayerSession(params.gameId, params.playerToken, assignment)
  }
  return {
    assignment,
    nativePrizes: response.nativePrizes ?? [],
    prizeNotification: response.prizeNotification,
    prizeUnavailable: response.prizeUnavailable ?? [],
    prizeOutcome: deriveRuletaPrizeOutcome(response),
  }
}

export type LocalRuletaPreviewSpinResult =
  | {
      ok: true
      result: RuletaResult
      wonPrizeId: string | null
      prizeOutcome: PrizeOutcome
      remainingByPrizeId: Record<string, number>
    }
  | {
      ok: false
      code: 'NoPrizesAvailable'
      message: string
      remainingByPrizeId: Record<string, number>
    }

export type LocalRuletaPreviewAdapter = {
  spin: (language: 'es' | 'en') => LocalRuletaPreviewSpinResult
  getRemaining: () => Record<string, number>
  reset: (nextConfig?: RuletaSettings) => void
}

/**
 * Isolated local adapter for admin and public previews.
 * Never calls publicApi, never consumes real stock, and supports testing text panels,
 * prize panels, shared reservations, and NoPrizesAvailable states.
 */
export function createLocalRuletaPreviewAdapter(
  initialConfig: RuletaSettings,
  randomFn: () => number = Math.random,
): LocalRuletaPreviewAdapter {
  let currentConfig = initialConfig
  let remaining: Record<string, number> = buildInitialRemaining(initialConfig)

  function buildInitialRemaining(cfg: RuletaSettings): Record<string, number> {
    const map: Record<string, number> = {}
    const reservations = cfg.prizeReservations ?? {}
    for (const panel of cfg.panels) {
      if (!panel.sharedPrizeId) continue
      const qty = reservations[panel.sharedPrizeId]
      map[panel.sharedPrizeId] = typeof qty === 'number' && Number.isInteger(qty) && qty >= 0 ? qty : 1
    }
    return map
  }

  return {
    spin(language) {
      const selection = pickPreviewRuletaSpin(currentConfig, remaining, randomFn)
      if (!selection.ok) {
        return {
          ok: false,
          code: 'NoPrizesAvailable',
          message: language === 'en'
            ? 'No prizes are available right now (preview simulation).'
            : 'No hay premios disponibles en este momento (simulación de vista previa).',
          remainingByPrizeId: { ...remaining },
        }
      }
      if (selection.wonPrizeId && typeof remaining[selection.wonPrizeId] === 'number') {
        remaining = {
          ...remaining,
          [selection.wonPrizeId]: Math.max(0, remaining[selection.wonPrizeId] - 1),
        }
      }
      const hasAnyLinkedPrize = currentConfig.panels.some((panel) => Boolean(panel.sharedPrizeId))
      const prizeOutcome: PrizeOutcome = selection.wonPrizeId
        ? 'won'
        : hasAnyLinkedPrize
          ? 'lost'
          : 'not_applicable'
      return {
        ok: true,
        result: selection.result,
        wonPrizeId: selection.wonPrizeId,
        prizeOutcome,
        remainingByPrizeId: { ...remaining },
      }
    },
    getRemaining() {
      return { ...remaining }
    },
    reset(nextConfig) {
      if (nextConfig) currentConfig = nextConfig
      remaining = buildInitialRemaining(currentConfig)
    },
  }
}

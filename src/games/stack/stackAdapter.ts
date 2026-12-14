import {
  PublicApiError,
  isStackAssignment,
  publicApi,
  type PlayerResponse,
  type StackAssignment,
  type StackAttempt,
  type StackFinishResponse,
} from '../../api/publicApi'
import { savePlayerSession } from '../../core/participant/playerSession'
import { isStackConfig, type StackConfig, type StackPlacement } from './stackLogic'
import { clearPendingStackResult } from './stackResultStorage'

export function createStackAttemptId(): string {
  const bytes = new Uint8Array(16)
  window.crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export type StackStartOutcome =
  | {
      kind: 'started'
      attempt: StackAttempt
      configSnapshot: StackConfig
      storageWarning?: string
    }
  | {
      kind: 'recovered_player'
      player: PlayerResponse
      assignment: StackAssignment
    }
  | {
      kind: 'error'
      message: string
      retryable: boolean
      confirmed: boolean
    }

export type StackFinishOutcome =
  | {
      kind: 'finished'
      response: StackFinishResponse
      storageWarning?: string
    }
  | {
      kind: 'recovered_player'
      player: PlayerResponse
      assignment: StackAssignment
    }
  | {
      kind: 'error'
      message: string
      retryable: boolean
    }

function isNonRetryableClientError(cause: unknown): boolean {
  return (
    cause instanceof PublicApiError &&
    cause.status >= 400 &&
    cause.status < 500 &&
    cause.status !== 408 &&
    cause.status !== 429
  )
}

export async function startStackAttemptViaAdapter(params: {
  gameId: string
  playerToken: string
  assignment: StackAssignment
  attemptId: string
}): Promise<StackStartOutcome> {
  const { gameId, playerToken, assignment, attemptId } = params
  let confirmed = false
  try {
    const result = await publicApi.startStackAttempt({ gameId, playerToken, attemptId })
    confirmed = true
    if (
      result.ok !== true ||
      result.gameId !== gameId ||
      result.playerId !== assignment.playerId ||
      result.attemptId !== attemptId ||
      result.status !== 'started' ||
      result.configVersion !== '1' ||
      !isStackConfig(result.configSnapshot) ||
      typeof result.startedAt !== 'string' ||
      !Number.isFinite(Date.parse(result.startedAt))
    ) {
      throw new Error(
        'El inicio no devolvió las reglas del intento. No se iniciará otra partida; actualiza el backend y verifica tu estado.'
      )
    }

    const attempt: StackAttempt = {
      attemptId: result.attemptId,
      status: result.status,
      startedAt: result.startedAt,
      configVersion: result.configVersion,
    }

    let storageWarning: string | undefined
    try {
      savePlayerSession(gameId, playerToken, { ...assignment, attempt })
    } catch {
      storageWarning =
        'El intento ya está confirmado en el servidor, pero no se pudo actualizar la sesión de este navegador. No cierres ni recargues la partida.'
    }

    return {
      kind: 'started',
      attempt,
      configSnapshot: result.configSnapshot,
      storageWarning,
    }
  } catch (cause) {
    if (!confirmed && isNonRetryableClientError(cause)) {
      try {
        const player = await publicApi.getPlayer(playerToken, gameId)
        if (player.ok && player.assignment && isStackAssignment(player.assignment) && (player.assignment.attempt || player.assignment.score != null)) {
          return { kind: 'recovered_player', player, assignment: player.assignment }
        }
      } catch {
        // Fall through to report original error
      }
    }
    const rejected = isNonRetryableClientError(cause)
    const message =
      cause instanceof Error ? cause.message : 'No se pudo confirmar el inicio de la partida.'
    return {
      kind: 'error',
      message,
      retryable: !confirmed && !rejected,
      confirmed,
    }
  }
}

export async function finishStackAttemptViaAdapter(params: {
  gameId: string
  playerToken: string
  assignment: StackAssignment
  attemptId: string
  placements: readonly StackPlacement[]
  confirmedAttempt?: StackAttempt
}): Promise<StackFinishOutcome> {
  const { gameId, playerToken, assignment, attemptId, placements, confirmedAttempt } = params
  try {
    const result = await publicApi.finishStackAttempt({
      gameId,
      playerToken,
      attemptId,
      placements,
    })
    if (
      result.ok !== true ||
      result.gameId !== gameId ||
      result.playerId !== assignment.playerId ||
      result.attemptId !== attemptId ||
      result.status !== 'finished' ||
      result.configVersion !== '1' ||
      !Number.isSafeInteger(result.score) ||
      result.score < 0 ||
      (result.rank !== null && (!Number.isSafeInteger(result.rank) || result.rank < 1)) ||
      typeof result.scoreUpdatedAt !== 'string' ||
      !Number.isFinite(Date.parse(result.scoreUpdatedAt))
    ) {
      throw new Error('El servidor no confirmó un resultado válido. Reintenta el mismo envío.')
    }

    let storageWarning: string | undefined
    try {
      const attempt = confirmedAttempt ?? assignment.attempt
      if (attempt) {
        savePlayerSession(gameId, playerToken, {
          ...assignment,
          attempt: { ...attempt, status: 'finished', finishedAt: result.scoreUpdatedAt },
          score: result.score,
          rank: result.rank,
        })
      }
      clearPendingStackResult(gameId)
    } catch {
      storageWarning =
        'Resultado guardado en el servidor, pero no se pudo actualizar la copia de este navegador.'
    }

    return {
      kind: 'finished',
      response: result,
      storageWarning,
    }
  } catch (cause) {
    if (isNonRetryableClientError(cause)) {
      try {
        const player = await publicApi.getPlayer(playerToken, gameId)
        if (player.ok && player.assignment && isStackAssignment(player.assignment)) {
          if (
            player.assignment.attempt?.status === 'finished' ||
            player.assignment.score != null ||
            player.assignment.attempt?.status === 'excluded'
          ) {
            try {
              clearPendingStackResult(gameId)
            } catch {
              // ignore storage cleanup errors
            }
            return { kind: 'recovered_player', player, assignment: player.assignment }
          }
        }
      } catch {
        // Fall through to report original error
      }
    }

    const rejected = isNonRetryableClientError(cause)
    const message =
      cause instanceof Error ? cause.message : 'No se pudo confirmar el guardado del resultado.'
    return {
      kind: 'error',
      message,
      retryable: !rejected,
    }
  }
}

import {
  isDriveAssignment,
  publicApi,
  type DriveAssignment,
  type DriveFinishResponse,
  type DriveStartResponse,
  type PlayerResponse,
} from '../../api/publicApi'
import { confirmedDistanceMeters } from './driveLogic'
import type { DriveFinishReason } from './driveTypes'

export type DriveStartOutcome =
  | { kind: 'started'; response: DriveStartResponse }
  | { kind: 'recovered_player'; player: PlayerResponse; assignment: DriveAssignment }
  | { kind: 'error'; code: string; message: string; retryable: boolean }

export type DriveFinishOutcome =
  | { kind: 'finished'; response: DriveFinishResponse }
  | { kind: 'recovered_player'; player: PlayerResponse; assignment: DriveAssignment }
  | { kind: 'error'; code: string; message: string; retryable: boolean }

type ApiErrorLike = {
  code?: string
  status?: number
  message?: string
}

function parseError(err: unknown): { code: string; status: number; message: string } {
  const e = err as ApiErrorLike | undefined
  const code = typeof e?.code === 'string' ? e.code : 'NetworkError'
  const status = typeof e?.status === 'number' ? e.status : 0
  const message =
    err instanceof Error && err.message
      ? err.message
      : 'No se pudo conectar con el servidor.'
  return { code, status, message }
}

function isAmbiguousOrConflict(code: string, status: number): boolean {
  return (
    status === 0 ||
    status >= 500 ||
    status === 409 ||
    code === 'AttemptAlreadyStarted' ||
    code === 'AttemptConflict' ||
    code === 'AttemptExpired' ||
    code === 'AttemptAlreadyFinished'
  )
}

async function tryRecoverPlayer(gameId: string, playerToken: string): Promise<{
  player: PlayerResponse
  assignment: DriveAssignment
} | null> {
  try {
    const player = await publicApi.getPlayer(playerToken, gameId)
    if (player.ok && isDriveAssignment(player.assignment)) {
      return { player, assignment: player.assignment }
    }
    return null
  } catch {
    return null
  }
}

export async function startDriveAttemptViaAdapter(params: {
  gameId: string
  playerToken: string
  attemptId: string
}): Promise<DriveStartOutcome> {
  try {
    const response = await publicApi.startDriveAttempt(params)
    return { kind: 'started', response }
  } catch (err) {
    const parsed = parseError(err)
    if (isAmbiguousOrConflict(parsed.code, parsed.status)) {
      const recovered = await tryRecoverPlayer(params.gameId, params.playerToken)
      if (recovered && recovered.assignment.attempt) {
        return { kind: 'recovered_player', ...recovered }
      }
    }
    const retryable = parsed.status === 0 || parsed.status >= 500 || parsed.status === 429
    return {
      kind: 'error',
      code: parsed.code,
      message: parsed.message,
      retryable,
    }
  }
}

export async function finishDriveAttemptViaAdapter(params: {
  gameId: string
  playerToken: string
  attemptId: string
  distance: number
  reason: DriveFinishReason
}): Promise<DriveFinishOutcome> {
  try {
    const response = await publicApi.finishDriveAttempt({
      ...params,
      distance: confirmedDistanceMeters(params.distance),
    })
    return { kind: 'finished', response }
  } catch (err) {
    const parsed = parseError(err)
    if (isAmbiguousOrConflict(parsed.code, parsed.status)) {
      const recovered = await tryRecoverPlayer(params.gameId, params.playerToken)
      if (recovered && recovered.assignment.attempt && recovered.assignment.attempt.status !== 'started') {
        return { kind: 'recovered_player', ...recovered }
      }
    }
    const retryable =
      parsed.status === 0 ||
      parsed.status >= 500 ||
      parsed.status === 429 ||
      parsed.code === 'NetworkError'
    return {
      kind: 'error',
      code: parsed.code,
      message: parsed.message,
      retryable,
    }
  }
}

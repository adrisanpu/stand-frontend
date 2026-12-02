import { publicApi, PublicApiError, type T1merAssignment } from '../../api/publicApi'
import { loadAssignment, savePlayerSession } from '../../core/participant/playerSession'
import type { T1merAttemptResult } from './t1merEngine'

export type T1merSubmissionOutcome =
  | { ok: true; result: T1merAttemptResult }
  | { ok: false; message: string; recoverable: boolean }

export function t1merResultFromAssignment(a: T1merAssignment): T1merAttemptResult | null {
  if (a.score == null || a.timer == null) return null
  return {
    time: a.timer,
    difference: a.score / 1000,
    scoreMs: Math.round(a.score),
    rank: null,
  }
}

function persistLocalT1merScore(
  gameId: string,
  playerToken: string,
  time: number,
  scoreMs: number,
) {
  const prev = loadAssignment(gameId)
  if (prev && 'displayName' in prev) {
    savePlayerSession(gameId, playerToken, {
      ...prev,
      timer: time,
      score: scoreMs,
    })
  }
}

/**
 * Platform adapter for T1MER score submission.
 * Owns playerToken and publicApi access so the visual game module never touches CRM/API.
 * On ambiguous/network failure or duplicate-attempt conflict, queries server state before
 * retrying so we neither duplicate attempts nor lose confirmed results.
 */
export async function submitT1merAttempt(
  gameId: string,
  playerToken: string,
  attempt: Omit<T1merAttemptResult, 'rank'>,
): Promise<T1merSubmissionOutcome> {
  // Check whether the server already recorded a score (e.g. after a previous ambiguous timeout)
  const recoverFromServer = async (): Promise<T1merAttemptResult | null> => {
    try {
      const player = await publicApi.getPlayer(playerToken, gameId)
      if (player.ok && player.assignment && 'displayName' in player.assignment) {
        const recovered = t1merResultFromAssignment(player.assignment as T1merAssignment)
        if (recovered) {
          persistLocalT1merScore(gameId, playerToken, recovered.time, recovered.scoreMs)
          return recovered
        }
      }
    } catch {
      // Ignore recovery lookup errors; caller will surface original submission error.
    }
    return null
  }

  try {
    const data = await publicApi.score({
      gameId,
      playerToken,
      timer: attempt.time.toFixed(3),
      score: attempt.scoreMs,
    })
    if (!data || data.ok !== true) {
      const recovered = await recoverFromServer()
      if (recovered) return { ok: true, result: recovered }
      return {
        ok: false,
        message: data?.message || data?.error || 'No se pudo confirmar tu puntuación.',
        recoverable: true,
      }
    }
    const rank = typeof data.rank === 'number' ? data.rank : null
    const confirmed: T1merAttemptResult = {
      time: typeof data.timer === 'number' ? data.timer : attempt.time,
      difference: typeof data.score === 'number' ? data.score / 1000 : attempt.difference,
      scoreMs: typeof data.score === 'number' ? data.score : attempt.scoreMs,
      rank,
    }
    persistLocalT1merScore(gameId, playerToken, confirmed.time, confirmed.scoreMs)
    return { ok: true, result: confirmed }
  } catch (err) {
    // On conflict / already_scored or ambiguous network error, inspect server state first.
    const recovered = await recoverFromServer()
    if (recovered) {
      return { ok: true, result: recovered }
    }
    const isRejectedClientError =
      err instanceof PublicApiError && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error al enviar la puntuación',
      recoverable: !isRejectedClientError,
    }
  }
}

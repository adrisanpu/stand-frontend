import { publicApi, type BasketStartResponse } from '../../api/publicApi'
import { DEFAULT_BASKET_CONFIG, type BasketConfig, type BasketShot } from './basketLogic'

export function fixedBasketConfig(value: BasketConfig | undefined): boolean {
  return Boolean(value
    && value.configVersion === DEFAULT_BASKET_CONFIG.configVersion
    && value.durationMs === DEFAULT_BASKET_CONFIG.durationMs
    && value.flightMs === DEFAULT_BASKET_CONFIG.flightMs
    && value.cooldownMs === DEFAULT_BASKET_CONFIG.cooldownMs)
}

export function validBasketClock(startedAt: string, serverNow: string, expiresAt: string): boolean {
  const start = Date.parse(startedAt)
  const now = Date.parse(serverNow)
  const end = Date.parse(expiresAt)
  return Number.isFinite(start) && Number.isFinite(now) && Number.isFinite(end)
    && now >= start && end - start === DEFAULT_BASKET_CONFIG.durationMs
}

function isValidStartResponse(response: BasketStartResponse, gameId: string, attemptId: string, playerId: number): boolean {
  return response?.ok === true && response.gameId === gameId && response.attemptId === attemptId
    && response.playerId === playerId
    && response.status === 'started' && response.configVersion === '1'
    && fixedBasketConfig(response.configSnapshot)
    && validBasketClock(response.startedAt, response.serverNow, response.expiresAt)
}

type AttemptIdentity = {
  gameId: string
  playerToken: string
  playerId: number
  attemptId: string
}

export async function startBasketAttempt(identity: AttemptIdentity, invalidResponseMessage: string) {
  const { gameId, playerToken, playerId, attemptId } = identity
  const response = await publicApi.startBasketAttempt({ gameId, playerToken, attemptId })
  if (!isValidStartResponse(response, gameId, attemptId, playerId)) {
    throw new Error(invalidResponseMessage)
  }
  return response
}

export async function finishBasketAttempt(
  identity: AttemptIdentity,
  shots: readonly BasketShot[],
  invalidResponseMessage: string,
) {
  const { gameId, playerToken, playerId, attemptId } = identity
  const response = await publicApi.finishBasketAttempt({ gameId, playerToken, attemptId, shots })
  if (response?.ok !== true || response.gameId !== gameId || response.attemptId !== attemptId
    || response.playerId !== playerId || response.status !== 'finished' || response.configVersion !== '1'
    || !Number.isInteger(response.score) || response.score < 0 || response.score > shots.length
    || !(response.rank === null || (Number.isInteger(response.rank) && response.rank > 0))
    || !Number.isFinite(Date.parse(response.finishedAt)) || !Number.isFinite(Date.parse(response.scoreUpdatedAt))) {
    throw new Error(invalidResponseMessage)
  }
  return response
}

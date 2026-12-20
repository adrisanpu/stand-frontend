import { DRIVE_MAX_DISTANCE } from './driveLogic'
import type { DriveFinishReason } from './driveTypes'

const STORAGE_PREFIX = 'stand_drive_attempt_v1'
const SCHEMA_VERSION = 1

export type StoredDrivePhase = 'pending' | 'started' | 'finished_pending'

export type StoredDriveAttempt = {
  schemaVersion: 1
  gameId: string
  playerId: number
  attemptId: string
  phase: StoredDrivePhase
  distance: number
  startedAt?: string
  finishReason?: DriveFinishReason
  updatedAt: number
}

function storageKey(gameId: string, playerId: number): string {
  return `${STORAGE_PREFIX}:${gameId}:${playerId}`
}

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    return window.localStorage
  } catch {
    return null
  }
}

export function createDriveAttemptId(): string {
  const randomUuid = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
  return `drv_${randomUuid.replace(/[^A-Za-z0-9_-]/g, '')}`.slice(0, 64)
}

function sanitizeDistance(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0
  return Math.min(DRIVE_MAX_DISTANCE, Math.floor(value))
}

function isValidReason(value: unknown): value is DriveFinishReason {
  return value === 'collision' || value === 'offroad' || value === 'interrupted' || value === 'lag'
}

function isValidPhase(value: unknown): value is StoredDrivePhase {
  return value === 'pending' || value === 'started' || value === 'finished_pending'
}

export function loadStoredDriveAttempt(gameId: string, playerId: number): StoredDriveAttempt | null {
  const storage = getStorage()
  if (!storage || !gameId || !Number.isFinite(playerId)) return null
  try {
    const raw = storage.getItem(storageKey(gameId, playerId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredDriveAttempt>
    if (
      parsed.schemaVersion !== SCHEMA_VERSION ||
      parsed.gameId !== gameId ||
      parsed.playerId !== playerId ||
      typeof parsed.attemptId !== 'string' ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(parsed.attemptId) ||
      !isValidPhase(parsed.phase)
    ) {
      return null
    }
    return {
      schemaVersion: 1,
      gameId,
      playerId,
      attemptId: parsed.attemptId,
      phase: parsed.phase,
      distance: sanitizeDistance(parsed.distance),
      startedAt: typeof parsed.startedAt === 'string' ? parsed.startedAt : undefined,
      finishReason: isValidReason(parsed.finishReason) ? parsed.finishReason : undefined,
      updatedAt: typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt) ? parsed.updatedAt : Date.now(),
    }
  } catch {
    return null
  }
}

export function saveStoredDriveAttempt(record: Omit<StoredDriveAttempt, 'schemaVersion' | 'updatedAt'>): boolean {
  const storage = getStorage()
  if (!storage) return false
  try {
    const payload: StoredDriveAttempt = {
      schemaVersion: 1,
      gameId: record.gameId,
      playerId: record.playerId,
      attemptId: record.attemptId,
      phase: record.phase,
      distance: sanitizeDistance(record.distance),
      startedAt: record.startedAt,
      finishReason: record.finishReason,
      updatedAt: Date.now(),
    }
    storage.setItem(storageKey(record.gameId, record.playerId), JSON.stringify(payload))
    return true
  } catch {
    return false
  }
}

export function clearStoredDriveAttempt(gameId: string, playerId: number): void {
  const storage = getStorage()
  if (!storage) return
  try {
    storage.removeItem(storageKey(gameId, playerId))
  } catch {
    // ignore storage errors
  }
}

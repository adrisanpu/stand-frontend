import { useCallback, useRef } from 'react'
import { api } from './api'
import type { GameAccess } from '../core/settings/gameAccess'

type ConfigurationResponse = {
  ok: boolean
  configRevision: number
  game?: { gameId?: string; prizeNotification?: { play: boolean; email: boolean } }
}

export async function patchConfiguration(gameId: string, revision: number, patch: Record<string, unknown>) {
  const result = await api.patch<ConfigurationResponse>(
    `/v2/events/${encodeURIComponent(gameId)}/configuration`, { gameId, ...patch },
    { 'If-Match': String(revision) },
  )
  if (result?.ok !== true || !Number.isSafeInteger(result.configRevision) || result.configRevision < revision
    || (result.game?.gameId != null && result.game.gameId !== gameId))
    throw new Error('Configuration update not confirmed')
  return result
}

// Keep each draft's revision local. Background reads and other editors must not advance it.
export function useEventConfiguration(gameId?: string | null, initialRevision?: number, access?: GameAccess) {
  const snapshot = useRef({ gameId, revision: initialRevision })

  const loaded = useCallback(({ configRevision }: { configRevision: number }) => {
    snapshot.current = { gameId, revision: configRevision }
  }, [gameId])

  async function save(patch: Record<string, unknown>) {
    const current = snapshot.current
    const revision = current.revision
    if (!gameId || current.gameId !== gameId || revision == null || !Number.isSafeInteger(revision) || revision < 0)
      throw new Error('Missing configuration revision')
    const result = await patchConfiguration(gameId, revision, { ...access, ...patch })
    if (snapshot.current === current) loaded(result)
    return result
  }

  return { loaded, save }
}

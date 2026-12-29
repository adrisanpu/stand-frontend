import { api } from './api'

type Draw = { gameId: string; numberOfWinners: number; applicableOnlyValidated: boolean; manual?: true; eligibilityMode?: 'all' | 'quiz' | 'validated' }
export type RaffleDraw = {
  id: string
  state: 'running' | 'complete' | 'failed'
  checked?: number
  eligible?: number
  winners?: string[]
  error?: string
}

export async function drawRaffle(draw: Draw) {
  const headers = { 'Idempotency-Key': crypto.randomUUID() }
  const submit = () => api.post<{ gameId: string; winners?: string[]; state?: 'running'; drawId?: string }>(
    `/v2/events/${encodeURIComponent(draw.gameId)}/raffle`, draw, headers,
  )
  try {
    return await submit()
  } catch (error) {
    if (!(error instanceof Error && 'isNetworkError' in error && error.isNetworkError)) throw error
    return submit()
  }
}

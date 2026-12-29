function introKey(gameId: string, playerId: number) {
  return `stand_empareja2_intro_${gameId}_${playerId}`
}

export function hasStartedEmpareja2Intro(gameId: string, playerId: number): boolean {
  try {
    return localStorage.getItem(introKey(gameId, playerId)) === '1'
  } catch {
    return false
  }
}

export function markEmpareja2IntroStarted(gameId: string, playerId: number): void {
  try {
    localStorage.setItem(introKey(gameId, playerId), '1')
  } catch {
    // Optional presentation state must not block gameplay when storage is unavailable.
  }
}

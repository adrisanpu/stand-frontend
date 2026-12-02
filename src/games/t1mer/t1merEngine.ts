import { formatTimer, timerDifference } from './timerLogic'

export const T1MER_TARGET_SECONDS = 10
export const T1MER_HIDE_AT_SECONDS = 5

export type T1merRunState = 'preparing' | 'playing' | 'hidden' | 'finished'

export interface T1merAttemptResult {
  time: number
  difference: number
  scoreMs: number
  rank: number | null
}

export interface T1merClockView {
  displayValue: string
  countingHidden: boolean
}

export function computeT1merResult(elapsedSeconds: number): Omit<T1merAttemptResult, 'rank'> {
  const safeTime = Math.max(0, Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0)
  const difference = timerDifference(safeTime)
  return {
    time: safeTime,
    difference,
    scoreMs: Math.round(difference * 1000),
  }
}

export function getT1merClockView(
  runState: T1merRunState,
  elapsedSeconds: number,
  result: T1merAttemptResult | null,
): T1merClockView {
  if (runState === 'hidden') {
    return { displayValue: '??:??.?', countingHidden: true }
  }
  if (runState === 'finished') {
    return {
      displayValue: formatTimer(result ? result.time : elapsedSeconds),
      countingHidden: false,
    }
  }
  return { displayValue: formatTimer(elapsedSeconds), countingHidden: false }
}

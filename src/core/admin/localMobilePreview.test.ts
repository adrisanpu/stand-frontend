import { describe, expect, it } from 'vitest'
import { advanceLocalAssignment, initialLocalAssignment } from './localMobilePreview'

describe('local-only multiplayer simulation', () => {
  it('validates simulated SEMAFORO partner without mutating its input', () => {
    const initial = initialLocalAssignment('SEMAFORO', {})
    expect(() => advanceLocalAssignment(initial, { move: 'pair', code: '9999' }, {}, 1000)).toThrow('1001')
    const paired = advanceLocalAssignment(initial, { move: 'pair', code: '1001' }, {}, 1001)
    expect(initial.play.phase).toBe('idle')
    expect(paired.play.phase).toBe('quiz')
    expect(paired.play.participants).toEqual(['Alex', 'Sam'])
  })
})

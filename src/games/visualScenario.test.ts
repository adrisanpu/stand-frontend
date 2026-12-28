import { describe, expect, it } from 'vitest'
import { stageStyleProps } from './gameStyles'
import { isVisualScenario } from './visualScenario'

describe('original scenarios', () => {
  const scene = { id: 'a'.repeat(32), url: 'https://example.test/a.png?x=1' }

  it('applies the private EMPAREJA2 background without changing the original selection', () => {
    expect(stageStyleProps('EMPAREJA2', undefined, scene).style).toMatchObject({
      '--game-backdrop': expect.stringContaining(scene.url),
    })
    expect(JSON.stringify(stageStyleProps('EMPAREJA2'))).not.toContain(scene.url)
  })

  it.each(['BASKET', 'DRIVE', 'IMPOSTOR', 'LETRAS', 'RULETA', 'T1MER', 'CROSS', 'STACK'])(
    'ignores stale external backgrounds in the %s stage', gameType => {
      expect(stageStyleProps(gameType, undefined, scene)).toEqual(stageStyleProps(gameType))
      expect(JSON.stringify(stageStyleProps(gameType, undefined, scene))).not.toContain(scene.url)
    },
  )

  it('rejects invalid identifiers and non-HTTPS URLs', () => {
    expect(isVisualScenario(scene)).toBe(true)
    expect(isVisualScenario({ ...scene, id: '../other' })).toBe(false)
    expect(isVisualScenario({ ...scene, url: 'javascript:alert(1)' })).toBe(false)
  })
})

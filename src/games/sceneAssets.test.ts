import { Texture, TextureLoader } from 'three'
import { expect, it, vi } from 'vitest'
import { createSceneAssets, loadingSceneAssets } from './sceneAssets'

it('waits for scene imagery by asset id when the scene wraps its selected scenario', () => {
  const scenario = { id: 'a'.repeat(32), url: 'https://assets.test/scene.png' }
  const pendingTexture = new Promise<Texture>(() => {})
  const loadAsync = vi.spyOn(TextureLoader.prototype, 'loadAsync').mockReturnValue(pendingTexture)

  try {
    createSceneAssets({
      scenery: { ...scenario, contentType: 'image/png' },
    }).image('scenery', () => {})

    expect(loadingSceneAssets(undefined, scenario)).toBe(true)
    expect(loadingSceneAssets({ scenery: { ...scenario, contentType: 'image/png' } })).toBe(true)
  } finally {
    loadAsync.mockRestore()
  }
})

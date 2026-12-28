import { Box3, Color, Group, Material, Matrix4, Mesh, Object3D, SRGBColorSpace, Texture, TextureLoader, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { VisualAsset, VisualAssets, VisualScenario } from './visualScenario'
import type { DefaultAssetSource } from './defaultAssetSource'

const loading = new Map<string, number>()

function track<T>(asset: VisualAsset, request: Promise<T>) {
  loading.set(asset.id, (loading.get(asset.id) ?? 0) + 1)
  return request.finally(() => {
    const remaining = (loading.get(asset.id) ?? 1) - 1
    if (remaining > 0) loading.set(asset.id, remaining)
    else loading.delete(asset.id)
  })
}

export function loadingSceneAssets(assets?: VisualAssets, scenario?: VisualScenario) {
  return Object.values(assets ?? {}).some(asset => asset && loading.has(asset.id))
    || (!!scenario && loading.has(scenario.id))
}

export function releaseModel(root: Object3D) {
  const textures = new Set<Texture>()
  const materials = new Set<Material>()
  root.traverse(node => {
    if (!(node instanceof Mesh)) return
    node.geometry.dispose()
    for (const mat of Array.isArray(node.material) ? node.material : [node.material]) materials.add(mat)
  })
  for (const mat of materials) {
    for (const value of Object.values(mat)) if (value instanceof Texture) textures.add(value)
    mat.dispose()
  }
  for (const texture of textures) {
    texture.dispose()
    texture.image?.close?.()
  }
}

// Measure before the parent applies motion, rotation or squash/stretch.
function localBounds(root: Object3D) {
  const bounds = new Box3()
  function visit(node: Object3D, transform: Matrix4) {
    if (node instanceof Mesh) {
      if (!node.geometry.boundingBox) node.geometry.computeBoundingBox()
      if (node.geometry.boundingBox) bounds.union(node.geometry.boundingBox.clone().applyMatrix4(transform))
    }
    for (const child of node.children) {
      if (child.matrixAutoUpdate) child.updateMatrix()
      visit(child, transform.clone().multiply(child.matrix))
    }
  }
  visit(root, new Matrix4())
  return bounds
}

export function fitModel(source: Object3D, bounds: Box3, box = new Box3().setFromObject(source, true)) {
  const size = box.getSize(new Vector3())
  const extent = bounds.getSize(new Vector3())
  const scale = Math.min(...(['x', 'y', 'z'] as const).map(axis =>
    size[axis] > 0 && extent[axis] > 0 ? extent[axis] / size[axis] : Infinity))
  if (!Number.isFinite(scale) || scale <= 0) throw new Error('Invalid model bounds')
  const group = new Group()
  group.add(source)
  group.scale.setScalar(scale)
  group.position.copy(bounds.getCenter(new Vector3())).addScaledVector(box.getCenter(new Vector3()), -scale)
  return group
}

export function createSceneAssets(assets: VisualAssets = {}, invalidate?: () => void, defaults?: DefaultAssetSource) {
  const models = new Map<string, Promise<{ scene: Object3D; box: Box3 }>>()
  const textures = new Map<string, Promise<Texture>>()
  const release: (() => void)[] = []
  let disposed = false
  const failed = (slot: string) => () => {
    if (!disposed) console.warn('Using original game artwork:', slot)
  }
  function loadTexture(slot: string, use: (texture: Texture) => void) {
    const asset = assets[slot]
    if (asset?.contentType !== 'image/png') return
    let ready = textures.get(asset.id)
    if (!ready) {
      ready = track(asset, new TextureLoader().loadAsync(asset.url)).then(texture => {
        texture.colorSpace = SRGBColorSpace
        if (disposed) texture.dispose()
        else release.push(() => texture.dispose())
        return texture
      })
      textures.set(asset.id, ready)
    }
    void ready.then(texture => {
      if (disposed) return
      use(texture)
      invalidate?.()
    }).catch(failed(slot))
  }
  return {
    image(slot: string, use: (image: HTMLImageElement) => void, original?: () => HTMLCanvasElement) {
      if (defaults && original) defaults.image(slot, original())
      loadTexture(slot, texture => use(texture.image))
    },
    texture(slot: string, material: Material | Material[]) {
      defaults?.texture(slot, material)
      loadTexture(slot, texture => {
        for (const mat of Array.isArray(material) ? material : [material]) {
          if (!('map' in mat)) continue
          const original = mat.map
          if ('color' in mat && mat.color instanceof Color) {
            const color = mat.color
            const tint = color.clone()
            color.set(0xffffff)
            release.push(() => color.copy(tint))
          }
          mat.map = texture
          mat.needsUpdate = true
          release.push(() => { mat.map = original; mat.needsUpdate = true })
        }
      })
    },
    model(slot: string, target: Object3D) {
      defaults?.model(slot, target)
      const asset = assets[slot]
      if (asset?.contentType !== 'model/gltf-binary') return
      let ready = models.get(asset.id)
      if (!ready) {
        ready = track(asset, new GLTFLoader().loadAsync(asset.url)).then(({ scene }) => {
          if (disposed) releaseModel(scene)
          else release.push(() => releaseModel(scene))
          return { scene, box: new Box3().setFromObject(scene, true) }
        })
        models.set(asset.id, ready)
      }
      void ready.then(({ scene, box }) => {
        if (disposed) return
        const replacement = fitModel(scene.clone(), localBounds(target), box)
        target.traverse(node => {
          if (!(node instanceof Mesh)) return
          const mask = node.layers.mask
          node.layers.disableAll()
          release.push(() => { node.layers.mask = mask })
        })
        target.add(replacement)
        release.push(() => replacement.removeFromParent())
        invalidate?.()
      }).catch(failed(slot))
    },
    dispose() {
      disposed = true
      while (release.length) release.pop()?.()
      textures.clear()
      models.clear()
    },
  }
}

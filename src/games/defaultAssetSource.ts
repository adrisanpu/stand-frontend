import type { Material, Object3D } from 'three'

export type DefaultAssetSource = {
  model: (slot: string, object: Object3D) => void
  texture: (slot: string, material: Material | Material[]) => void
  image: (slot: string, canvas: HTMLCanvasElement) => void
}

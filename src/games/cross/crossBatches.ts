import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { createSceneAssets } from '../sceneAssets'

export function releaseScene(root: THREE.Object3D) {
  root.traverse(child => {
    if (child instanceof THREE.InstancedMesh) child.dispose()
    if (!(child instanceof THREE.Mesh)) return
    child.geometry.dispose()
    child.material.map?.dispose()
    child.material.dispose()
  })
  root.clear()
}

// Bake each model's local transforms and palette once, not once per row/vehicle.
export function combineModel(model: THREE.Group) {
  const parts: THREE.BufferGeometry[] = []
  model.updateMatrixWorld(true)
  model.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return
    const geometry = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone()
    geometry.applyMatrix4(node.matrixWorld)
    geometry.deleteAttribute('uv')
    const material: THREE.MeshLambertMaterial | THREE.MeshBasicMaterial = node.material
    const color = material.color.clone()
    if (material instanceof THREE.MeshLambertMaterial) {
      color.add(material.emissive.clone().multiplyScalar(material.emissiveIntensity))
    } else {
      color.multiplyScalar(1.8)
    }
    const colors = new Float32Array(geometry.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i)
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    parts.push(geometry)
  })
  const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true }))
  mesh.name = model.name
  releaseScene(model)
  return mesh
}

export class StreetBatches {
  private readonly batches = new Map<string, THREE.InstancedMesh>()
  private readonly pending = new Map<THREE.InstancedMesh, THREE.Mesh>()
  private readonly replacements = new Map<THREE.InstancedMesh, THREE.InstancedMesh[]>()
  private readonly transform = new THREE.Matrix4()

  constructor(private readonly scene: THREE.Scene, private readonly art?: Pick<ReturnType<typeof createSceneAssets>, 'model'>) {}

  begin() {
    for (const batch of this.batches.values()) batch.count = 0
  }

  placeModel(key: string, make: () => THREE.Group, x: number, y: number, z: number, yaw = 0, slot = key) {
    this.place(key, make, x, y, z, yaw, 1, 1, 1, slot)
  }

  place(key: string, make: () => THREE.Mesh | THREE.Group, x: number, y: number, z: number,
    yaw = 0, width = 1, height = 1, depth = 1, slot?: string) {
    let batch = this.batches.get(key)
    if (!batch) {
      const source = make()
      const mesh = source instanceof THREE.Group ? combineModel(source) : source
      // At most 48 visible rows, 6 cyclists per lane, plus furniture and the player.
      batch = new THREE.InstancedMesh(mesh.geometry, mesh.material, key === 'shadow' ? 320 : 192)
      batch.count = 0
      batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      batch.name = key
      batch.frustumCulled = false
      this.scene.add(batch)
      this.batches.set(key, batch)
      if (slot && this.art) {
        this.pending.set(batch, mesh)
        this.art.model(slot, mesh)
      }
    }
    this.transform.makeRotationY(yaw)
    this.transform.scale(scale.set(width, height, depth))
    this.transform.setPosition(x, y, z)
    batch.setMatrixAt(batch.count++, this.transform)
  }

  // Fit once against the uninstanced prototype, then reuse the moving street's
  // matrix buffer for every primitive in the loaded static model.
  refreshModels() {
    for (const [batch, prototype] of this.pending) {
      if (!prototype.children.length) continue
      prototype.updateMatrixWorld(true)
      const parts: THREE.InstancedMesh[] = []
      for (const child of prototype.children) {
        child.traverseVisible(node => {
          if (!(node instanceof THREE.Mesh)) return
          const geometry = node.geometry.clone().applyMatrix4(node.matrixWorld)
          const part = new THREE.InstancedMesh(geometry, node.material, 0)
          part.instanceMatrix = batch.instanceMatrix
          part.frustumCulled = false
          part.count = batch.count
          part.visible = batch.count > 0
          this.scene.add(part)
          parts.push(part)
        })
      }
      if (parts.length) {
        batch.visible = false
        this.replacements.set(batch, parts)
      }
      this.pending.delete(batch)
    }
  }

  end() {
    for (const batch of this.batches.values()) {
      const parts = this.replacements.get(batch)
      batch.visible = !parts && batch.count > 0
      if (parts) for (const part of parts) {
        part.count = batch.count
        part.visible = batch.count > 0
      }
      if (!batch.count) continue
      batch.instanceMatrix.clearUpdateRanges()
      batch.instanceMatrix.addUpdateRange(0, batch.count * 16)
      batch.instanceMatrix.needsUpdate = true
    }
  }

  dispose() {
    for (const parts of this.replacements.values()) for (const part of parts) {
      part.removeFromParent()
      part.geometry.dispose()
      part.dispose()
    }
    this.replacements.clear()
    this.pending.clear()
    this.batches.clear()
  }
}

const scale = new THREE.Vector3()

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { combineModel, releaseScene, StreetBatches } from './crossBatches'
import { characterModels } from './crossCharacters'
import { christmasFir, festivePalm, salaBuilding } from './salamandra'

describe('CROSS mobile meshes', () => {
  it.each(Object.entries(characterModels))('%s fits in one draw below 25k triangles', (_, create) => {
    const model = combineModel(create())
    const triangles = model.geometry.attributes.position.count / 3
    expect(triangles).toBeGreaterThan(0)
    expect(triangles).toBeLessThan(25000)
    expect(model.geometry.groups).toHaveLength(0)
    expect(model.geometry.attributes.color.count).toBe(triangles * 3)
    releaseScene(model)
  })

  it('batches recurring scenery on its first frame and reuses bounded GPU buffers', () => {
    const scene = new THREE.Scene()
    const batches = new StreetBatches(scene)
    batches.begin()
    for (let i = 0; i < 3; i++) {
      batches.place('sala', salaBuilding, -9, 0, -21 * i)
      batches.place('palm', festivePalm, -7, 0, -21 * i)
      batches.place('fir', christmasFir, -1, 0, -21 * i)
    }
    batches.end()
    expect(scene.children).toHaveLength(3)
    const matrix = new THREE.Matrix4()
    const hall = scene.children[0] as THREE.InstancedMesh
    expect(hall.count).toBe(3)
    hall.getMatrixAt(2, matrix)
    expect(new THREE.Vector3().setFromMatrixPosition(matrix).toArray()).toEqual([-9, 0, -42])
    batches.begin()
    batches.place('sala', salaBuilding, -9, 0, -63)
    batches.end()
    expect(hall.count).toBe(1)
    expect(scene.children.filter(o => o.visible)).toEqual([hall])
    releaseScene(scene)
    expect(scene.children).toHaveLength(0)
  })
})

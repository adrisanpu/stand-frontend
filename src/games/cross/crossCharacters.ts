import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { CrossStageConfig } from './crossTypes'
import {
  createAnotAtModel, createGuiriFlashModel, createSudorinModel, createXaviRuedasModel, createYayaTurboModel,
} from './voxelModels'

// A little sky-blue ice cube with a tilted smile, coral mittens and springy boots.
function createBlueCube(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'character_blue_cube'
  const blue = 0x139eff
  const ink = 0x111349
  const coral = 0xff5466
  const white = 0xfff8db
  const part = (geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }))
    mesh.position.set(x, y, z)
    root.add(mesh)
    return mesh
  }
  const oval = (color: number, x: number, y: number, z: number, w: number, h: number, d: number) =>
    part(new THREE.SphereGeometry(1, 12, 8), color, x, y, z).scale.set(w, h, d)
  part(new RoundedBoxGeometry(1.04, 1, 0.93, 3, 0.2), blue, 0, 0.94, 0)
  for (const side of [-1, 1]) {
    oval(white, side * 0.185, 1.07, -0.46, 0.163, 0.21, 0.064)
    oval(ink, side * 0.185 - 0.03, 1.08, -0.51, 0.084, 0.127, 0.041)
    oval(white, side * 0.185, 1.136, -0.548, 0.03, 0.036, 0.016)
    oval(coral, side * 0.298, 0.846, -0.459, 0.084, 0.036, 0.014)
    part(new THREE.CapsuleGeometry(0.031, 0.12, 3, 8), ink, side * 0.21, 1.3 + side * 0.03, -0.446)
      .rotation.z = 1.6 + side * 0.27
    part(new THREE.CapsuleGeometry(0.069, 0.32, 3, 8), blue, side * 0.56, 0.75, 0)
      .rotation.z = -side * 0.54
    oval(coral, side * 0.64, 0.574, -0.08, 0.135, 0.15, 0.138)
    oval(blue, side * 0.21, 0.36, 0, 0.088, 0.21, 0.088)
    part(new RoundedBoxGeometry(0.34, 0.26, 0.48, 2, 0.115), ink, side * 0.21, 0.14, -0.055)
    part(new RoundedBoxGeometry(0.36, 0.08, 0.5, 1, 0.04), white, side * 0.21, 0.04, -0.055)
  }
  part(new THREE.TorusGeometry(0.138, 0.028, 6, 14, Math.PI * 0.87), ink, 0, 0.9, -0.47)
    .rotation.z = Math.PI
  return root
}

export const characterModels = {
  sudorin: createSudorinModel,
  'anot-at': createAnotAtModel,
  'guiri-flash': createGuiriFlashModel,
  'yaya-turbo': createYayaTurboModel,
  'xavi-ruedas': createXaviRuedasModel,
  'blue-cube': createBlueCube,
} satisfies Record<CrossStageConfig['character'], () => THREE.Group>

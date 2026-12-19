import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { CrossStageConfig } from './crossTypes'
import {
  createAnotAtModel, createGuiriFlashModel, createSudorinModel, createXaviRuedasModel, createYayaTurboModel,
} from './voxelModels'

function createBlueCube(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'character_blue_cube'
  const blue = 0x009de0
  const lightBlue = 0x05bbed
  const darkBlue = 0x0076b5
  const ink = 0x090d30
  const white = 0xfff8ff
  const part = (geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }))
    mesh.position.set(x, y, z)
    root.add(mesh)
    return mesh
  }
  const oval = (color: number, x: number, y: number, z: number, w: number, h: number, d: number) =>
    part(new THREE.SphereGeometry(1, 12, 8), color, x, y, z).scale.set(w, h, d)
  part(new RoundedBoxGeometry(1.04, 1, 0.93, 3, 0.2), blue, 0, 1.14, 0)
  for (const side of [-1, 1]) {
    oval(ink, side * 0.18, 1.28, -0.455, 0.185, 0.245, 0.055)
    oval(white, side * 0.18, 1.28, -0.498, 0.162, 0.214, 0.045)
    oval(ink, side * 0.18 + 0.045, 1.275, -0.537, 0.086, 0.174, 0.025)
    oval(ink, side * 0.19, 1.565, -0.441, 0.13, 0.052, 0.036)
    part(new THREE.CapsuleGeometry(0.073, 0.34, 3, 8), blue, side * 0.59, 1.08, 0)
      .rotation.z = side * 0.48
    oval(lightBlue, side * 0.68, 0.9, -0.04, 0.13, 0.14, 0.12)
    oval(blue, side * 0.2, 0.44, 0, 0.09, 0.3, 0.09)
    part(new RoundedBoxGeometry(0.39, 0.25, 0.49, 3, 0.12), darkBlue, side * 0.21, 0.13, -0.07)
    oval(lightBlue, side * 0.21, 0.16, -0.13, 0.2, 0.115, 0.25)
  }
  part(new THREE.TorusGeometry(0.12, 0.018, 6, 14, Math.PI * 0.55), ink, 0.07, 1.02, -0.55)
    .rotation.z = Math.PI * 1.15
  root.scale.setScalar(1.4)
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

import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const bulbs = [0xff334a, 0xffdd64, 0x43ffb7, 0x44abff]

function place(group: THREE.Group, geometry: THREE.BufferGeometry, color: number,
  x: number, y: number, z: number, glow = 0) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({
    color, emissive: color, emissiveIntensity: glow,
  }))
  mesh.position.set(x, y, z)
  group.add(mesh)
  return mesh
}

function light(group: THREE.Group, i: number, x: number, y: number, z: number) {
  place(group, new THREE.OctahedronGeometry(0.085), bulbs[i % bulbs.length], x, y, z, 2)
}

export function christmasFir() {
  const tree = new THREE.Group()
  place(tree, new THREE.CylinderGeometry(0.1, 0.13, 0.44, 7), 0x6d4055, 0, 0.22, 0)
  for (let tier = 0; tier < 3; tier++) {
    const y = 0.69 + tier * 0.39
    const r = 0.52 - tier * 0.09
    place(tree, new THREE.ConeGeometry(r, 0.81, 10), 0x11836c, 0, y, 0)
    place(tree, new THREE.ConeGeometry(r * 0.72, 0.64, 10), 0xb7edff, 0, y + 0.13, 0)
    for (let i = 0; i < 6; i++) {
      const a = (i + tier * 0.5) * Math.PI / 3
      light(tree, i + tier, Math.cos(a) * r * 0.86, y - 0.27, Math.sin(a) * r * 0.86)
    }
  }
  place(tree, new THREE.OctahedronGeometry(0.18), 0xffb733, 0, 1.99, 0, 2)
  return tree
}

export function festivePalm() {
  const palm = new THREE.Group()
  place(palm, new THREE.CylinderGeometry(0.11, 0.2, 3, 9), 0x995663, 0, 1.5, 0)
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4
    const leaf = place(palm, new THREE.SphereGeometry(1, 8, 5),
      i % 2 ? 0x39ba98 : 0x0d866c, Math.cos(a) * 0.54, 3, -Math.sin(a) * 0.54)
    leaf.scale.set(0.76, 0.106, 0.25)
    leaf.rotation.set(0, a, i % 2 ? 0.33 : -0.38, 'YXZ')
  }
  for (let i = 0; i < 18; i++) {
    light(palm, i, 0.18 * Math.cos(i), 0.28 + i * 0.147, 0.18 * Math.sin(i))
  }
  return palm
}

// Front faces +Z. The right-hand return runs alongside, never across, playable columns.
export function salaBuilding() {
  const hall = new THREE.Group()
  const box = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, glow = 0) =>
    place(hall, new THREE.BoxGeometry(w, h, d), color, x, y, z, glow)
  const pavement = box(5.9, 0.02, 5.3, 0x8189b7, 0, 0, -2.5)
  pavement.name = 'sala_pavement'
  box(5.6, 2.04, 5, 0x69393c, 0, 1.02, -2.5, 0.35)
  box(5.6, 2.42, 5, 0xffac19, 0, 3.25, -2.5, 0.56)
  box(5.72, 0.12, 5.1, 0xc56c10, 0, 4.5, -2.5)
  place(hall, new RoundedBoxGeometry(5.82, 0.22, 5.18, 2, 0.1), 0xcadfff, 0, 4.64, -2.5)
  box(4.6, 0.4, 0.68, 0x455178, 0, 4.9, -4.1)
  for (let i = 0; i < 6; i++) {
    const z = -0.48 - i * 0.8
    box(0.07, 0.72, 0.47, 0x472837, 2.8, 3.26, z)
    box(0.09, 0.56, 0.32, i % 3 ? 0xffd272 : 0x281d47, 2.8, 3.26, z, i % 3 ? 1 : 0)
  }
  for (const x of [-2.28, -1.57, 1.57, 2.28]) {
    box(0.48, 0.78, 0.08, 0x552934, x, 3.2, 0)
    box(0.34, 0.6, 0.1, 0xffd36b, x, 3.2, 0, 1.2)
  }
  box(2.48, 1.57, 0.09, 0x251a35, -0.6, 0.79, 0)
  for (let i = 0; i < 8; i++) box(2.19, 0.14, 0.11, 0x657198, -0.6, 0.15 + i * 0.18, 0)
  box(0.84, 1.43, 0.09, 0x271932, 1.75, 0.72, 0)
  box(0.58, 0.66, 0.11, 0xff9459, 1.75, 0.98, 0, 0.8)
  box(0.16, 1.46, 2.8, 0x331c2f, 2.78, 0.74, -2.94)
  box(4.58, 0.1, 0.65, 0x8a2842, 0, 1.47, 0.27)
  for (let i = 0; i <= 24; i++) {
    const dip = 0.27 * Math.abs(Math.sin(i * Math.PI / 12))
    light(hall, i, -2.77 + i * 0.23, 4.41 - dip, 0.08)
    light(hall, i, 2.86, 4.41 - dip, -i * 0.2)
  }
  return hall
}

// Hand-drawn circular salamander badge and marquee; no photographic textures.
export function salaSign() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 384
  const c = canvas.getContext('2d')
  if (!c) throw new Error('Canvas unavailable')
  const dark = '#25182b'
  const gold = '#ffbe35'
  const circle = (x: number, y: number, r: number, fill: string) => {
    c.fillStyle = fill
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  circle(256, 125, 120, dark)
  circle(256, 125, 81, gold)
  c.textAlign = 'center'
  c.font = 'bold 22px sans-serif'
  Array.from('SALAMANDRA').forEach((letter, i) => {
    c.save()
    c.translate(256, 125)
    c.rotate((i - 4.5) * 0.32)
    c.fillText(letter, 0, -89)
    c.restore()
  })
  c.fillText('• 1996 •', 256, 232)
  c.strokeStyle = dark
  c.lineCap = 'round'
  c.lineWidth = 20
  c.beginPath()
  c.moveTo(288, 88)
  c.bezierCurveTo(283, 121, 238, 107, 248, 141)
  c.bezierCurveTo(261, 183, 195, 162, 213, 133)
  c.stroke()
  circle(288, 88, 20, dark)
  circle(293, 80, 4, gold)
  c.lineWidth = 10
  for (const [x, y, sign] of [[273, 107, -1], [251, 132, 1]]) {
    c.beginPath()
    c.moveTo(x - 37, y + sign * 16)
    c.lineTo(x - 18, y - 12)
    c.lineTo(x + 18, y + 12)
    c.lineTo(x + 37, y - sign * 16)
    c.stroke()
  }
  c.fillStyle = dark
  c.fillRect(0, 263, 512, 121)
  c.fillStyle = '#ffe78c'
  c.font = '900 82px sans-serif'
  c.fillText('SALA SALAMANDRA', 256, 353, 498)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.minFilter = THREE.LinearFilter
  return new THREE.Mesh(new THREE.PlaneGeometry(4.5, 3.15),
    new THREE.MeshBasicMaterial({ map, alphaTest: 0.45 }))
}

// A soft pool of light shared by all the bulbs, without live point lights or postprocessing.
export function warmHalo() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const c = canvas.getContext('2d')
  if (!c) throw new Error('Canvas unavailable')
  const gradient = c.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, '#ffdc7899')
  gradient.addColorStop(0.3, '#ff9c4655')
  gradient.addColorStop(1, '#ff6c3300')
  c.fillStyle = gradient
  c.fillRect(0, 0, 64, 64)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-0.78),
    new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
}

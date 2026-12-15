import * as THREE from 'three'

export interface Duel3TextureSet {
  crystalColor: THREE.CanvasTexture
  crystalBump: THREE.CanvasTexture
  crystalRoughness: THREE.CanvasTexture
  paperColor: THREE.CanvasTexture
  paperBump: THREE.CanvasTexture
  steelColor: THREE.CanvasTexture
  steelBump: THREE.CanvasTexture
  floorCaustics: THREE.CanvasTexture
  dispose: () => void
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  return [canvas, ctx]
}

function pseudoRand(seed: number): () => number {
  let a = seed >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function createDuel3TextureSet(): Duel3TextureSet {
  const rng = pseudoRand(20261210)

  // 1. Deep cobalt sapphire crystal rock: deep mineral tone + fracture cracks + gloss/rough mineral contrast
  const [crC, crCtx] = makeCanvas(512, 512)
  const [crB, crBCtx] = makeCanvas(512, 512)
  const [crR, crRCtx] = makeCanvas(512, 512)

  const crGrad = crCtx.createLinearGradient(0, 0, 512, 512)
  crGrad.addColorStop(0, '#0a3ad4')
  crGrad.addColorStop(0.5, '#051a78')
  crGrad.addColorStop(1, '#0e4dff')
  crCtx.fillStyle = crGrad
  crCtx.fillRect(0, 0, 512, 512)

  crBCtx.fillStyle = '#808080'
  crBCtx.fillRect(0, 0, 512, 512)

  // Glossy crystal facets with localized frosted mineral patches
  crRCtx.fillStyle = '#181818'
  crRCtx.fillRect(0, 0, 512, 512)

  for (let i = 0; i < 1600; i++) {
    const x = rng() * 512
    const y = rng() * 512
    const r = 1.5 + rng() * 8
    const rough = Math.floor(42 + rng() * 145)
    crRCtx.fillStyle = `rgba(${rough}, ${rough}, ${rough}, 0.42)`
    crRCtx.fillRect(x, y, r, r)

    const b = Math.floor(72 + rng() * 124)
    crBCtx.fillStyle = `rgba(${b}, ${b}, ${b}, 0.38)`
    crBCtx.fillRect(x, y, r, r)

    if (rng() > 0.62) {
      crCtx.fillStyle = rng() > 0.5 ? 'rgba(90, 175, 255, 0.14)' : 'rgba(3, 12, 52, 0.28)'
      crCtx.fillRect(x, y, r * 1.4, r * 1.4)
    }
  }

  // Crisp mineral fracture lines & internal ice-blue reflections
  for (let f = 0; f < 36; f++) {
    let fx = rng() * 512
    let fy = rng() * 512
    crCtx.beginPath()
    crBCtx.beginPath()
    crCtx.moveTo(fx, fy)
    crBCtx.moveTo(fx, fy)
    for (let s = 0; s < 5; s++) {
      fx += (rng() - 0.5) * 95
      fy += (rng() - 0.5) * 95
      crCtx.lineTo(fx, fy)
      crBCtx.lineTo(fx, fy)
    }
    crCtx.strokeStyle = 'rgba(170, 224, 255, 0.48)'
    crCtx.lineWidth = 0.8 + rng() * 1.6
    crCtx.stroke()

    crBCtx.strokeStyle = 'rgba(240, 240, 240, 0.52)'
    crBCtx.lineWidth = 1.8
    crBCtx.stroke()
  }

  // 2. Luminous pearlescent white paper texture (subtle silk grain)
  const [paC, paCtx] = makeCanvas(256, 256)
  const [paB, paBCtx] = makeCanvas(256, 256)
  const paGrad = paCtx.createLinearGradient(0, 0, 256, 256)
  paGrad.addColorStop(0, '#ffffff')
  paGrad.addColorStop(0.55, '#eef3ff')
  paGrad.addColorStop(1, '#dce6fa')
  paCtx.fillStyle = paGrad
  paCtx.fillRect(0, 0, 256, 256)

  paBCtx.fillStyle = '#808080'
  paBCtx.fillRect(0, 0, 256, 256)

  for (let i = 0; i < 1400; i++) {
    const x = rng() * 256
    const y = rng() * 256
    const len = 3 + rng() * 7
    const ang = rng() * Math.PI
    paCtx.strokeStyle = rng() > 0.5 ? 'rgba(255, 255, 255, 0.35)' : 'rgba(195, 210, 240, 0.16)'
    paCtx.lineWidth = 0.7
    paCtx.beginPath()
    paCtx.moveTo(x, y)
    paCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len)
    paCtx.stroke()

    const bv = Math.floor(120 + rng() * 22)
    paBCtx.strokeStyle = `rgb(${bv}, ${bv}, ${bv})`
    paBCtx.beginPath()
    paBCtx.moveTo(x, y)
    paBCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len)
    paBCtx.stroke()
  }

  // 3. Directional brushed stainless steel for scissor blades
  const [meC, meCtx] = makeCanvas(256, 256)
  const [meB, meBCtx] = makeCanvas(256, 256)
  meCtx.fillStyle = '#dde5f2'
  meCtx.fillRect(0, 0, 256, 256)
  meBCtx.fillStyle = '#808080'
  meBCtx.fillRect(0, 0, 256, 256)

  for (let y = 0; y < 256; y++) {
    const streak = Math.floor(206 + rng() * 42)
    meCtx.fillStyle = `rgb(${streak}, ${streak + 4}, ${Math.min(255, streak + 12)})`
    meCtx.fillRect(0, y, 256, 1)

    const b = Math.floor(114 + rng() * 32)
    meBCtx.fillStyle = `rgb(${b}, ${b}, ${b})`
    meBCtx.fillRect(0, y, 256, 1)
  }

  // 4. Compact high-contrast studio caustic reflection directly under piece (100% transparent outside inner core)
  const [flC, flCtx] = makeCanvas(512, 512)
  flCtx.clearRect(0, 0, 512, 512)
  const baseGrad = flCtx.createRadialGradient(256, 256, 4, 256, 256, 190)
  baseGrad.addColorStop(0, 'rgba(18, 72, 210, 0.55)')
  baseGrad.addColorStop(0.28, 'rgba(9, 36, 118, 0.34)')
  baseGrad.addColorStop(0.62, 'rgba(4, 15, 52, 0.12)')
  baseGrad.addColorStop(0.86, 'rgba(4, 11, 29, 0)')
  baseGrad.addColorStop(1, 'rgba(4, 11, 29, 0)')
  flCtx.fillStyle = baseGrad
  flCtx.fillRect(0, 0, 512, 512)

  // Sharp, narrow refractive caustic arcs & specular wisps concentrated right beneath piece
  flCtx.save()
  flCtx.translate(256, 256)
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2 + (rng() - 0.5) * 0.25
    const r0 = 18 + rng() * 52
    const r1 = r0 + 26 + rng() * 68
    const bend = (rng() - 0.5) * 0.45
    const grad = flCtx.createLinearGradient(
      Math.cos(a) * r0,
      Math.sin(a) * r0,
      Math.cos(a + bend) * r1,
      Math.sin(a + bend) * r1,
    )
    const crispAlpha = (0.18 + rng() * 0.38).toFixed(2)
    grad.addColorStop(0, `rgba(118, 204, 255, ${crispAlpha})`)
    grad.addColorStop(0.45, 'rgba(38, 124, 255, 0.24)')
    grad.addColorStop(1, 'rgba(4, 11, 29, 0)')
    flCtx.strokeStyle = grad
    flCtx.lineWidth = 1.1 + rng() * 2.4
    flCtx.lineCap = 'round'
    flCtx.beginPath()
    flCtx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0)
    flCtx.quadraticCurveTo(
      Math.cos(a + bend * 0.5) * ((r0 + r1) * 0.52),
      Math.sin(a + bend * 0.5) * ((r0 + r1) * 0.52),
      Math.cos(a + bend) * r1,
      Math.sin(a + bend) * r1,
    )
    flCtx.stroke()
  }

  // Subtle soft sapphire caustic glints blended into the pool (no harsh confetti dots)
  for (let k = 0; k < 14; k++) {
    const a = rng() * Math.PI * 2
    const d = 14 + rng() * 72
    const px = Math.cos(a) * d
    const py = Math.sin(a) * d
    const r = 10 + rng() * 14
    const dotG = flCtx.createRadialGradient(px, py, 1, px, py, r)
    dotG.addColorStop(0, 'rgba(135, 212, 255, 0.24)')
    dotG.addColorStop(0.45, 'rgba(42, 128, 255, 0.12)')
    dotG.addColorStop(1, 'rgba(4, 11, 29, 0)')
    flCtx.fillStyle = dotG
    flCtx.beginPath()
    flCtx.arc(px, py, r, 0, Math.PI * 2)
    flCtx.fill()
  }
  flCtx.restore()

  const makeTex = (canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas)
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.needsUpdate = true
    return tex
  }

  const crystalColor = makeTex(crC, true)
  const crystalBump = makeTex(crB, false)
  const crystalRoughness = makeTex(crR, false)
  const paperColor = makeTex(paC, true)
  const paperBump = makeTex(paB, false)
  const steelColor = makeTex(meC, true)
  const steelBump = makeTex(meB, false)

  const floorCaustics = new THREE.CanvasTexture(flC)
  floorCaustics.colorSpace = THREE.SRGBColorSpace
  floorCaustics.needsUpdate = true

  return {
    crystalColor,
    crystalBump,
    crystalRoughness,
    paperColor,
    paperBump,
    steelColor,
    steelBump,
    floorCaustics,
    dispose: () => {
      crystalColor.dispose()
      crystalBump.dispose()
      crystalRoughness.dispose()
      paperColor.dispose()
      paperBump.dispose()
      steelColor.dispose()
      steelBump.dispose()
      floorCaustics.dispose()
    },
  }
}

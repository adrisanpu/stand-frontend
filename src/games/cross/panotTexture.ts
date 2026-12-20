import * as THREE from 'three'
import { SUDORIN_PALETTE } from './palette'

/**
 * Generates the iconic Barcelona Flower Panot tile texture (1 flower per square tile).
 *
 * Calibrated for crystal-clear mobile readability at both 216x384 and higher resolutions:
 * - Clean luminous tangerine-peach stone base.
 * - Intact circular center ("corazón") + 4 wide rounded petals (top, bottom, left, right),
 *   occupying ~80% of the tile face, with toasted clay groove + subtle warm sunlit lip.
 * - Crisp tile borders so adjacent modules keep seamlessly aligned joints.
 */
export function createPanotTexture(tilePixels = 32): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = tilePixels
  canvas.height = tilePixels
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Could not initialize 2D context for panot texture')
  }

  const s = tilePixels
  const half = s / 2

  // 1. Base sunlit tangerine stone
  ctx.fillStyle = SUDORIN_PALETTE.panotLitCss
  ctx.fillRect(0, 0, s, s)

  // 2. Clean tile border groove + inner top-left amber highlight
  const borderW = Math.max(1.2, s * 0.05)
  ctx.strokeStyle = SUDORIN_PALETTE.panotGrooveCss
  ctx.lineWidth = borderW
  ctx.strokeRect(borderW * 0.5, borderW * 0.5, s - borderW, s - borderW)

  const rim = borderW + 0.5
  ctx.strokeStyle = SUDORIN_PALETTE.panotHighlightCss
  ctx.lineWidth = Math.max(1, s * 0.035)
  ctx.beginPath()
  ctx.moveTo(rim, s - rim)
  ctx.lineTo(rim, rim)
  ctx.lineTo(s - rim, rim)
  ctx.stroke()

  // 3. Four wide rounded petals + intact circular center (~80% of tile face)
  const petalOffset = s * 0.22
  const petalRadius = s * 0.165
  const centerRadius = s * 0.12
  const grooveWidth = Math.max(1.4, s * 0.068)

  const petalCenters: Array<[number, number]> = [
    [half, half - petalOffset], // top
    [half, half + petalOffset], // bottom
    [half - petalOffset, half], // left
    [half + petalOffset, half], // right
  ]

  const drawFlower = (dx: number, dy: number, color: string, lineWidth: number, cleanCenter: boolean) => {
    ctx.save()
    ctx.translate(dx, dy)
    ctx.strokeStyle = color
    ctx.lineWidth = lineWidth

    for (const [px, py] of petalCenters) {
      ctx.beginPath()
      ctx.arc(px, py, petalRadius, 0, Math.PI * 2)
      ctx.stroke()
    }

    if (cleanCenter) {
      // Keep the central heart clean from overlapping petal lines
      ctx.fillStyle = SUDORIN_PALETTE.panotLitCss
      ctx.beginPath()
      ctx.arc(half, half, centerRadius + lineWidth * 0.5, 0, Math.PI * 2)
      ctx.fill()
    }

    // Intact circular center ("corazón")
    ctx.beginPath()
    ctx.arc(half, half, centerRadius, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // Subtle warm sunlit bevel lip shifted slightly down-right
  const hiShift = Math.max(0.75, s * 0.032)
  drawFlower(hiShift, hiShift, SUDORIN_PALETTE.panotHighlightCss, grooveWidth * 0.85, false)

  // Crisp toasted-clay flower groove
  drawFlower(0, 0, SUDORIN_PALETTE.panotGrooveCss, grooveWidth, true)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.NearestFilter
  texture.minFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  return texture
}

/**
 * Generates a red Barcelona bike-lane surface texture with white dashed centerline
 * and iconic painted white bicycle pictograms.
 */
export function createBikeLaneTexture(repeatX = 1): THREE.CanvasTexture {
  const width = 256
  const height = 64
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Could not initialize 2D context for bike lane texture')
  }

  // Terracotta red bike lane asphalt
  ctx.fillStyle = '#CF463C'
  ctx.fillRect(0, 0, width, height)

  // Subtle darker border lines at top and bottom of lane
  ctx.fillStyle = '#A1312B'
  ctx.fillRect(0, 0, width, 3)
  ctx.fillRect(0, height - 3, width, 3)

  // Dashed cream centerline
  ctx.fillStyle = '#FFE0BE'
  const dashW = 14
  const gapW = 14
  for (let x = 6; x < width; x += dashW + gapW) {
    if (x > 96 && x < 160) continue
    ctx.fillRect(x, height / 2 - 2, dashW, 4)
  }

  // Single well-spaced bicycle pictogram per repeat so it aligns cleanly without clutter
  const cx = 128
  const cy = height / 2
  ctx.save()
  ctx.translate(cx, cy)
  ctx.strokeStyle = '#FFE0BE'
  ctx.lineWidth = 3.4
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  ctx.beginPath()
  ctx.arc(-13, 6, 7.5, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(13, 6, 7.5, 0, Math.PI * 2)
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(-13, 6)
  ctx.lineTo(-2, -6)
  ctx.lineTo(10, -6)
  ctx.lineTo(13, 6)
  ctx.moveTo(-2, -6)
  ctx.lineTo(0, 6)
  ctx.lineTo(-13, 6)
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(-6, -9)
  ctx.lineTo(0, -9)
  ctx.moveTo(8, -11)
  ctx.lineTo(13, -11)
  ctx.moveTo(10, -6)
  ctx.lineTo(10, -11)
  ctx.stroke()
  ctx.restore()

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.repeat.set(repeatX, 1)
  texture.magFilter = THREE.NearestFilter
  texture.minFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  return texture
}

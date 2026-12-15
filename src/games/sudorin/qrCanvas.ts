import qrcode from 'qrcode-generator'

export interface RenderQrOptions {
  canvas: HTMLCanvasElement
  value: string
  /** Target CSS side size in pixels (spec recommends 220-260 px) */
  targetCssSize?: number
  /** Quiet zone in modules around all 4 sides (spec minimum: 4) */
  quietZoneModules?: number
}

/**
 * Draws a razor-sharp QR code with exact integer module dimensions,
 * high-contrast dark ink (#111111) on uniform white (#FFFFFF),
 * and at least a 4-module quiet zone around the matrix.
 */
export function renderCrispQrToCanvas({
  canvas,
  value,
  targetCssSize = 240,
  quietZoneModules = 4,
}: RenderQrOptions): { moduleCount: number; pixelSize: number; modulePx: number } {
  const qr = qrcode(0, 'M')
  qr.addData(value)
  qr.make()

  const moduleCount = qr.getModuleCount()
  const totalModules = moduleCount + quietZoneModules * 2
  const dpr = typeof window !== 'undefined' ? Math.max(1, Math.round(window.devicePixelRatio || 1)) : 1

  // Pick exact integer module size in device pixels so zero subpixel blurring ever occurs
  const targetDevicePx = Math.round(targetCssSize * dpr)
  const modulePx = Math.max(2, Math.floor(targetDevicePx / totalModules))
  const pixelSize = totalModules * modulePx
  const actualCssSize = Math.round(pixelSize / dpr)

  canvas.width = pixelSize
  canvas.height = pixelSize
  canvas.style.width = `${actualCssSize}px`
  canvas.style.height = `${actualCssSize}px`

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return { moduleCount, pixelSize, modulePx }
  }

  ctx.imageSmoothingEnabled = false
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, pixelSize, pixelSize)

  ctx.fillStyle = '#111111'
  for (let row = 0; row < moduleCount; row++) {
    for (let col = 0; col < moduleCount; col++) {
      if (qr.isDark(row, col)) {
        ctx.fillRect(
          (col + quietZoneModules) * modulePx,
          (row + quietZoneModules) * modulePx,
          modulePx,
          modulePx,
        )
      }
    }
  }

  return { moduleCount, pixelSize, modulePx }
}

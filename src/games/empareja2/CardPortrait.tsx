import { useEffect, useRef } from 'react'
import type { Empareja2CharacterCard } from './empareja2Types'
import { paintPortrait } from './storyCards'

export default function CardPortrait({ card, size = 512, foregroundOnly = false }: {
  card: Empareja2CharacterCard; size?: number; foregroundOnly?: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    const image = new Image()
    const scene = new Image()
    const draw = () => {
      ctx.setTransform(size / 512, 0, 0, size / 512, 0, 0)
      const loaded = image.naturalWidth && image.complete
      paintPortrait(ctx, card, loaded ? image : null, scene.naturalWidth && scene.complete ? scene : null, foregroundOnly)
      if (!loaded) {
        ctx.fillStyle = '#fff'
        ctx.font = 'bold 180px "Space Grotesk",sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(card.name.slice(0, 1), 256, 256)
      }
    }
    image.onload = scene.onload = draw
    image.onerror = () => {
      image.onerror = null
      if (card.fallbackUrl) image.src = card.fallbackUrl
    }
    if (card.imageUrl) image.src = card.imageUrl
    if (card.sceneUrl) scene.src = card.sceneUrl
    draw()
    return () => { image.onerror = image.onload = scene.onload = null }
  }, [card, size, foregroundOnly])
  return <canvas ref={ref} width={size} height={size} aria-hidden="true" />
}

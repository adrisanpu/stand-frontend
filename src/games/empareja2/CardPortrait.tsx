import { useEffect, useRef } from 'react'
import type { Empareja2CharacterCard } from './empareja2Types'
import { paintPortrait, paintStoryCard } from './storyCards'

export default function CardPortrait({ card, size = 512, foregroundOnly = false, storyRole }: {
  card: Empareja2CharacterCard; size?: number; foregroundOnly?: boolean; storyRole?: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const image = new Image()
    const scene = new Image()
    const draw = () => {
      const loaded = image.naturalWidth && image.complete
      const background = scene.naturalWidth && scene.complete ? scene : null
      if (storyRole) {
        paintStoryCard(canvas, card, storyRole, loaded ? image : null, true, '', background)
        return
      }
      ctx.setTransform(size / 512, 0, 0, size / 512, 0, 0)
      paintPortrait(ctx, card, loaded ? image : null, background, foregroundOnly)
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
  }, [card, size, foregroundOnly, storyRole])
  return <canvas ref={ref} width={storyRole ? 512 : size} height={storyRole ? 706 : size} aria-hidden="true" />
}

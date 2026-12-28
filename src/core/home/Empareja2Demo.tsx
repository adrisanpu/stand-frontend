import { useEffect, useRef } from 'react'
import { publicApi } from '../../api/publicApi'
import type { Empareja2SceneController, Empareja2SceneState } from '../../games/empareja2/empareja2Scene'
import type { Empareja2CatalogPair } from '../../games/empareja2/empareja2Types'
import type { VisualAssets } from '../../games/visualScenario'
import { useOperatorLanguage } from '../shell/operatorLanguage'

export default function Empareja2Demo({ gameId, assets }: { gameId: string; assets?: VisualAssets }) {
  const host = useRef<HTMLDivElement>(null)
  const { t } = useOperatorLanguage()
  useEffect(() => {
    const container = host.current
    if (!container) return
    let stopped = false
    let scene: Empareja2SceneController | undefined
    let timer = 0
    let refresh = 0
    let pairs: Empareja2CatalogPair[] = []
    const images = new Map<string, HTMLImageElement>()
    const stop = () => {
      stopped = true
      window.clearTimeout(timer)
      window.clearTimeout(refresh)
      scene?.dispose()
      scene = undefined
      container.replaceChildren()
      images.clear()
    }
    const fail = (error: unknown) => {
      if (stopped) return
      console.error('EMPAREJA2 home demo unavailable', error)
      stop()
    }
    const labels = {
      selfRole: t('Tú eres', 'You are'), partnerRole: t('Busca a', 'Find'),
      previewRoleLeft: t('Personaje 1', 'Character 1'), previewRoleRight: t('Personaje 2', 'Character 2'),
      tapToZoom: '', zoomedHint: '', loadingCharacter: t('Cargando...', 'Loading...'),
    }
    let step = 0
    let round = 0
    const durations = [600, 600, 600, 600, 600, 1300, 1600, 650, 1600, 1100]
    const state = (): Empareja2SceneState => {
      const pair = pairs[(round + Math.min(step, 5)) % pairs.length]
      return {
        catalogPairs: [pair],
        assignment: step < 5 ? null : { yourCharacter: pair.characters[0], partnerCharacter: pair.characters[1] },
        focusedCard: step === 6 ? 'self' : step === 8 ? 'partner' : null,
        interactive: false, tabHidden: false, reducedMotion: false, labels,
      }
    }
    const schedule = () => {
      timer = window.setTimeout(() => {
        step++
        if (step === durations.length) {
          step = 0
          round++
        }
        try {
          scene?.updateState(state())
          if (!stopped) schedule()
        } catch (error) {
          fail(error)
        }
      }, durations[step])
    }
    const load = async () => {
      const [page, { createEmpareja2Scene }] = await Promise.all([
        publicApi.getEmpareja2Catalog(gameId, { demo: 'home' }),
        import('../../games/empareja2/empareja2Scene'),
      ])
      if (stopped) return
      if (!page.ok || page.demo !== 'home' || page.pairs.length < 5 || !(page.expiresIn > 0)) {
        throw new Error('Invalid EMPAREJA2 demo catalog')
      }
      const nextImages = new Map<string, HTMLImageElement>()
      const nextPairs = await Promise.all(page.pairs.map(async ({ characters }): Promise<Empareja2CatalogPair> => {
        if (characters.length !== 2) throw new Error('Incomplete demo pair')
        const pairCharacters = characters.map(character => ({
          ...character,
          imageUrl: character.imageUrl?.trim() || null,
        }))
        await Promise.all(pairCharacters.map(async ({ name, imageUrl }) => {
          if (!imageUrl) {
            console.warn(`EMPAREJA2 home demo thumbnail missing for ${name}`)
            return
          }
          const image = new Image()
          image.crossOrigin = 'anonymous'
          image.src = imageUrl
          try {
            await image.decode()
            nextImages.set(imageUrl, image)
          } catch {
            console.warn(`EMPAREJA2 home demo thumbnail unavailable for ${name}`)
          }
        }))
        return { characters: [pairCharacters[0], pairCharacters[1]] }
      }))
      if (stopped) return
      pairs = nextPairs
      images.clear()
      nextImages.forEach((image, url) => images.set(url, image))
      if (scene) scene.updateState(state())
      else {
        const canvas = document.createElement('canvas')
        container.append(canvas)
        scene = createEmpareja2Scene({
          canvas, container, assets, demoImages: images, initialState: state(),
          onCardTap: () => {}, onBackdropTap: () => {}, onError: fail,
          onStatus: (status, reason) => { if (status !== 'ready') fail(new Error(reason ?? status)) },
        })
        if (stopped) { stop(); return }
        schedule()
      }
      refresh = window.setTimeout(() => { void load().catch(fail) }, page.expiresIn * 750)
    }
    void load().catch(fail)
    return stop
  }, [gameId, assets, t])
  return <div ref={host} className="home-demo-scene" data-game="EMPAREJA2" aria-hidden="true" />
}

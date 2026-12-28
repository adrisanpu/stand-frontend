import { Component, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  getOperatorGameConfiguration, publishThumbnail, savedGameSettings,
  type EventThumbnail, type OperatorGameConfiguration,
} from '../../api/operatorGames'
import { normalizeGameType } from '../gameTypeMap'
import { getGameById } from '../../games'
import { loadingSceneAssets } from '../../games/sceneAssets'
import { api } from '../../api/api'
import type { Empareja2CatalogPair } from '../../games/empareja2/empareja2Types'
import { resolveParticipantPalette } from '../theme/theme'
import ParticipantPhonePreview from '../participant/ParticipantPhonePreview'
import { OperatorLanguageProvider } from '../shell/operatorLanguage'
import PlayableGamePreview, { previewConfigurationError } from './PlayableGamePreview'

type Props = {
  gameId: string
  force?: boolean
  onComplete: (result: EventThumbnail | null) => void
}

// A loaded DOM overlay alone is not evidence that Three.js has painted the scene.
function hasFrame(source: HTMLCanvasElement) {
  if (!source.width || !source.height) return false
  const sample = document.createElement('canvas')
  sample.width = sample.height = 48
  const ctx = sample.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.drawImage(source, 0, 0, 48, 48)
  const pixels = new Uint32Array(ctx.getImageData(0, 0, 48, 48).data.buffer)
  return pixels.some(value => value !== pixels[0])
}

async function capturePhone(root: HTMLElement, data: OperatorGameConfiguration, signal: AbortSignal) {
  const { toCanvas } = await import('html-to-image')
  const type = normalizeGameType(data.game.gameType)
  await document.fonts.ready
  while (!signal.aborted) {
    await new Promise(requestAnimationFrame)
    if (root.querySelector('[role="alert"]')) throw new Error('Game scene unavailable')
    const scene = root.querySelector<HTMLCanvasElement>('canvas:not(.cross-stage__background)')
    if (scene?.dataset.logoStatus === 'error' || scene?.dataset.charactersStatus === 'error') throw new Error('Game image unavailable')
    if (!scene || loadingSceneAssets(data.visualAssets, data.visualScenario) || scene.dataset.logoStatus === 'loading'
      || (type === 'EMPAREJA2' && scene.dataset.charactersStatus !== 'ready')
      || (type === 'T1MER' && !scene.dataset.modelLoaded) || !hasFrame(scene)) continue
    await Promise.all(Array.from(root.querySelectorAll('img'), img => img.decode()))
    signal.throwIfAborted()
    const image = await toCanvas(root, {
      width: 390, height: 720, pixelRatio: 1, includeQueryParams: true,
      fetchRequestInit: { mode: 'cors', credentials: 'omit', cache: 'reload' },
      onImageErrorHandler: () => { throw new Error('Thumbnail media unavailable') },
    })
    if (!hasFrame(image)) throw new Error('Blank thumbnail')
    return new Promise<Blob>((resolve, reject) => image.toBlob(
      blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png',
    ))
  }
  throw new Error('Capture cancelled')
}

class SceneBoundary extends Component<{ children: ReactNode; onError: () => void }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.onError() }
  render() { return this.state.failed ? null : this.props.children }
}

export default function EventThumbnailJob({ gameId, force = false, onComplete }: Props) {
  const [data, setData] = useState<OperatorGameConfiguration>()
  const [pairs, setPairs] = useState<Empareja2CatalogPair[]>()
  const root = useRef<HTMLDivElement>(null)
  const callback = useRef(onComplete)
  callback.current = onComplete

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const finish = (result: EventThumbnail | null) => {
      if (signal.aborted) return
      controller.abort()
      callback.current(result)
    }
    const timeout = window.setTimeout(() => finish(null), 30000)
    async function run() {
      if (!data) {
        const saved = await getOperatorGameConfiguration(gameId, true)
        if (!saved.thumbnail || saved.thumbnail.unavailable || !saved.formConfig) throw new Error('Missing thumbnail configuration')
        if (saved.thumbnail.url && !force) finish(saved.thumbnail)
        else if (!signal.aborted) {
          if (saved.game.gameType === 'EMPAREJA2') {
            type Pair = { id: string; characters: Empareja2CatalogPair['characters'] }
            const catalog = await api.get<{ ok: boolean; pairs: Pair[]; privatePairs?: Pair[] }>(
              `/v2/events/${encodeURIComponent(gameId)}/catalog?includePrivate=true`)
            if (!catalog.ok || !Array.isArray(catalog.pairs)) throw new Error('Catalog unavailable')
            const selected = savedGameSettings(saved).selectedPairIds
            const available = [...catalog.pairs, ...(catalog.privatePairs ?? [])]
            const chosen = Array.isArray(selected)
              ? selected.map(id => available.find(pair => pair.id === id)).filter((pair): pair is Pair => !!pair)
              : catalog.pairs.filter(pair => pair.characters.length >= 2)
            if (Array.isArray(selected) && chosen.length !== selected.length) throw new Error('Selected pairs unavailable')
            if (!signal.aborted) setPairs(chosen.map(pair => ({ characters: pair.characters })))
          }
          if (!signal.aborted) setData(saved)
        }
        return
      }
      if (!root.current || !data.thumbnail) throw new Error('Missing capture surface')
      const png = await capturePhone(root.current, data, signal)
      signal.throwIfAborted()
      finish(await publishThumbnail(gameId, data.thumbnail.revision, png))
    }
    void run().catch(error => { console.error('Thumbnail generation failed', gameId, error); finish(null) })
    return () => { window.clearTimeout(timeout); controller.abort() }
  }, [data, force, gameId])

  if (!data) return null
  const gameType = normalizeGameType(data.game.gameType)
  const game = getGameById(gameType)
  const { variables, dark } = resolveParticipantPalette(game ?? null, data.formConfig?.appearance)
  const settings = { ...savedGameSettings(data), ...(pairs ? { catalogPairs: pairs } : {}) }
  const language = data.formConfig?.defaultLanguage ?? 'es'
  const error = previewConfigurationError(gameType, settings)
  return createPortal(<div aria-hidden="true" {...{ inert: '' }} className="fixed top-0 left-[-10000px] pointer-events-none">
    <div ref={root} data-mobile-snapshot className="h-[720px] w-[390px] overflow-hidden">
      <SceneBoundary onError={() => callback.current(null)}>
        <OperatorLanguageProvider initialLanguage={language}>
          {error ? <p role="alert">{error}</p> :
            <ParticipantPhonePreview screen="play" mode="stage" gameType={gameType} gameStyle={data.gameStyle} visualScenario={data.visualScenario} visualAssets={data.visualAssets} language={language}
              appearance={data.formConfig?.appearance} logoUrl={data.formLogoUrl} bannerUrl={data.formBannerUrl}
              prizeCatalog={data.prizeCatalog} stageSettings={settings}>
              <PlayableGamePreview gameType={gameType} settings={settings} theme={{
                primary: variables['--color-primary'], accent: variables['--color-accent'],
                background: variables['--color-background'], surface: variables['--color-surface'],
                textMain: variables['--color-text-main'], textSub: variables['--color-text-sub'],
                mode: dark ? 'dark' : 'light',
                clientLogoUrl: gameType === 'IMPOSTOR' ? null : data.formLogoUrl || game?.assets?.logo,
                gameName: gameType === 'IMPOSTOR' ? data.game.gameName : game?.name,
              }} />
            </ParticipantPhonePreview>}
        </OperatorLanguageProvider>
      </SceneBoundary>
    </div>
  </div>, document.body)
}

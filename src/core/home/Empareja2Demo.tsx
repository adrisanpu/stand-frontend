import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import qrcode from 'qrcode-generator'
import { publicApi } from '../../api/publicApi'
import type { PrizeNotification } from '../../api/publicApi'
import { getGameById } from '../../games'
import type { Empareja2SceneController, Empareja2SceneState } from '../../games/empareja2/empareja2Scene'
import type { Empareja2CatalogPair } from '../../games/empareja2/empareja2Types'
import { participantPair } from '../../games/empareja2/storyCards'
import Empareja2ValidationDock from '../../games/empareja2/Empareja2ValidationDock'
import Empareja2ParticipantResult from '../../games/empareja2/Empareja2ParticipantResult'
import '../../games/empareja2/empareja2Stage.css'
import type { VisualAssets } from '../../games/visualScenario'
import { OverlayPreplayCard } from '../gameRuntime/OverlayGameHost'
import { ParticipantLanguageProvider } from '../participant/participantLanguage'
import { NativeAwardList } from '../participant/NativePrizeClaims'
import PrizeCardHeader, { instagramButtonClass, InstagramIcon, prizeCardClass } from '../participant/PrizeCardHeader'
import RafflePreview from '../participant/RafflePreview'
import type { GamePrize } from '../prizes'
import { useOperatorLanguage } from '../shell/operatorLanguage'

const timeline = [
  { phase: 'preplay', duration: 1800 },
  { phase: 'pressPlay', duration: 400 },
  { phase: 'spin', duration: 800, pairIndex: 0 },
  { phase: 'spin', duration: 800, pairIndex: 1 },
  { phase: 'spin', duration: 800, pairIndex: 2 },
  { phase: 'spin', duration: 800, pairIndex: 3 },
  { phase: 'spin', duration: 800, pairIndex: 4 },
  { phase: 'assignment', duration: 1000 },
  { phase: 'clickSelf', duration: 450 },
  { phase: 'zoomSelf', duration: 1600 },
  { phase: 'assignment', duration: 400 },
  { phase: 'clickPartner', duration: 450 },
  { phase: 'zoomPartner', duration: 1600 },
  { phase: 'code', duration: 500, code: '' },
  { phase: 'code', duration: 500, code: '4' },
  { phase: 'code', duration: 500, code: '48' },
  { phase: 'code', duration: 500, code: '482' },
  { phase: 'code', duration: 500, code: '4826' },
  { phase: 'validating', duration: 1000 },
  { phase: 'success', duration: 4000 },
] as const

const demoQr = qrcode(0, 'M')
demoQr.addData('DEMO-NOT-VALID')
demoQr.make()
const demoQrImage = demoQr.createDataURL(6, 12)

function FitOverlayContent({ children }: { children: ReactNode }) {
  const container = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  useLayoutEffect(() => {
    const frame = container.current
    const card = content.current
    if (!frame || !card) return
    const resize = () => {
      if (!frame.clientWidth || !frame.clientHeight || !card.offsetWidth || !card.offsetHeight) return
      setScale(Math.min(1, frame.clientWidth / card.offsetWidth, frame.clientHeight / card.offsetHeight))
    }
    resize()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(resize)
    observer.observe(frame)
    observer.observe(card)
    return () => observer.disconnect()
  }, [])
  return <div ref={container} className="home-empareja2-fit">
    <div ref={content} className="play-card card overlay-game-host__card home-empareja2-fit-content"
      style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
      {children}
    </div>
  </div>
}

export default function Empareja2Demo({ gameId, assets, prize, raffle, notification, clientLogoUrl }: {
  gameId: string; assets?: VisualAssets; prize?: GamePrize; raffle?: GamePrize; notification?: PrizeNotification; clientLogoUrl?: string | null
}) {
  const host = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState<{ step: number; pair: Empareja2CatalogPair } | null>(null)
  const [scale, setScale] = useState(1)
  const snapshot = useRef({ prize, raffle, notification, clientLogoUrl })
  const { t, language } = useOperatorLanguage()
  useEffect(() => {
    const element = host.current
    if (!element) return
    const resize = () => {
      const { clientWidth: width, clientHeight: height } = element
      if (width > 0 && height > 0) setScale(Math.min(width / 360, height / 780))
    }
    resize()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const container = host.current
    if (!container) return
    setVisible(null)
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
      setVisible(null)
    }
    const labels = {
      selfRole: t('Tú eres', 'You are'), partnerRole: t('Busca a', 'Find'),
      previewRoleLeft: t('Personaje 1', 'Character 1'), previewRoleRight: t('Personaje 2', 'Character 2'),
      tapToZoom: t('Toca para ampliar', 'Tap to enlarge'),
      zoomedHint: t('Toca para cerrar', 'Tap to close'), loadingCharacter: t('Cargando...', 'Loading...'),
    }
    let step = 0
    let order: string[] | undefined
    const state = (): Empareja2SceneState => {
      const entry = timeline[step]
      const pair = pairs[entry.phase === 'spin' ? entry.pairIndex : 0]
      const assigned = !['preplay', 'pressPlay', 'spin'].includes(entry.phase)
      return {
        catalogPairs: [pair],
        assignment: assigned ? { yourCharacter: pair.characters[0], partnerCharacter: pair.characters[1] } : null,
        focusedCard: entry.phase === 'zoomSelf' ? 'self' : entry.phase === 'zoomPartner' ? 'partner' : null,
        interactive: assigned, tabHidden: false, reducedMotion: false, labels,
      }
    }
    const schedule = () => {
      timer = window.setTimeout(() => {
        step++
        if (step === timeline.length) {
          step = 0
        }
        try {
          scene?.updateState(state())
          if (!stopped) {
            setVisible({ step, pair: pairs[0] })
            schedule()
          }
        } catch (error) {
          fail(error)
        }
      }, timeline[step].duration)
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
        const pair = participantPair({ characters: [pairCharacters[0], pairCharacters[1]] })
        const resources = pair.characters.flatMap(card => card.sceneUrl
          ? [card, { name: card.name, imageUrl: card.sceneUrl }] : [card])
        await Promise.all(resources.map(async ({ name, imageUrl }) => {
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
        return pair
      }))
      if (stopped) return
      const key = (pair: Empareja2CatalogPair) => JSON.stringify(pair.characters.map(character => character.name))
      if (!order) order = nextPairs.map(key)
      const refreshed = order.map(id => nextPairs.find(pair => key(pair) === id))
      if (refreshed.some(pair => !pair)) throw new Error('Demo catalog changed during playback')
      pairs = refreshed as Empareja2CatalogPair[]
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
        setVisible({ step, pair: pairs[0] })
        schedule()
      }
      if (!stopped) refresh = window.setTimeout(() => { void load().catch(fail) }, page.expiresIn * 750)
    }
    void load().catch(fail)
    return stop
  }, [gameId, assets, t])
  const current = visible === null ? null : timeline[visible.step]
  const showDock = current && ['assignment', 'clickSelf', 'clickPartner', 'code', 'validating'].includes(current.phase)
  const partnerCode = current?.phase === 'code' ? current.code : current?.phase === 'validating' ? '4826' : ''
  const focused = current?.phase === 'zoomSelf' ? 'self' : current?.phase === 'zoomPartner' ? 'partner' : null
  const assigned = current && !['preplay', 'pressPlay', 'spin'].includes(current.phase)
  const overlay = current && ['preplay', 'pressPlay', 'success'].includes(current.phase)
  const demoPrize = snapshot.current.prize
  const demoRaffle = snapshot.current.raffle?.name.trim() ? snapshot.current.raffle : undefined
  const instagram = snapshot.current.notification
    ? snapshot.current.notification.instagram === true
    : demoPrize?.deliveryChannel === 'instagram'
  const emailOnly = snapshot.current.notification?.email === true && !snapshot.current.notification.play
  const labels = {
    yourCode: t('Tu código', 'Your code'), partnerCode: t('Código de tu pareja', 'Partner code'),
    unavailable: t('No disponible', 'Unavailable'), validateAction: t('Validar pareja', 'Validate pair'),
    validating: t('Validando...', 'Validating...'), recoverStatus: t('Comprobar estado', 'Check status'),
    checkingStatus: t('Comprobando...', 'Checking...'),
  }
  const logo = snapshot.current.clientLogoUrl || getGameById('EMPAREJA2')?.assets?.logo
  return <>
    <div ref={host} className="home-demo-scene" data-game="EMPAREJA2" aria-hidden="true" />
    {current && visible && <ParticipantLanguageProvider initialLanguage={language} key={language}>
      <div ref={element => { element?.setAttribute('inert', '') }} className="home-empareja2-view"
        style={{ transform: `translate(-50%, -50%) scale(${scale})` }} aria-hidden="true">
        {assigned && current.phase !== 'success' && <div className="empareja2-stage__hud">
          <div className="empareja2-stage__card-actions">
            {visible.pair.characters.map((character, index) => <div key={index}
              className={`empareja2-stage__card-chip${focused === (index === 0 ? 'self' : 'partner') ? ' empareja2-stage__card-chip--active' : ''}`}>
              <span className="empareja2-stage__card-chip-role">{index === 0 ? t('Tú eres', 'You are') : t('Busca a', 'Find')}</span>
              <span>{character.name}</span>
            </div>)}
          </div>
          {focused && <div className="empareja2-stage__zoom-bar">
            <div className="min-w-0 text-left">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7a6d5b]">{focused === 'self' ? t('Tú eres', 'You are') : t('Busca a', 'Find')}</p>
              <p className="truncate text-base font-bold text-[#1f1b16]">{visible.pair.characters[focused === 'self' ? 0 : 1].name}</p>
            </div>
            <span className="empareja2-stage__zoom-close">{t('Cerrar', 'Close')}</span>
          </div>}
          {showDock && <Empareja2ValidationDock ownCode="2714" partnerCode={partnerCode} labels={labels}
            inputId="home-demo-partner-code" onSubmit={event => event.preventDefault()} onPartnerCodeChange={() => {}}
            submitting={current.phase === 'validating'} />}
        </div>}
        {snapshot.current.clientLogoUrl && assigned && current.phase !== 'success' && <div className="empareja2-stage__brand">
          <img className="empareja2-stage__brand-logo" src={snapshot.current.clientLogoUrl} alt="" />
        </div>}
        {overlay && <div className={`play-shell overlay-game-host home-empareja2-overlay${current.phase === 'success' ? ' overlay-game-host--compact-result' : ''}`}>
          <div className={`overlay-game-host__layer${current.phase === 'success' ? ' overlay-game-host__layer--result' : ''}`}>
            <FitOverlayContent key={current.phase === 'success' ? 'result' : 'preplay'}>
                {current.phase !== 'success' ? <>
                  {logo && <img src={logo} alt="" className="play-logo mx-auto w-auto max-w-full object-contain" />}
                  <OverlayPreplayCard player={{ displayName: t('Jugador', 'Player'), validationCode: 2714 }} gameMeta={null}
                    showValidationCode hint="Descubre a tu personaje, encuentra a tu pareja en el evento y validad vuestros dos códigos." onPlay={() => {}} />
                </> : <>
                  <Empareja2ParticipantResult result={{ validated: true, yourCharacterName: visible.pair.characters[0].name,
                    partnerCharacterName: visible.pair.characters[1].name }} prizeOutcome={demoPrize ? 'won' : 'not_applicable'} />
                  {demoPrize && (instagram
                    ? <article className={prizeCardClass}>
                      <PrizeCardHeader eyebrow={t('Tu premio', 'Your prize')} name={demoPrize.name} prize={demoPrize} />
                      <div className={instagramButtonClass}><InstagramIcon />{t('Reclamar premio', 'Claim prize')}</div>
                    </article>
                    : emailOnly
                    ? <NativeAwardList awards={[{ ...demoPrize, id: 'demo', state: 'available',
                      deliveryChannels: snapshot.current.notification }]} />
                    : <article className={prizeCardClass}>
                      <PrizeCardHeader eyebrow={t('Tu premio', 'Your prize')} name={demoPrize.name} prize={demoPrize} />
                      <div className="p-4 rounded-xl bg-white/5 border border-white/10 mx-auto w-fit native-award-qr !bg-white !p-3">
                        <img src={demoQrImage} alt={t('QR de demostración no válido', 'Invalid demonstration QR')}
                          className="rounded-lg w-full h-auto" style={{ maxWidth: '220px', maxHeight: '220px' }} />
                      </div>
                    </article>)}
                  {demoRaffle && <RafflePreview prize={demoRaffle} instagram={snapshot.current.notification?.instagram === true} language={language} />}
                  {(demoPrize || demoRaffle) && <p className="home-empareja2-demo-label">{demoRaffle
                    ? t('Demostración · sin reclamación ni inscripción real', 'Demonstration · no real claim or entry')
                    : t('Demostración · premio no reclamable', 'Demonstration · prize cannot be claimed')}</p>}
                </>}
            </FitOverlayContent>
          </div>
        </div>}
        {(current.phase === 'pressPlay' || current.phase === 'clickSelf' || current.phase === 'clickPartner') &&
          <div className={`home-empareja2-tap home-empareja2-tap--${current.phase}`} />}
      </div>
    </ParticipantLanguageProvider>}
  </>
}

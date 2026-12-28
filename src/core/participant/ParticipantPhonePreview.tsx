import type { CSSProperties, ReactNode } from 'react'
import { getGameById } from '../../games'
import { stageStyleProps, type GameStyle } from '../../games/gameStyles'
import { VisualAssetsContext, VisualScenarioContext, useSceneAssets, type VisualAssets, type VisualScenario } from '../../games/visualScenario'
import { isStackConfig } from '../../games/stack/stackLogic'
import { DEFAULT_CROSS_CONFIG, isCrossConfig } from '../../games/cross/crossTypes'
import { EMPAREJA2_PREVIEW_SAMPLE_PAIRS } from '../../games/empareja2/empareja2Types'
import { normalizeGameType } from '../gameTypeMap'
import OverlayGameHost from '../gameRuntime/OverlayGameHost'
import { getGameModule } from '../gameRuntime/registry'
import type { PrizeCatalog } from '../prizes'
import type { ParticipantAppearance } from '../theme/appearance'
import { resolveParticipantPalette } from '../theme/theme'
import ParticipantPrizePromo from './ParticipantPrizePromo'
import { ParticipantLanguageProvider, ParticipantLanguageSelector, useParticipantLanguage } from './participantLanguage'
import './participant.css'

export type ParticipantPhoneFrame = {
  gameStyle?: GameStyle
  visualScenario?: VisualScenario
  visualAssets?: VisualAssets
  stageSettings?: Record<string, unknown>
  appearance?: ParticipantAppearance | null
  logoUrl?: string | null
  bannerUrl?: string | null
  prizeCatalog?: PrizeCatalog
}

export type ParticipantPhonePreviewProps = ParticipantPhoneFrame & {
  gameType: string
  /** `form` mirrors the join/quiz steps (the form renders its own header); `play` mirrors the game steps. */
  screen: 'form' | 'play'
  /** For registered overlay modules: `overlay` renders the Typeform overlay over the live game stage; `stage` renders full-bleed gameplay. */
  mode?: 'overlay' | 'stage'
  language?: 'es' | 'en'
  label?: string
  className?: string
  children: ReactNode
}

/** Renders children inside the same shell, card and theme a participant sees on their phone, scoped to this frame. */
export default function ParticipantPhonePreview({
  gameType,
  screen,
  mode = 'overlay',
  language = 'es',
  label,
  className = '',
  children,
  ...frame
}: ParticipantPhonePreviewProps) {
  const normalizedType = normalizeGameType(gameType)
  const game = getGameById(normalizedType)
  const palette = resolveParticipantPalette(game ?? null, frame.appearance ?? undefined)
  return <div role="group" aria-label={label} data-participant-theme={palette.dark ? 'dark' : 'light'}
    className={`participant-preview mx-auto w-full max-w-md overflow-hidden rounded-xl ${className}`}
    style={palette.variables as CSSProperties}>
    <ParticipantLanguageProvider key={language} initialLanguage={language}>
      <PhoneShell gameType={normalizedType} screen={screen} mode={mode} palette={palette} {...frame}>{children}</PhoneShell>
    </ParticipantLanguageProvider>
  </div>
}

function PhoneShell({
  gameType,
  screen,
  mode,
  palette,
  stageSettings,
  gameStyle,
  visualScenario,
  visualAssets,
  logoUrl,
  bannerUrl,
  prizeCatalog,
  children,
}: ParticipantPhoneFrame & {
  gameType: string
  screen: 'form' | 'play'
  mode: 'overlay' | 'stage'
  palette: ReturnType<typeof resolveParticipantPalette>
  children: ReactNode
}) {
  const { language, t } = useParticipantLanguage()
  const game = getGameById(gameType)
  const registeredModule = getGameModule(gameType)
  const stableAssets = useSceneAssets(visualAssets)
  const logo = logoUrl || game?.assets?.logo
  const showLogo = !!logo && !(screen === 'form' && logoUrl)

  if (registeredModule) {
    if (mode === 'stage') {
      return <VisualScenarioContext.Provider value={visualScenario}>
        <VisualAssetsContext.Provider value={stableAssets}>
          <div lang={language} {...stageStyleProps(gameType, gameStyle, gameType === 'EMPAREJA2' ? visualScenario : undefined)} className="play-shell overlay-game-host overlay-game-host--contained font-sans">
            {children}
          </div>
        </VisualAssetsContext.Provider>
      </VisualScenarioContext.Provider>
    }
    return (
      <OverlayGameHost
        contained
        module={registeredModule}
        gameStyle={gameStyle}
        visualScenario={visualScenario}
        visualAssets={visualAssets}
        language={language}
        overlayMode={screen === 'play' ? 'result' : 'modal'}
        stagePhase="overlay_locked"
        theme={{
          primary: palette.variables['--color-primary'] ?? '#ffffff',
          accent: palette.variables['--color-accent'] ?? '#e5e7eb',
          background: palette.variables['--color-background'] ?? '#090c0f',
          surface: palette.variables['--color-surface'] ?? 'rgba(255,255,255,0.04)',
          textMain: palette.variables['--color-text-main'] ?? '#f8fafc',
          textSub: palette.variables['--color-text-sub'] ?? '#cbd5e1',
          mode: palette.dark ? 'dark' : 'light',
          clientLogoUrl: gameType === 'IMPOSTOR' ? null : (logoUrl ?? null),
          gameName: game?.name ?? gameType,
        }}
        player={null}
        config={gameType === 'CROSS'
          ? { ...(isCrossConfig(stageSettings) ? stageSettings : DEFAULT_CROSS_CONFIG), language, canStart: false }
          : gameType === 'STACK' && isStackConfig(stageSettings)
          ? { stackConfig: stageSettings, canStart: false }
          : gameType === 'EMPAREJA2'
          ? {
              assignment: null,
              catalogPairs: EMPAREJA2_PREVIEW_SAMPLE_PAIRS,
              catalogStatus: 'ready',
              hostHandlesWebglBlocker: false,
            }
          : gameType === 'IMPOSTOR'
          ? {
              roundState: null,
              hostHandlesWebglBlocker: false,
            }
          : {}}
        result={null}
        prizeOutcome={screen === 'play' ? 'won' : 'pending'}
        onStageComplete={() => {}}
        prizePromo={<ParticipantPrizePromo catalog={prizeCatalog} stickers />}
        overlayContent={
          <>
            {screen === 'play' && gameType !== 'IMPOSTOR' && bannerUrl && <img src={bannerUrl} alt="" className="max-h-44 w-full rounded-xl object-cover" />}
            {showLogo && <img src={logo} alt={logoUrl ? t('Logo del cliente') : game?.name}
              className="play-logo mx-auto w-auto max-w-full object-contain" />}
            {children}
          </>
        }
      />
    )
  }

  return <div lang={language} className="play-shell bg-club text-textMain font-sans">
    <div className="relative mx-auto max-w-md w-full flex flex-col">
      <ParticipantPrizePromo catalog={prizeCatalog} stickers />
      <div className="relative w-full">
        <ParticipantLanguageSelector />
        <div className="play-card card relative w-full">
          {screen === 'play' && bannerUrl && <img src={bannerUrl} alt="" className="max-h-44 w-full rounded-xl object-cover" />}
          {showLogo && <img src={logo} alt={logoUrl ? t('Logo del cliente') : game?.name}
            className="play-logo mx-auto w-auto max-w-full object-contain" />}
          {children}
        </div>
      </div>
    </div>
  </div>
}

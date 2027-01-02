import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { getHomeCanvas, saveHomeCanvas, type HomeCanvasResponse } from '../../api/homeCanvas'
import { fetchUserMedia, uploadHomeBackground, type UserMediaItem } from '../../api/userMedia'
import { getGameById } from '../../games'
import { useOperatorLanguage } from '../shell/operatorLanguage'
import type { ParticipantAppearance } from '../theme/appearance'
import HomeCanvas from './HomeCanvas'
import type { HomeDemoData } from './HomeDemo'
import useHomeSamples from './HomeSamples'
import {
  HOME_GRID, HOME_UNIT, HOME_ITEM_TYPES, HOME_MIN_SIZE, canPlaceHomeItem, findHomeSpace, homeText,
  type HomeCanvasConfig, type HomeComposition, type HomeItem, type HomeItemType, type HomeOrientation, type HomeStyle,
} from './canvasModel'
import { homePreviewTheme } from './previewTheme'
import IconButton, { iconPaths } from '../ui/IconButton'
import SaveButton from '../ui/SaveButton'
import ConfigurationActions from '../ui/ConfigurationActions'

type Props = {
  gameId: string
  gameName: string
  appearance: ParticipantAppearance | null
  logoSrc?: string | null
  stageSettings?: HomeDemoData['settings']
  gameStyle?: HomeDemoData['gameStyle']
  visualDraft?: Pick<HomeDemoData, 'visualScenario' | 'visualAssets'>
  prizeCatalog?: HomeDemoData['prizeCatalog']
  prizeNotification?: HomeDemoData['prizeNotification']
  readOnly?: boolean
  advanced: boolean
  actionsActive?: boolean
  onDirtyChange?: (dirty: boolean) => void
  onBusyChange?: (busy: boolean) => void
  onReadyChange?: (ready: boolean) => void
  onSaved?: () => void
  onPreviewChange?: (config: HomeCanvasConfig, orientation: HomeOrientation, urls: Record<HomeOrientation, string | null>) => void
}

function StyleControls<T extends HomeStyle>({ value, inherited, onChange, advanced, canvas = false, backgroundOnly = false, onInvalid }: {
  value: T
  inherited: HomeStyle
  onChange: (value: T) => void
  advanced: boolean
  canvas?: boolean
  backgroundOnly?: boolean
  onInvalid: (message: string) => void
}) {
  const { t } = useOperatorLanguage()
  const effectiveSize = value.fontSize ?? inherited.fontSize ?? 48
  const [sizeInput, setSizeInput] = useState(String(effectiveSize))
  useEffect(() => { setSizeInput(String(effectiveSize)) }, [effectiveSize])
  const commitSize = () => {
    const fontSize = Number(sizeInput)
    if (sizeInput.trim() && Number.isInteger(fontSize) && fontSize >= 16 && fontSize <= 160) {
      if (fontSize !== effectiveSize) onChange({ ...value, fontSize })
    } else {
      setSizeInput(String(effectiveSize))
      onInvalid(t('El tamaño del texto debe ser un entero entre 16 y 160.', 'Text size must be an integer between 16 and 160.'))
    }
  }
  const colors = [
    ...(canvas ? [{ key: 'backgroundColor' as const, label: t('Color de fondo del lienzo', 'Canvas background color') }] : []),
    { key: 'accentColor' as const, label: canvas ? t('Color de acento del lienzo', 'Canvas accent color') : t('Color de acento', 'Accent color') },
    { key: 'color' as const, label: canvas ? t('Color de texto normal del lienzo', 'Canvas normal text color') : t('Color', 'Color') },
  ].filter(({ key }) => backgroundOnly ? key === 'backgroundColor' : key !== 'backgroundColor')
  const sizeLabel = canvas ? t('Tamaño general del texto', 'General text size') : t('Tamaño del texto', 'Text size')
  const shortLabels = { backgroundColor: t('Fondo', 'Background'), accentColor: t('Acento', 'Accent'), color: t('Texto', 'Text') }
  return <div className="flex flex-wrap items-end gap-2">
    {colors.map(({ key, label }) => <fieldset key={key} disabled={!advanced} className="flex items-end gap-0.5">
      <label className="flex flex-col gap-1 text-[11px] text-textSub">{shortLabels[key]} {!advanced && '(Event)'}
        <input type="color" aria-label={`${label}${!advanced ? ' (Event)' : ''}`} title={label}
          className="h-9 w-10 cursor-pointer rounded-md border border-current/20 bg-surface p-1" value={value[key] ?? inherited[key] ?? '#FFFFFF'}
          onChange={event => onChange({ ...value, [key]: event.target.value })} /></label>
      <button type="button" disabled={value[key] === undefined} className="h-9 w-7 rounded-md text-sm hover:bg-primary/10 disabled:opacity-30"
        aria-label={`${t('Restablecer', 'Reset')} ${label}`}
        title={t('Heredar', 'Inherit')}
        onClick={() => onChange({ ...value, [key]: undefined })}>↺</button>
    </fieldset>)}
    {!backgroundOnly && <><div className="flex items-end gap-0.5">
      <label className="flex flex-col gap-1 text-[11px] text-textSub">{t('Tamaño', 'Size')}
        <input type="number" aria-label={sizeLabel} min={16} max={160} step={1} value={sizeInput}
          className="h-9 w-16 rounded-md border border-current/20 bg-surface px-2 text-sm text-textMain"
          onChange={event => {
            setSizeInput(event.target.value)
            onInvalid('')
          }}
          onBlur={commitSize}
          onKeyDown={event => {
            if (event.key === 'Enter') {
              event.preventDefault()
              event.currentTarget.blur()
            }
          }} /></label>
      <button type="button" disabled={value.fontSize === undefined} className="h-9 w-7 rounded-md text-sm hover:bg-primary/10 disabled:opacity-30"
        aria-label={`${t('Restablecer', 'Reset')} ${sizeLabel}`}
        title={t('Heredar', 'Inherit')}
        onClick={() => onChange({ ...value, fontSize: undefined })}>↺</button>
    </div>
    <div className="flex items-end gap-0.5">
      <button type="button" aria-pressed={value.bold ?? inherited.bold ?? false} aria-label={t('Negrita', 'Bold')} title={t('Negrita', 'Bold')}
        className={`h-9 w-9 rounded-md border text-base font-bold ${(value.bold ?? inherited.bold) ? 'border-primary bg-primary/10' : 'border-current/20 hover:bg-primary/10'}`}
        onClick={() => onChange({ ...value, bold: !(value.bold ?? inherited.bold ?? false) })}>
        B
      </button>
      <button type="button" disabled={value.bold === undefined} className="h-9 w-7 rounded-md text-sm hover:bg-primary/10 disabled:opacity-30"
        aria-label={t('Restablecer negrita', 'Reset bold')} title={t('Heredar', 'Inherit')}
        onClick={() => onChange({ ...value, bold: undefined })}>↺</button>
    </div></>}
  </div>
}

export default function HomeCanvasEditor({ gameId, gameName, appearance, logoSrc, stageSettings, gameStyle, visualDraft, prizeCatalog, prizeNotification, readOnly = false, advanced, actionsActive = true, onDirtyChange, onBusyChange, onPreviewChange, onReadyChange, onSaved }: Props) {
  const { t } = useOperatorLanguage()
  const samples = useHomeSamples()
  const [confirmed, setConfirmed] = useState<HomeCanvasResponse | null>(null)
  const [draft, setDraft] = useState<HomeCanvasConfig | null>(null)
  const [orientation, setOrientation] = useState<HomeOrientation>('landscape')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const previewRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState({ zoom: 1, x: 0, y: 0 })
  const pan = useRef<{ pointerId: number; x: number; y: number; initialX: number; initialY: number } | null>(null)
  const busyRef = useRef(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [uncertain, setUncertain] = useState(false)
  const [reload, setReload] = useState(0)
  const [confirmReload, setConfirmReload] = useState(false)
  const [uploadedMedia, setUploadedMedia] = useState<UserMediaItem[]>([])
  const drag = useRef<{ item: HomeItem; x: number; y: number; unit: number; resize: boolean } | null>(null)
  const callbacks = useRef({ onDirtyChange, onBusyChange, onPreviewChange, onReadyChange, t })
  const boundPan = (element: HTMLElement, zoom: number, x: number, y: number) => {
    const rect = element.getBoundingClientRect()
    const stage = element.querySelector<HTMLElement>('[data-home-stage]')
    const stageRect = stage?.getBoundingClientRect()
    const currentZoom = viewport.zoom || 1
    const width = (stageRect?.width ?? rect.width) / currentZoom * zoom
    const height = (stageRect?.height ?? rect.height) / currentZoom * zoom
    const limitX = Math.max(0, (rect.width + width) / 2 - Math.min(60, width / 2))
    const limitY = Math.max(0, (rect.height + height) / 2 - Math.min(60, height / 2))
    return { x: Math.max(-limitX, Math.min(limitX, x)), y: Math.max(-limitY, Math.min(limitY, y)) }
  }
  const boundPanRef = useRef(boundPan)
  boundPanRef.current = boundPan
  const hasDraft = !!draft
  useEffect(() => {
    const element = viewportRef.current
    if (!element || !hasDraft) return
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return
      event.preventDefault()
      const rect = element.getBoundingClientRect()
      const x = event.clientX - rect.left - rect.width / 2
      const y = event.clientY - rect.top - rect.height / 2
      setViewport(current => {
        const zoom = Math.min(4, Math.max(1, current.zoom * Math.exp(-event.deltaY * 0.0015)))
        const ratio = zoom / current.zoom
        return { zoom, ...(zoom === 1 ? { x: 0, y: 0 }
          : boundPanRef.current(element, zoom, x - (x - current.x) * ratio, y - (y - current.y) * ratio)) }
      })
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [hasDraft])
  callbacks.current = { onDirtyChange, onBusyChange, onPreviewChange, onReadyChange, t }
  const dirty = !!confirmed && !!draft && JSON.stringify(confirmed.homeCanvas) !== JSON.stringify(draft)
  useEffect(() => { callbacks.current.onDirtyChange?.(dirty) }, [dirty])
  useEffect(() => {
    callbacks.current.onReadyChange?.(!!confirmed && !!draft && !busy && !dirty && !error && !uncertain)
  }, [confirmed, draft, busy, dirty, error, uncertain])
  useEffect(() => {
    if (!draft || !confirmed) return
    const url = (key: HomeOrientation) => uploadedMedia.find(item => item.key === draft[key].background?.key)?.url
      ?? (draft[key].background?.key === confirmed.homeCanvas[key].background?.key ? confirmed.homeBackgroundUrls[key] : null)
    callbacks.current.onPreviewChange?.(draft, orientation, { landscape: url('landscape') ?? null, portrait: url('portrait') ?? null })
  }, [draft, orientation, confirmed, uploadedMedia])
  useEffect(() => () => {
    callbacks.current.onDirtyChange?.(false)
    callbacks.current.onBusyChange?.(false)
  }, [])
  useEffect(() => {
    let active = true
    busyRef.current = true
    setBusy(true)
    callbacks.current.onBusyChange?.(true)
    setError('')
    setConfirmed(null)
    setDraft(null)
    setUploadedMedia([])
    void getHomeCanvas(gameId).then(result => {
      if (!active) return
      setConfirmed(result)
      setDraft(result.homeCanvas)
      setUncertain(false)
      setSelectedId(null)
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : callbacks.current.t('No se pudo cargar el lienzo.', 'Could not load the canvas.'))
    }).finally(() => {
      if (!active) return
      busyRef.current = false
      setBusy(false)
      callbacks.current.onBusyChange?.(false)
    })
    return () => { active = false }
  }, [gameId, reload])
  const disabled = busy || readOnly || confirmed?.readOnly || uncertain
  const composition = draft?.[orientation]
  const selected = composition?.items.find(item => item.id === selectedId)
  const definition = confirmed ? getGameById(confirmed.gameType) : undefined
  const light = appearance?.themeMode === 'light'
  const inheritedStyle: HomeStyle = {
    backgroundColor: light ? '#F5F5F7' : definition?.colors.background ?? '#0B0A12',
    accentColor: appearance?.colors?.primary ?? definition?.colors.primary ?? '#9CA3AF',
    color: light ? '#0F172A' : definition?.colors.textMain ?? '#EAEAF2',
    fontSize: 48,
  }
  const labels: Record<HomeItemType, string> = {
    qr: 'QR', logo: t('Logo / nombre', 'Logo / name'), players: t('Jugadores', 'Players'),
    ranking: t('Ranking', 'Leaderboard'), raffle: t('Sorteo y ganadores', 'Raffle and winners'),
    prizes: t('Premios', 'Prizes'), text: t('Texto', 'Text'), demo: t('Demostración', 'Demo'),
  }
  const change = (patch: Partial<HomeComposition>) => {
    setDraft(current => current ? { ...current, [orientation]: { ...current[orientation], ...patch } } : current)
    setNotice('')
  }
  const updateItem = (next: HomeItem) => {
    if (!composition) return
    if (!canPlaceHomeItem(next, composition.items, orientation)) {
      setNotice(t('No cabe: evita solapamientos, respeta el tamaño mínimo y los límites del lienzo.', 'Cannot fit: avoid overlaps and respect minimum sizes and canvas bounds.'))
      return
    }
    change({ items: composition.items.map(item => item.id === next.id ? next : item) })
  }
  const add = (type: HomeItemType) => {
    if (!composition || disabled) return
    const minimum = HOME_MIN_SIZE[type]
    const item = findHomeSpace({
      id: crypto.randomUUID(), type, x: 0, y: 0,
      w: type === 'qr' ? 8 : type === 'text' ? 6 : type === 'prizes' ? 8 : Math.max(6, minimum.w),
      h: type === 'qr' ? 9 : type === 'text' ? 2 : type === 'prizes' ? 3 : Math.max(4, minimum.h),
      ...(type === 'text' ? { text: t('Tu texto aquí', 'Your text here') } : {}),
    }, composition.items, orientation)
    if (!item) { setNotice(t('No hay espacio libre. Reduce o elimina otro componente.', 'No free space. Resize or remove another component.')); return }
    change({ items: [...composition.items, item] })
    setSelectedId(item.id)
  }
  const start = (event: PointerEvent<HTMLButtonElement>, item: HomeItem, resize: boolean) => {
    if (disabled || event.button !== 0) return
    const stage = event.currentTarget.closest('[data-home-stage]')
    if (!stage) return
    setSelectedId(item.id)
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      item, x: event.clientX, y: event.clientY,
      unit: stage.getBoundingClientRect().width / HOME_GRID[orientation].cols, resize,
    }
  }
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    if (!current || current.unit <= 0 || disabled) return
    const x = Math.round((event.clientX - current.x) / current.unit)
    const y = Math.round((event.clientY - current.y) / current.unit)
    updateItem(current.resize ? { ...current.item, w: current.item.w + x, h: current.item.h + y }
      : { ...current.item, x: current.item.x + x, y: current.item.y + y })
  }
  const keyboard = (event: KeyboardEvent<HTMLButtonElement>, item: HomeItem, resize: boolean) => {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (!delta || disabled) return
    event.preventDefault()
    updateItem(resize ? { ...item, w: item.w + delta[0], h: item.h + delta[1] }
      : { ...item, x: item.x + delta[0], y: item.y + delta[1] })
  }
  const run = async (action: () => Promise<void>) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    callbacks.current.onBusyChange?.(true)
    setError('')
    try { await action() } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('No se pudo completar la operación.', 'Could not complete the operation.'))
    } finally {
      busyRef.current = false
      setBusy(false)
      callbacks.current.onBusyChange?.(false)
    }
  }
  const downloadSnapshot = () => void run(async () => {
    setDownloading(true)
    const preview = previewRef.current
    try {
      const stage = preview?.querySelector<HTMLElement>('[data-home-stage]')
      if (!stage) throw new Error(t('El lienzo no está disponible.', 'The canvas is not available.'))
      const { toBlob } = await import('html-to-image')
      const { cols, rows } = HOME_GRID[orientation]
      preview?.classList.add('home-canvas-snapshot')
      const blob = await toBlob(stage, {
        width: cols * HOME_UNIT, height: rows * HOME_UNIT, pixelRatio: 1,
        style: { transform: 'none' },
        // Reload in CORS mode without modifying S3's signed query parameters.
        fetchRequestInit: { mode: 'cors', credentials: 'omit', cache: 'reload' },
        includeQueryParams: true,
        onImageErrorHandler: () => {
          throw new Error(t(
            'No se pudo incorporar una imagen al PNG. Comprueba la conexión y recarga el lienzo para renovar sus enlaces.',
            'Could not embed an image in the PNG. Check your connection and reload the canvas to renew its links.',
          ))
        },
        filter: node => !(node instanceof Element && node.matches('.home-item-select, .home-item-resize, .home-canvas-empty, .home-default-background__scene, .home-demo-scene, .home-demo-result')),
      })
      if (!blob) throw new Error(t('No se pudo generar la imagen.', 'Could not generate the image.'))
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `home-${gameId.replace(/[^a-zA-Z0-9_-]/g, '_')}-${orientation}.png`
      document.body.appendChild(link)
      try { link.click() } finally {
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch (reason) {
      throw new Error(`${t('No se pudo descargar el snapshot del lienzo.', 'Could not download the canvas snapshot.')} ${reason instanceof Error ? reason.message : ''}`)
    } finally {
      preview?.classList.remove('home-canvas-snapshot')
      setDownloading(false)
    }
  })
  const background = composition?.background
  const backgroundUrl = uploadedMedia.find(item => item.key === background?.key)?.url
    ?? (background?.key === confirmed?.homeCanvas[orientation].background?.key ? confirmed?.homeBackgroundUrls[orientation] : null)
  const reloadCanvas = () => { setConfirmReload(false); setNotice(''); setReload(value => value + 1) }
  return <section className="flex h-full min-h-0 w-full min-w-0 flex-col gap-2" aria-label={t('Editor del Home', 'Home editor')}>
    <div className="grid min-h-0 min-w-0 flex-1 auto-rows-max gap-3 overflow-y-auto lg:auto-rows-fr lg:grid-cols-[11rem_minmax(0,1fr)_16rem] lg:overflow-hidden">
      <aside aria-label={t('Componentes del lienzo', 'Canvas components')} className="configuration-panel lg:overflow-y-auto">
        <button type="button" disabled={busy} aria-label={t('Cambiar orientación del lienzo', 'Toggle canvas orientation')}
          className="mb-4 min-h-11 w-full rounded-xl border border-current/20 bg-surface px-3 py-2 text-sm font-medium"
          onClick={() => { drag.current = null; setViewport({ zoom: 1, x: 0, y: 0 }); setOrientation(orientation === 'landscape' ? 'portrait' : 'landscape'); setSelectedId(null); setNotice('') }}>
          {orientation === 'landscape' ? t('Horizontal', 'Landscape') : t('Vertical', 'Portrait')}
        </button>
        <h3 className="mb-2 font-semibold">{t('Componentes', 'Components')}</h3>
        {composition &&
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-1">
            {HOME_ITEM_TYPES.filter(type => (type !== 'ranking' || definition?.showRanking)
              && (type !== 'raffle' || confirmed?.showRaffleOnHome !== false)).map(type => <button
              key={type} type="button" disabled={disabled || composition.items.length >= 40 || (type !== 'text' && composition.items.some(item => item.type === type))}
              aria-label={t(`Añadir ${labels[type]}`, `Add ${labels[type]}`)}
              className="flex min-h-11 items-center gap-2 rounded-xl bg-surface px-2 py-2 text-left text-sm hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-40"
              onClick={() => add(type)}>
              <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d={iconPaths.add} />
              </svg>
              <span>{labels[type]}</span>
            </button>)}
          </div>
        }
      </aside>
      {draft && composition && <div className="configuration-panel flex min-h-0 flex-col">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-textSub">
          <span>{t('Lienzo', 'Canvas')}</span>
          <span>{orientation === 'landscape' ? t('Horizontal', 'Landscape') : t('Vertical', 'Portrait')}</span>
          <button type="button" className="underline" onClick={() => setViewport({ zoom: 1, x: 0, y: 0 })}>
            {t('Ajustar lienzo', 'Fit canvas')} ({Math.round(viewport.zoom * 100)}%)
          </button>
        </div>
        <div ref={viewportRef} className="relative mx-auto min-h-[240px] min-w-0 w-full flex-1 overflow-hidden rounded-lg border border-current/20 shadow-lg lg:min-h-0"
          style={{ touchAction: 'none' }}
          onPointerDown={event => {
            if (event.button !== 0 || viewport.zoom <= 1 || !(event.target instanceof Element) || event.target.closest('[data-home-item]')) return
            pan.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, initialX: viewport.x, initialY: viewport.y }
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={event => {
            const current = pan.current
            if (!current || current.pointerId !== event.pointerId) return
            const element = event.currentTarget
            setViewport(value => ({ ...value, ...boundPanRef.current(element, value.zoom,
              current.initialX + event.clientX - current.x, current.initialY + event.clientY - current.y) }))
          }}
          onPointerUp={() => { pan.current = null }}
          onPointerCancel={() => { pan.current = null }}
          onClick={event => {
            if (!disabled && event.target instanceof Element && !event.target.closest('[data-home-item]')) setSelectedId(null)
          }}>
          <div ref={previewRef} className="h-full" style={homePreviewTheme(definition, appearance)}>
            <HomeCanvas composition={composition} orientation={orientation} gameId={gameId} gameName={gameName} gameType={confirmed?.gameType}
              demoActive={actionsActive} homeDemo={{ ...confirmed?.homeDemo, ...visualDraft, settings: stageSettings ?? confirmed?.homeDemo?.settings,
                gameStyle: gameStyle ?? confirmed?.homeDemo?.gameStyle, prizeCatalog, prizeNotification, clientLogoUrl: logoSrc }}
              logoSrc={logoSrc || definition?.assets?.logo} backgroundUrl={backgroundUrl}
              defaultBackgroundUrl={definition?.assets?.backgroundImage} preview fit viewportTransform={viewport} {...samples}
              overlay={item => <>
                <button type="button" disabled={disabled} className="home-item-select" aria-pressed={item.id === selectedId}
                  aria-label={`${t('Mover', 'Move')} ${labels[item.type]}`} onClick={() => setSelectedId(item.id)}
                  onPointerDown={event => start(event, item, false)} onPointerMove={move}
                  onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
                  onKeyDown={event => keyboard(event, item, false)} />
                {item.id === selectedId && <button type="button" disabled={disabled} className="home-item-resize"
                  aria-label={`${t('Redimensionar', 'Resize')} ${labels[item.type]}`}
                  onPointerDown={event => start(event, item, true)} onPointerMove={move}
                  onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
                  onKeyDown={event => keyboard(event, item, true)}>↘</button>}
              </>} />
          </div>
        </div>
      </div>}
    {draft && composition && <div className="configuration-panel flex min-h-0 flex-col gap-3 lg:overflow-y-auto">
      <fieldset disabled={disabled} className="flex min-w-0 flex-col items-start gap-2" role="region" aria-label={t('Editar selección', 'Edit selection')}>
        <h3 className="font-semibold">{selected ? labels[selected.type] : t('Fondo del lienzo', 'Canvas background')}</h3>
        <fieldset className="flex w-full min-w-0 flex-col gap-2 border-t border-current/15 pt-2">
        <legend className="text-sm font-semibold">{t('Fondo', 'Background')}</legend>
        {!selected && <fieldset disabled={!advanced} className="w-72 max-w-full"
          title={advanced ? t('Imagen ≤ 5 MB · MP4/WebM ≤ 100 MB (bucle con sonido).', 'Image ≤ 5 MB · MP4/WebM ≤ 100 MB (looped with sound).')
            : t('Imagen / vídeo de fondo disponible en el plan Event.', 'Background image / video available on the Event plan.')}>
          <legend className="sr-only">{t('Imagen / vídeo de fondo', 'Background image / video')}</legend>
          <div className="flex items-center gap-2">
            <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-current/20 px-3 text-xs hover:bg-primary/10 focus-within:outline focus-within:outline-2 focus-within:outline-primary [&:has(input:disabled)]:cursor-not-allowed [&:has(input:disabled)]:opacity-50">
              <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d={iconPaths.upload} />
              </svg>
              {background ? t('Cambiar imagen o vídeo', 'Change image or video') : t('Subir imagen o vídeo', 'Upload image or video')}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,video/mp4,video/webm"
                aria-label={t('Subir imagen o vídeo', 'Upload image or video')} className="sr-only"
                onChange={event => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (file) void run(async () => {
                    const item = await uploadHomeBackground(file)
                    const result = await fetchUserMedia()
                    const uploaded = result['home-background']?.items.find(entry => entry.key === item.key)
                    if (!uploaded?.url) throw new Error(t('No se pudo obtener la imagen o vídeo subido. Vuelve a intentarlo.', 'Could not retrieve the uploaded image or video. Please try again.'))
                    setUploadedMedia(current => [...current.filter(entry => entry.key !== uploaded.key), uploaded])
                    change({ background: { key: item.key, type: file.type.startsWith('video/') ? 'video' : 'image' } })
                  })
                }} />
            </label>
            {background && <IconButton icon="delete" label={t('Quitar imagen o vídeo de fondo', 'Remove background image or video')}
              onClick={() => change({ background: null })} />}
          </div>
        </fieldset>}
        {!selected && <StyleControls value={composition} inherited={inheritedStyle} onChange={change} advanced={advanced} canvas backgroundOnly onInvalid={setNotice} />}
        {selected && <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs">{t('Fondo', 'Background')}
            <select aria-label={t('Fondo del componente', 'Component background')} className="rounded border border-current/20 bg-transparent p-1"
              value={selected.backgroundColor === undefined ? 'default' : selected.backgroundColor === 'transparent' ? 'transparent' : 'color'}
              onChange={event => {
                if (event.target.value === 'default') {
                  const next = { ...selected }
                  delete next.backgroundColor
                  updateItem(next)
                } else updateItem({ ...selected, backgroundColor: event.target.value === 'transparent' ? 'transparent' : '#152F3A' })
              }}>
              <option value="default">{t('Predeterminado', 'Default')}</option>
              <option value="transparent">{t('Transparente', 'Transparent')}</option>
              <option value="color">{t('Color', 'Color')}</option>
            </select>
          </label>
          {selected.backgroundColor !== undefined && selected.backgroundColor !== 'transparent' && <input
            type="color" aria-label={t('Color de fondo del componente', 'Component background color')} className="h-8 w-9 cursor-pointer" value={selected.backgroundColor}
              onChange={event => updateItem({ ...selected, backgroundColor: event.target.value })} />}
        </div>}
        </fieldset>
        {selected?.type === 'demo' && <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={selected.showPhoneFrame !== false}
            onChange={event => updateItem({ ...selected, showPhoneFrame: event.target.checked })} />
          {t('Marco de teléfono', 'Phone frame')}
        </label>}
        <fieldset className="flex w-full min-w-0 flex-col gap-2 border-t border-current/15 pt-2">
        <legend className="text-sm font-semibold">{t('Fuente', 'Font')}</legend>
        {selected?.type === 'text' && <>
          <label className="flex items-center gap-2 text-xs">{t('Texto', 'Text')}
            <textarea maxLength={1000} rows={1} value={homeText(selected, t)}
              className="w-48 max-w-full resize-y rounded border border-current/20 bg-transparent p-1 text-sm" onChange={event => updateItem({ ...selected, text: event.target.value })} /></label>
          <label className="flex items-center gap-2 text-xs">{t('Alineación', 'Alignment')}
            <select value={selected.align ?? 'center'} className="rounded border border-current/20 bg-transparent p-1"
              onChange={event => updateItem({ ...selected, align: event.target.value as HomeItem['align'] })}>
              <option value="left">{t('Izquierda', 'Left')}</option><option value="center">{t('Centro', 'Center')}</option><option value="right">{t('Derecha', 'Right')}</option>
            </select></label>
        </>}
        {!selected ? <StyleControls key={`${orientation}-canvas`} value={composition} inherited={inheritedStyle} onChange={change} advanced={advanced} canvas onInvalid={setNotice} />
          : selected.type !== 'qr' && <StyleControls key={`${orientation}-${selected.id}`} value={selected}
          inherited={{ color: composition.color ?? inheritedStyle.color, accentColor: composition.accentColor ?? inheritedStyle.accentColor,
            fontSize: composition.fontSize ?? 48, bold: composition.bold }} onChange={updateItem} advanced={advanced} onInvalid={setNotice} />}
        {selected?.type === 'qr' && <p className="text-xs" title={t('El propio código QR conserva su contraste para poder escanearlo.', 'The QR code itself retains its contrast so it remains scannable.')}>
          {t('El QR conserva su contraste.', 'The QR keeps its contrast.')}</p>}
        </fieldset>
        {selected && <IconButton icon="delete" className="ml-auto" label={t('Eliminar componente', 'Remove component')}
          onClick={() => { change({ items: composition.items.filter(item => item.id !== selected.id) }); setSelectedId(null) }} />}
      </fieldset>
        <IconButton icon="download" className="!h-11 !w-11"
          label={downloading ? t('Descargando snapshot…', 'Downloading snapshot…') : t('Descargar snapshot del lienzo', 'Download canvas snapshot')}
          disabled={busy || !draft} onClick={downloadSnapshot} />
    </div>}
    </div>
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {error && <p role="alert" className="text-sm">{error}</p>}
      <div className="flex items-center justify-end gap-2">
        <ConfigurationActions visible={actionsActive}>
        {dirty && <span role="status" className="text-xs text-textSub">{t('Sin guardar', 'Unsaved')}</span>}
        <IconButton icon="reload" className="!h-11 !w-11" label={t('Recargar lienzo', 'Reload canvas')} disabled={busy}
          onClick={() => dirty ? setConfirmReload(true) : reloadCanvas()} />
        <SaveButton iconOnly disabled={disabled || !dirty}
          onClick={() => {
            if (!draft || !confirmed) return
            void run(async () => {
              try {
                const result = await saveHomeCanvas(gameId, draft, confirmed.homeRevision)
                setConfirmed(result)
                setDraft(result.homeCanvas)
                setNotice(t('Lienzo guardado y confirmado.', 'Canvas saved and confirmed.'))
                onSaved?.()
                window.dispatchEvent(new CustomEvent('home-canvas-updated', { detail: { gameId } }))
              } catch (reason) {
                setUncertain(true)
                throw new Error(`${t('No se confirmó el guardado. Recarga antes de reintentar.', 'Saving was not confirmed. Reload before retrying.')} ${reason instanceof Error ? reason.message : ''}`)
              }
            })
          }}>{t('Guardar lienzo', 'Save canvas')}</SaveButton>
        </ConfigurationActions>
      </div>
    {confirmReload && <div role="alertdialog" aria-label={t('Descartar cambios del lienzo', 'Discard canvas changes')} className="space-y-2 border rounded p-3">
      <p>{t('Recargar descartará los cambios del lienzo.', 'Reloading will discard canvas changes.')}</p>
      <button type="button" className="mr-4 underline" onClick={reloadCanvas}>{t('Recargar y descartar', 'Reload and discard')}</button>
      <button type="button" className="underline" onClick={() => setConfirmReload(false)}>{t('Seguir editando', 'Keep editing')}</button>
    </div>}
  </section>
}

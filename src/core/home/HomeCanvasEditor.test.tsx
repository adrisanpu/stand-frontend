import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getHomeCanvas, saveHomeCanvas, type HomeCanvasResponse } from '../../api/homeCanvas'
import HomeCanvasEditor from './HomeCanvasEditor'
import { toBlob } from 'html-to-image'
import { fetchUserMedia, uploadHomeBackground } from '../../api/userMedia'

vi.mock('../../api/homeCanvas', () => ({ getHomeCanvas: vi.fn(), saveHomeCanvas: vi.fn() }))
vi.mock('../../api/userMedia', () => ({ fetchUserMedia: vi.fn(), uploadHomeBackground: vi.fn() }))
vi.mock('html-to-image', () => ({ toBlob: vi.fn() }))
vi.mock('./HomeDefaultBackground', () => ({
  default: ({ gameType }: { gameType: string }) => <div data-testid="default-background" data-game={gameType}>
    <img alt="" src="/static.png" /><div className="home-default-background__scene" />
  </div>,
}))
let saved: HomeCanvasResponse
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(fetchUserMedia).mockResolvedValue({ ok: true, logo: { items: [], selectedId: null, selected: null }, 'home-background': { items: [] } })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  saved = {
    ok: true, gameId: 'EVENT', gameType: 'T1MER', readOnly: false, homeRevision: 'one',
    homeBackgroundUrls: { landscape: null, portrait: null },
    homeCanvas: { version: 1, landscape: { background: null, items: [] }, portrait: { background: null, items: [] } },
  }
  vi.mocked(getHomeCanvas).mockImplementation(async () => structuredClone(saved))
  vi.mocked(saveHomeCanvas).mockImplementation(async (_id, homeCanvas) => ({ ...saved, homeRevision: 'two', homeCanvas }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
async function mount(advanced = true) {
  const dirty = vi.fn()
  render(<HomeCanvasEditor gameId="EVENT" gameName="Event" appearance={null} advanced={advanced} onDirtyChange={dirty} />)
  await screen.findByRole('button', { name: 'Añadir Texto' })
  return dirty
}

it('edits the translated prompt and adds, moves and removes a single demo on the current canvas', async () => {
  saved.gameType = 'LETRAS'
  saved.homeCanvas.landscape.items = [{ id: 'home-text', type: 'text', x: 0, y: 0, w: 14, h: 3 }]
  await mount(false)
  fireEvent.click(screen.getByRole('button', { name: 'Mover Texto' }))
  fireEvent.change(screen.getByDisplayValue('Escanea para jugar'), { target: { value: '¡Participa!' } })
  const add = screen.getByRole('button', { name: 'Añadir Demostración' })
  fireEvent.click(add)
  expect(add).toBeDisabled()
  expect(screen.queryByTestId('default-background')).toBeNull()
  const move = screen.getByRole('button', { name: 'Mover Demostración' })
  const item = move.closest<HTMLElement>('[data-home-item]')!
  const left = parseFloat(item.style.left)
  fireEvent.keyDown(move, { key: 'ArrowRight' })
  expect(parseFloat(item.style.left)).toBe(left + 60)
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar componente' }))
  expect(add).toBeEnabled()
  expect(screen.getByText('¡Participa!')).toBeInTheDocument()
})

it('toggles and saves the demo phone frame independently for each orientation', async () => {
  saved.gameType = 'LETRAS'
  const demo = { id: 'demo', type: 'demo' as const, x: 0, y: 0, w: 6, h: 6 }
  saved.homeCanvas.landscape.items = [demo]
  saved.homeCanvas.portrait.items = [{ ...demo }]
  await mount(false)
  fireEvent.click(screen.getByRole('button', { name: 'Mover Demostración' }))
  const frame = screen.getByRole('checkbox', { name: 'Marco de teléfono' })
  expect(frame).toBeChecked()
  expect(document.querySelector('.home-demo-phone')).toBeInTheDocument()
  fireEvent.click(frame)
  expect(document.querySelector('.home-demo-phone')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar orientación del lienzo' }))
  fireEvent.click(screen.getByRole('button', { name: 'Mover Demostración' }))
  expect(screen.getByRole('checkbox', { name: 'Marco de teléfono' })).toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar lienzo' }))
  await screen.findByText('Lienzo guardado y confirmado.')
  expect(vi.mocked(saveHomeCanvas).mock.calls[0][1].landscape.items[0].showPhoneFrame).toBe(false)
  expect(vi.mocked(saveHomeCanvas).mock.calls[0][1].portrait.items[0].showPhoneFrame).toBeUndefined()
})

it('groups background and font settings without showing or loading a background library', async () => {
  await mount()
  expect(screen.getByTestId('default-background')).toHaveAttribute('data-game', 'T1MER')
  expect(fetchUserMedia).not.toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: 'Abrir biblioteca de fondos' })).not.toBeInTheDocument()
  expect(screen.queryByRole('combobox', { name: 'Fondo guardado' })).not.toBeInTheDocument()
  expect(screen.queryByText('Lienzo del Home')).not.toBeInTheDocument()
  const sidebar = screen.getByRole('region', { name: 'Editar selección' })
  expect(screen.getByRole('group', { name: 'Fondo' })).toContainElement(screen.getByLabelText('Color de fondo del lienzo'))
  expect(screen.getByRole('group', { name: 'Fuente' })).toContainElement(screen.getByLabelText('Tamaño general del texto'))
  expect(sidebar.closest('section')).toContainElement(screen.getByRole('complementary', { name: 'Componentes del lienzo' }))
  const orientation = screen.getByRole('button', { name: 'Cambiar orientación del lienzo' })
  expect(orientation).toHaveTextContent('Horizontal')
  fireEvent.click(orientation)
  expect(orientation).toHaveTextContent('Vertical')
})

it('zooms towards the pointer and resets on fit or orientation change', async () => {
  await mount()
  const stage = document.querySelector<HTMLElement>('[data-home-stage]')!
  const viewport = stage.parentElement!.parentElement!.parentElement!.parentElement!
  const rect = { x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 200, width: 200, height: 200, toJSON: () => ({}) }
  vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(rect)
  vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue(rect)
  fireEvent.wheel(viewport, { clientX: 150, clientY: 100, deltaY: -100 })
  expect(screen.getByRole('button', { name: /Ajustar lienzo \(116%\)/ })).toBeInTheDocument()
  expect(stage.style.transform).toMatch(/translate\(-/)
  fireEvent.click(screen.getByRole('button', { name: /Ajustar lienzo/ }))
  expect(screen.getByRole('button', { name: /Ajustar lienzo \(100%\)/ })).toBeInTheDocument()
  fireEvent.wheel(viewport, { clientX: 100, clientY: 100, deltaY: -100 })
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar orientación del lienzo' }))
  expect(screen.getByRole('button', { name: /Ajustar lienzo \(100%\)/ })).toBeInTheDocument()
  const browserZoom = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -100, ctrlKey: true })
  viewport.dispatchEvent(browserZoom)
  expect(browserZoom.defaultPrevented).toBe(false)
})

it('uploads, previews, saves and removes a background without exposing the library', async () => {
  const item = {
    id: 'image', kind: 'home-background' as const, name: 'Image', fileName: 'image.png',
    contentType: 'image/png', sizeBytes: 100, key: 'background/image.png', url: 'https://example.com/image.png',
  }
  vi.mocked(uploadHomeBackground).mockResolvedValue(item)
  vi.mocked(fetchUserMedia).mockResolvedValue({
    ok: true, logo: { items: [], selectedId: null, selected: null }, 'home-background': { items: [item] },
  })
  await mount()
  const file = new File(['image'], 'image.png', { type: 'image/png' })
  fireEvent.change(screen.getByLabelText('Subir imagen o vídeo'), { target: { files: [file] } })
  await waitFor(() => expect(screen.getByRole('button', { name: 'Quitar imagen o vídeo de fondo' })).toBeEnabled())
  expect(uploadHomeBackground).toHaveBeenCalledWith(file)
  expect(document.querySelector('[data-home-stage] img[src="https://example.com/image.png"]')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar lienzo' }))
  await screen.findByText('Lienzo guardado y confirmado.')
  expect(vi.mocked(saveHomeCanvas).mock.calls[0][1].landscape.background).toEqual({ key: item.key, type: 'image' })
  fireEvent.click(screen.getByRole('button', { name: 'Quitar imagen o vídeo de fondo' }))
  expect(document.querySelector('[data-home-stage] img[src="https://example.com/image.png"]')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Guardar lienzo' })).toBeEnabled()
})

it('preserves existing backgrounds without loading the library and reports upload lookup failures', async () => {
  saved.homeCanvas.landscape.background = { key: 'existing', type: 'image' }
  saved.homeBackgroundUrls.landscape = 'https://example.com/existing.png'
  vi.mocked(uploadHomeBackground).mockResolvedValue({
    id: 'new', kind: 'home-background', name: 'New', fileName: 'new.png',
    contentType: 'image/png', sizeBytes: 3, key: 'new',
  })
  await mount()
  expect(document.querySelector('[data-home-stage] img[src="https://example.com/existing.png"]')).toBeInTheDocument()
  expect(fetchUserMedia).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Subir imagen o vídeo'), {
    target: { files: [new File(['new'], 'new.png', { type: 'image/png' })] },
  })
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo obtener la imagen o vídeo subido')
  expect(document.querySelector('[data-home-stage] img[src="https://example.com/existing.png"]')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Guardar lienzo' })).toBeDisabled()
})

it('reuploads a selected video and keeps uploaded backgrounds independent across orientations', async () => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  const image = {
    id: 'image', kind: 'home-background' as const, name: 'Image', fileName: 'image.png',
    contentType: 'image/png', sizeBytes: 3, key: 'image', url: 'https://example.com/image.png',
  }
  const video = {
    id: 'video', kind: 'home-background' as const, name: 'Video', fileName: 'video.mp4',
    contentType: 'video/mp4', sizeBytes: 3, key: 'video', url: 'https://example.com/video.mp4',
  }
  vi.mocked(uploadHomeBackground).mockResolvedValueOnce(image).mockResolvedValue(video)
  vi.mocked(fetchUserMedia).mockResolvedValue({
    ok: true, logo: { items: [], selectedId: null, selected: null }, 'home-background': { items: [image, video] },
  })
  await mount()
  fireEvent.change(screen.getByLabelText('Subir imagen o vídeo'), {
    target: { files: [new File(['img'], 'image.png', { type: 'image/png' })] },
  })
  await waitFor(() => expect(document.querySelector('[data-home-stage] img[src="https://example.com/image.png"]')).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar orientación del lienzo' }))
  const file = new File(['vid'], 'video.mp4', { type: 'video/mp4' })
  fireEvent.change(screen.getByLabelText('Subir imagen o vídeo'), { target: { files: [file] } })
  await waitFor(() => expect(document.querySelector('[data-home-stage] video[src="https://example.com/video.mp4"]')).toBeInTheDocument())
  fireEvent.change(screen.getByLabelText('Subir imagen o vídeo'), { target: { files: [file] } })
  await waitFor(() => expect(uploadHomeBackground).toHaveBeenCalledTimes(3))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar lienzo' })).toBeEnabled())
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar orientación del lienzo' }))
  expect(document.querySelector('[data-home-stage] img[src="https://example.com/image.png"]')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar lienzo' }))
  await screen.findByText('Lienzo guardado y confirmado.')
  expect(vi.mocked(saveHomeCanvas).mock.calls[0][1].portrait.background).toEqual({ key: 'video', type: 'video' })
})

it.each([
  ['Horizontal', 'landscape', 1920, 1080],
  ['Vertical', 'portrait', 1080, 1920],
] as const)('downloads the current %s draft as a full-size PNG without editing controls', async (_label, orientation, width, height) => {
  const blob = new Blob(['snapshot'], { type: 'image/png' })
  const createObjectURL = vi.fn(() => 'blob:snapshot')
  const revokeObjectURL = vi.fn()
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
  const downloads: HTMLAnchorElement[] = []
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this)
  })
  vi.mocked(toBlob).mockImplementation(async stage => {
    expect(stage.closest('.home-canvas-snapshot')).not.toBeNull()
    return blob
  })
  const dirty = await mount()
  if (orientation === 'portrait') fireEvent.click(screen.getByRole('button', { name: 'Cambiar orientación del lienzo' }))
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Texto' }))
  fireEvent.change(screen.getByLabelText('Texto', { selector: 'textarea' }), { target: { value: 'Draft snapshot' } })
  const download = screen.getByRole('button', { name: 'Descargar snapshot del lienzo' })
  expect(screen.getByRole('region', { name: 'Editar selección' }).parentElement).toContainElement(download)
  expect(download.querySelector('svg')).toBeInTheDocument()
  fireEvent.click(download)
  await waitFor(() => expect(click).toHaveBeenCalledOnce())
  const [stage, options] = vi.mocked(toBlob).mock.calls[0]
  expect(stage).toHaveTextContent('Draft snapshot')
  expect(options).toMatchObject({
    width, height, pixelRatio: 1, style: { transform: 'none' },
    fetchRequestInit: { mode: 'cors', credentials: 'omit', cache: 'reload' },
    includeQueryParams: true,
  })
  expect(options?.cacheBust).not.toBe(true)
  expect(options?.filter?.(screen.getByRole('button', { name: 'Mover Texto' }))).toBe(false)
  expect(options?.filter?.(screen.getByRole('button', { name: 'Redimensionar Texto' }))).toBe(false)
  expect(options?.filter?.(stage.querySelector('.home-canvas-text')!)).toBe(true)
  expect(options?.filter?.(stage.querySelector('.home-default-background__scene')!)).toBe(false)
  expect(options?.filter?.(stage.querySelector('img[src="/static.png"]')!)).toBe(true)
  expect(downloads[0].download).toBe(`home-EVENT-${orientation}.png`)
  expect(downloads[0].href).toBe('blob:snapshot')
  expect(createObjectURL).toHaveBeenCalledWith(blob)
  expect(stage.closest('.home-canvas-snapshot')).toBeNull()
  expect(document.querySelector('a[download]')).not.toBeInTheDocument()
  await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:snapshot'), { timeout: 2000 })
  expect(saveHomeCanvas).not.toHaveBeenCalled()
  expect(dirty).toHaveBeenLastCalledWith(true)
})

it.each([null, new Error('Image fetch failed')])('reports snapshot failures and restores editing without saving', async failure => {
  if (failure instanceof Error) vi.mocked(toBlob).mockRejectedValue(failure)
  else vi.mocked(toBlob).mockResolvedValue(failure)
  await mount()
  fireEvent.click(screen.getByRole('button', { name: 'Descargar snapshot del lienzo' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo descargar el snapshot del lienzo.')
  expect(screen.getByRole('button', { name: 'Descargar snapshot del lienzo' })).toBeEnabled()
  expect(document.querySelector('.home-canvas-snapshot')).not.toBeInTheDocument()
  expect(saveHomeCanvas).not.toHaveBeenCalled()
})

it('explains image embedding failures instead of hiding the image error event', async () => {
  vi.mocked(toBlob).mockImplementation(async (_stage, options) => {
    options?.onImageErrorHandler?.(new Event('error'))
    return null
  })
  await mount()
  fireEvent.click(screen.getByRole('button', { name: 'Descargar snapshot del lienzo' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo incorporar una imagen al PNG.')
  expect(screen.getByRole('button', { name: 'Descargar snapshot del lienzo' })).toBeEnabled()
  expect(document.querySelector('.home-canvas-snapshot')).not.toBeInTheDocument()
  expect(saveHomeCanvas).not.toHaveBeenCalled()
})

it('starts empty and keeps two independent drafts when changing orientation', async () => {
  const dirty = await mount()
  fireEvent.click(screen.getByRole('button', { name: 'Añadir QR' }))
  expect(screen.getByRole('button', { name: 'Mover QR' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Añadir QR' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar orientación del lienzo' }))
  expect(screen.queryByRole('button', { name: 'Mover QR' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Texto' }))
  fireEvent.change(screen.getByLabelText('Texto', { selector: 'textarea' }), { target: { value: 'Hola evento' } })
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar orientación del lienzo' }))
  expect(screen.getByRole('button', { name: 'Mover QR' })).toBeInTheDocument()
  expect(screen.queryByText('Hola evento')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar lienzo' }))
  await screen.findByText('Lienzo guardado y confirmado.')
  const [id, config, revision] = vi.mocked(saveHomeCanvas).mock.calls[0]
  expect(id).toBe('EVENT')
  expect(revision).toBe('one')
  expect(config.landscape.items.map(item => item.type)).toEqual(['qr'])
  expect(config.portrait.items[0].text).toBe('Hola evento')
  expect(dirty).toHaveBeenLastCalledWith(false)
})
it('provides a component sidebar, central canvas and contextual inspector', async () => {
  await mount()
  const toolbar = screen.getByRole('region', { name: 'Editar selección' })
  const sidebar = screen.getByRole('complementary', { name: 'Componentes del lienzo' })
  expect(screen.queryByRole('combobox', { name: 'Añadir componente' })).not.toBeInTheDocument()
  expect(sidebar).toContainElement(screen.getByRole('button', { name: 'Añadir Texto' }))
  const orientation = screen.getByRole('button', { name: 'Cambiar orientación del lienzo' })
  expect(sidebar).toContainElement(orientation)
  expect(orientation.compareDocumentPosition(screen.getByRole('heading', { name: 'Componentes' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(screen.queryByText('Diseño del Home')).not.toBeInTheDocument()
  expect(toolbar).toContainElement(screen.getByLabelText('Color de fondo del lienzo'))
  expect(toolbar).toContainElement(screen.getByLabelText('Tamaño general del texto'))
  expect(toolbar).toContainElement(screen.getByRole('button', { name: 'Negrita' }))
  expect(toolbar).toContainElement(screen.getByLabelText('Subir imagen o vídeo'))
  expect(sidebar.compareDocumentPosition(document.querySelector('[data-home-stage]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(toolbar.compareDocumentPosition(document.querySelector('[data-home-stage]')!) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
  expect(screen.queryByRole('button', { name: '+ Texto' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Añadir Ranking' })).toBeInTheDocument()
})

it('shows unsaved changes next to reload only while the canvas is dirty', async () => {
  await mount()
  const save = screen.getByRole('button', { name: 'Guardar lienzo' })
  expect(screen.queryByText('Sin guardar')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Texto' }))
  expect(screen.getByRole('button', { name: 'Recargar lienzo' }).previousElementSibling).toHaveTextContent('Sin guardar')
  fireEvent.click(save)
  await screen.findByText('Lienzo guardado y confirmado.')
  expect(screen.queryByText('Sin guardar')).not.toBeInTheDocument()
})

it('adds components from the sidebar and keeps singleton restrictions', async () => {
  await mount()
  fireEvent.click(screen.getByRole('button', { name: 'Añadir QR' }))
  expect(screen.getByRole('button', { name: 'Mover QR' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Añadir QR' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Texto' }))
  expect(screen.getByRole('button', { name: 'Mover Texto' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Añadir Texto' })).toBeEnabled()
  expect(screen.getByRole('region', { name: 'Editar selección' })).toHaveTextContent('Texto')
})

it('edits independent canvas styles, inherits them in new text and saves individual overrides', async () => {
  await mount()
  fireEvent.change(screen.getByLabelText('Color de fondo del lienzo'), { target: { value: '#123456' } })
  fireEvent.change(screen.getByLabelText('Color de acento del lienzo'), { target: { value: '#abcdef' } })
  fireEvent.change(screen.getByLabelText('Color de texto normal del lienzo'), { target: { value: '#ffffff' } })
  fireEvent.change(screen.getByLabelText('Tamaño general del texto'), { target: { value: '96' } })
  fireEvent.blur(screen.getByLabelText('Tamaño general del texto'))
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Texto' }))
  expect(screen.getByLabelText('Tamaño del texto')).toHaveValue(96)
  expect(screen.getByLabelText('Color')).toHaveValue('#ffffff')
  expect(screen.getByLabelText('Color de acento')).toHaveValue('#abcdef')
  expect(screen.getByLabelText('Alineación')).toHaveValue('center')
  fireEvent.change(screen.getByLabelText('Tamaño del texto'), { target: { value: '24' } })
  fireEvent.blur(screen.getByLabelText('Tamaño del texto'))
  fireEvent.click(screen.getByRole('button', { name: 'Restablecer Tamaño del texto' }))
  expect(screen.getByLabelText('Tamaño del texto')).toHaveValue(96)
  fireEvent.change(screen.getByLabelText('Color de acento'), { target: { value: '#ff0000' } })
  fireEvent.click(screen.getByRole('button', { name: 'Restablecer Color de acento' }))
  expect(screen.getByLabelText('Color de acento')).toHaveValue('#abcdef')
  fireEvent.change(screen.getByLabelText('Color'), { target: { value: '#fedcba' } })
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar orientación del lienzo' }))
  expect(screen.getByLabelText('Tamaño general del texto')).toHaveValue(48)
  fireEvent.change(screen.getByLabelText('Tamaño general del texto'), { target: { value: '32' } })
  fireEvent.blur(screen.getByLabelText('Tamaño general del texto'))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar lienzo' }))
  await screen.findByText('Lienzo guardado y confirmado.')
  const config = vi.mocked(saveHomeCanvas).mock.calls[0][1]
  expect(config.landscape).toMatchObject({ backgroundColor: '#123456', accentColor: '#abcdef', color: '#ffffff', fontSize: 96 })
  expect(config.landscape.items[0]).toMatchObject({ type: 'text', color: '#fedcba' })
  expect(config.landscape.items[0].fontSize).toBeUndefined()
  expect(config.landscape.items[0].accentColor).toBeUndefined()
  expect(config.portrait.fontSize).toBe(32)
  expect(config.portrait.color).toBeUndefined()
})
it('uses one selection panel, defaults to canvas and selects it again on empty-space clicks', async () => {
  const dirty = await mount()
  expect(screen.getAllByRole('region', { name: 'Editar selección' })).toHaveLength(1)
  expect(screen.getByRole('heading', { name: 'Fondo del lienzo' })).toBeInTheDocument()
  expect(screen.getByLabelText('Subir imagen o vídeo')).toBeInTheDocument()
  expect(dirty).toHaveBeenLastCalledWith(false)
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Texto' }))
  expect(screen.queryByLabelText('Subir imagen o vídeo')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Color de fondo del lienzo')).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Tamaño del texto'), { target: { value: '32' } })
  fireEvent.blur(screen.getByLabelText('Tamaño del texto'))
  fireEvent.click(document.querySelector('[data-home-stage]')!)
  expect(screen.getByRole('heading', { name: 'Fondo del lienzo' })).toBeInTheDocument()
  expect(screen.getByLabelText('Tamaño general del texto')).toHaveValue(48)
  expect(screen.queryByLabelText('Tamaño del texto')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Subir imagen o vídeo')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Color de fondo del lienzo'), { target: { value: '#123456' } })
  fireEvent.click(screen.getByRole('button', { name: 'Mover Texto' }))
  expect(screen.getByLabelText('Tamaño del texto')).toHaveValue(32)
  expect(screen.queryByLabelText('Subir imagen o vídeo')).not.toBeInTheDocument()
  fireEvent.click(document.querySelector('[data-home-stage]')!)
  expect(screen.getByLabelText('Color de fondo del lienzo')).toHaveValue('#123456')
  fireEvent.click(screen.getByRole('button', { name: 'Guardar lienzo' }))
  await screen.findByText('Lienzo guardado y confirmado.')
  expect(vi.mocked(saveHomeCanvas).mock.calls[0][1].landscape).toMatchObject({
    backgroundColor: '#123456', items: [{ type: 'text', fontSize: 32 }],
  })
})
it('toggles bold per selection, inherits canvas bold and resets individual overrides on Free', async () => {
    await mount(false)
    expect(screen.getByRole('button', { name: 'Negrita' })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Negrita' }))
    fireEvent.click(screen.getByRole('button', { name: 'Añadir Texto' }))
    expect(screen.getByRole('button', { name: 'Negrita' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Negrita' }))
    expect(screen.getByRole('button', { name: 'Negrita' })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lienzo' }))
    await screen.findByText('Lienzo guardado y confirmado.')
    expect(vi.mocked(saveHomeCanvas).mock.calls[0][1].landscape).toMatchObject({
      bold: true, items: [{ type: 'text', bold: false }],
    })
    fireEvent.click(screen.getByRole('button', { name: 'Restablecer negrita' }))
    expect(screen.getByRole('button', { name: 'Negrita' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar orientación del lienzo' }))
    expect(screen.getByRole('button', { name: 'Negrita' })).toHaveAttribute('aria-pressed', 'false')
})
it('gates canvas colors on Event but allows size changes and reports invalid sizes', async () => {
  await mount(false)
  for (const label of ['Color de fondo del lienzo (Event)', 'Color de acento del lienzo (Event)', 'Color de texto normal del lienzo (Event)']) {
    expect(screen.getByLabelText(label)).toBeDisabled()
  }
  expect(screen.getByLabelText('Tamaño general del texto')).toBeEnabled()
  fireEvent.change(screen.getByLabelText('Tamaño general del texto'), { target: { value: '161' } })
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  fireEvent.blur(screen.getByLabelText('Tamaño general del texto'))
  expect(screen.getByRole('status')).toHaveTextContent('entre 16 y 160')
  expect(screen.getByLabelText('Tamaño general del texto')).toHaveValue(48)
  fireEvent.change(screen.getByLabelText('Tamaño general del texto'), { target: { value: '64' } })
  fireEvent.blur(screen.getByLabelText('Tamaño general del texto'))
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Jugadores' }))
  expect(screen.getByLabelText('Tamaño del texto')).toHaveValue(64)
  expect(screen.getByLabelText('Color de acento (Event)')).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Tamaño del texto'), { target: { value: '32' } })
  fireEvent.blur(screen.getByLabelText('Tamaño del texto'))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar lienzo' }))
  await screen.findByText('Lienzo guardado y confirmado.')
  expect(vi.mocked(saveHomeCanvas).mock.calls[0][1].landscape.items[0].fontSize).toBe(32)
})
it('allows clearing and typing size digit by digit, commits on Enter or blur and saves the last focused value', async () => {
  const user = userEvent.setup()
  await mount()
  const size = screen.getByLabelText('Tamaño general del texto')
  await user.clear(size)
  expect(size).toHaveValue(null)
  await user.type(size, '3')
  expect(size).toHaveValue(3)
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  await user.type(size, '2{Enter}')
  expect(size).toHaveValue(32)
  await user.click(screen.getByRole('button', { name: 'Añadir Texto' }))
  const textSize = screen.getByLabelText('Tamaño del texto')
  expect(textSize).toHaveValue(32)
  await user.clear(textSize)
  await user.type(textSize, '160')
  await user.click(screen.getByRole('button', { name: 'Guardar lienzo' }))
  await screen.findByText('Lienzo guardado y confirmado.')
  expect(vi.mocked(saveHomeCanvas).mock.calls[0][1].landscape).toMatchObject({
    fontSize: 32, items: [{ fontSize: 160 }],
  })
})
it('rejects empty, fractional and out-of-range sizes only on blur and allows correcting them', async () => {
  await mount()
  const size = screen.getByLabelText('Tamaño general del texto')
  for (const input of ['', '3', '24.5', '161']) {
    fireEvent.change(size, { target: { value: input } })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    fireEvent.blur(size)
    expect(screen.getByRole('status')).toHaveTextContent('entre 16 y 160')
    expect(size).toHaveValue(48)
  }
  fireEvent.change(size, { target: { value: '16' } })
  fireEvent.blur(size)
  expect(screen.queryByText(/El tamaño del texto debe ser un entero/)).not.toBeInTheDocument()
  expect(size).toHaveValue(16)
  fireEvent.click(screen.getByRole('button', { name: 'Restablecer Tamaño general del texto' }))
  expect(size).toHaveValue(48)
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar orientación del lienzo' }))
  expect(screen.getByLabelText('Tamaño general del texto')).toHaveValue(48)
})
it('rejects overlaps and invalid sizes while allowing keyboard movement and removal', async () => {
  await mount()
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Texto' }))
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Jugadores' }))
  const panel = screen.getByRole('button', { name: 'Mover Jugadores' }).parentElement!
  expect(panel).toHaveStyle({ left: '360px' })
  expect(screen.queryByLabelText('Posición X')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Ancho')).not.toBeInTheDocument()
  fireEvent.keyDown(screen.getByRole('button', { name: 'Mover Jugadores' }), { key: 'ArrowLeft' })
  expect(panel).toHaveStyle({ left: '360px' })
  expect(screen.getByText(/No cabe/)).toBeInTheDocument()
  fireEvent.keyDown(screen.getByRole('button', { name: 'Mover Jugadores' }), { key: 'ArrowRight' })
  expect(panel).toHaveStyle({ left: '420px' })
  fireEvent.keyDown(screen.getByRole('button', { name: 'Redimensionar Jugadores' }), { key: 'ArrowRight' })
  expect(panel).toHaveStyle({ width: '420px' })
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar componente' }))
  expect(screen.queryByRole('button', { name: 'Mover Jugadores' })).not.toBeInTheDocument()
})
it('shows styles and resize controls only for the selected component', async () => {
  await mount()
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Texto' }))
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Jugadores' }))
  expect(screen.queryByRole('button', { name: 'Redimensionar Texto' })).not.toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Editar selección' })).toContainElement(
    screen.getByRole('heading', { name: 'Jugadores', level: 3 }),
  )
  expect(screen.getByLabelText('Fondo del componente')).toBeInTheDocument()
  expect(screen.queryByLabelText('Texto', { selector: 'textarea' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Mover Texto' }))
  expect(screen.getByRole('heading', { name: 'Texto' })).toBeInTheDocument()
  expect(screen.getByLabelText('Texto', { selector: 'textarea' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Redimensionar Texto' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Redimensionar Jugadores' })).not.toBeInTheDocument()
})
it('allows transparent and colored component backgrounds on Free and saves both orientations', async () => {
  await mount(false)
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Jugadores' }))
  expect(screen.getByLabelText('Fondo del componente')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Fondo del componente'), { target: { value: 'color' } })
  expect(screen.getByLabelText('Color de fondo del componente')).toBeEnabled()
  fireEvent.change(screen.getByLabelText('Color de fondo del componente'), { target: { value: '#123456' } })
  expect(document.querySelector('.home-widget-background')).toHaveStyle({ backgroundColor: '#123456' })
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar orientación del lienzo' }))
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Texto' }))
  fireEvent.change(screen.getByLabelText('Fondo del componente'), { target: { value: 'transparent' } })
  expect(document.querySelector<HTMLElement>('.home-widget-background')?.style.backgroundColor).toBe('transparent')
  fireEvent.click(screen.getByRole('button', { name: 'Guardar lienzo' }))
  await screen.findByText('Lienzo guardado y confirmado.')
  const config = vi.mocked(saveHomeCanvas).mock.calls[0][1]
  expect(config.landscape.items[0].backgroundColor).toBe('#123456')
  expect(config.portrait.items[0].backgroundColor).toBe('transparent')
  fireEvent.change(screen.getByLabelText('Fondo del componente'), { target: { value: 'default' } })
  expect(document.querySelector('.home-widget-background')).toBeNull()
})
it('snaps pointer movement to the grid and resizes from the corner handle', async () => {
  vi.stubGlobal('PointerEvent', MouseEvent)
  const capture = vi.fn()
  await mount()
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Texto' }))
  const stage = document.querySelector('[data-home-stage]')!
  vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({ width: 960 } as DOMRect)
  const move = screen.getByRole('button', { name: 'Mover Texto' })
  Object.defineProperty(move, 'setPointerCapture', { value: capture })
  fireEvent.pointerDown(move, { button: 0, clientX: 100, clientY: 100 })
  fireEvent.pointerMove(move, { clientX: 161, clientY: 131 })
  fireEvent.pointerUp(move)
  expect(capture).toHaveBeenCalledOnce()
  expect(move.parentElement).toHaveStyle({ left: '120px', top: '60px' })
  const resize = screen.getByRole('button', { name: 'Redimensionar Texto' })
  Object.defineProperty(resize, 'setPointerCapture', { value: capture })
  fireEvent.pointerDown(resize, { button: 0, clientX: 100, clientY: 100 })
  fireEvent.pointerMove(resize, { clientX: 130, clientY: 130 })
  fireEvent.pointerUp(resize)
  expect(move.parentElement).toHaveStyle({ width: '420px', height: '180px' })
})
it('preserves a failed save and requires explicit reload without silently discarding', async () => {
  await mount()
  vi.mocked(saveHomeCanvas).mockRejectedValue(new Error('HomeChanged'))
  fireEvent.click(screen.getByRole('button', { name: 'Añadir QR' }))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar lienzo' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('HomeChanged')
  expect(screen.getByRole('button', { name: 'Guardar lienzo' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Recargar lienzo' }))
  expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }))
  expect(screen.getByRole('button', { name: 'Mover QR' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Recargar lienzo' }))
  fireEvent.click(screen.getByRole('button', { name: 'Recargar y descartar' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Mover QR' })).not.toBeInTheDocument())
})
it('allows Free layout/text editing but gates backgrounds and custom text colors', async () => {
  await mount(false)
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Texto' }))
  expect(screen.getByLabelText('Texto', { selector: 'textarea' })).not.toBeDisabled()
  expect(screen.getByLabelText('Color (Event)')).toBeDisabled()
  expect(screen.queryByLabelText('Subir imagen o vídeo')).not.toBeInTheDocument()
  fireEvent.click(document.querySelector('[data-home-stage]')!)
  expect(screen.getByLabelText('Subir imagen o vídeo')).toBeDisabled()
})

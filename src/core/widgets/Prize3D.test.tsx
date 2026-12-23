import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  PRIZE_MODEL_IDS,
  PRIZE_MODELS,
  prizeModelGlbUrl,
  prizeModelLabel,
  prizeModelPreviewUrl,
  resolvePrizeModelId,
} from '../prizeModels'
import { ParticipantLanguageProvider } from '../participant/participantLanguage'
import { OperatorLanguageProvider } from '../shell/operatorLanguage'
import PrizeModelPicker from './PrizeModelPicker'
import PrizeModelViewer from './PrizeModelViewer'
import PrizeSpotlightCarousel from './PrizeSpotlightCarousel'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('prizeModels catalog', () => {
  it('exposes the 5 closed models with glb and preview URLs', () => {
    expect(PRIZE_MODEL_IDS).toEqual(['chupito', 'cubata', 'camiseta', 'vale_descuento', 'entrada'])
    expect(PRIZE_MODELS).toHaveLength(5)
    for (const id of PRIZE_MODEL_IDS) {
      expect(resolvePrizeModelId(id)).toBe(id)
      expect(prizeModelPreviewUrl(id)).toBe(`/prizes/previews/${id}.png`)
      expect(prizeModelGlbUrl(id)).toBe(`/prizes/models/${id}.glb`)
    }
    expect(resolvePrizeModelId('unknown')).toBeNull()
    expect(resolvePrizeModelId('')).toBeNull()
    expect(prizeModelPreviewUrl('unknown')).toBeNull()
    expect(prizeModelGlbUrl(null)).toBeNull()
    expect(prizeModelLabel('cubata', (es) => es)).toBe('Cubata')
    expect(prizeModelLabel('cubata', (_es, en) => en ?? '')).toBe('Mixed drink')
    expect(prizeModelLabel(null, (es) => es)).toBe('Sin modelo')
  })
})

describe('PrizeModelViewer', () => {
  it('renders static PNG preview immediately and stays static when animated=false or reduced-motion', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    render(<PrizeModelViewer modelId="chupito" alt="Chupito gratis" animated />)
    const viewer = screen.getByTestId('prize-model-viewer')
    expect(viewer).toHaveAttribute('data-model-id', 'chupito')
    expect(viewer).toHaveAttribute('data-mode', 'static')
    const img = screen.getByRole('img', { name: 'Chupito gratis' })
    expect(img).toHaveAttribute('src', '/prizes/previews/chupito.png')
    expect(viewer.querySelector('canvas')).not.toBeInTheDocument()
  })
})

describe('PrizeModelPicker', () => {
  it('shows only the chosen original model without selectors or import actions', () => {
    const onChange = vi.fn()
    render(
      <OperatorLanguageProvider>
        <PrizeModelPicker name="Entrada VIP" value={{ modelId: 'entrada' }} onChange={onChange} showPreview />
      </OperatorLanguageProvider>,
    )
    expect(screen.getByRole('group', { name: 'Estilo del premio' })).toHaveTextContent('Entrada')
    expect(screen.getByRole('img', { name: 'Entrada VIP' })).toHaveAttribute('src', '/prizes/previews/entrada.png')
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Importar/ })).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('PrizeSpotlightCarousel', () => {
  it('ignores stale private visuals and uses only the configured original model', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const image = { id: 'i', contentType: 'image/png' as const, url: 'https://media/photo.png' }
    const model = { id: 'm', contentType: 'model/gltf-binary' as const, url: 'https://media/model.glb' }
    render(<ParticipantLanguageProvider><PrizeSpotlightCarousel items={[
      { id: 'one', name: 'Trofeo', heading: '', limit: 2, modelId: 'chupito', visualAsset: model, previewAsset: image },
      { id: 'two', name: 'Medalla', heading: '', limit: 1, visualAsset: image, imageUrl: '/old.png' },
    ]} /></ParticipantLanguageProvider>)
    expect(screen.getByTestId('prize-model-viewer')).toHaveAttribute('data-model-id', 'chupito')
    expect(screen.getByRole('img', { name: 'Trofeo' })).toHaveAttribute('src', '/prizes/previews/chupito.png')
    expect(screen.queryByRole('img', { name: 'Medalla' })).not.toBeInTheDocument()
  })
  it('highlights one prize at a time, navigates between prizes, and renders legacy prizes name-only', () => {
    render(
      <ParticipantLanguageProvider>
        <PrizeSpotlightCarousel
          items={[
            { id: 'first', name: 'Chupito VIP', limit: null, modelId: 'chupito', heading: 'Premio Top 1' },
            { id: 'legacy', name: 'Premio antiguo', limit: null, imageUrl: '/legacy-photo.png', heading: 'Premio Top 2' },
          ]}
        />
      </ParticipantLanguageProvider>,
    )

    const cards = screen.getAllByTestId('prize-spotlight-card')
    expect(cards).toHaveLength(2)
    expect(cards[0]).toHaveAttribute('data-active', 'true')
    expect(cards[1]).toHaveAttribute('data-active', 'false')
    expect(screen.getByRole('img', { name: 'Chupito VIP' })).toHaveAttribute('src', '/prizes/previews/chupito.png')
    expect(screen.queryByRole('img', { name: 'Premio antiguo' })).not.toBeInTheDocument()
    expect(screen.getByText('Premio antiguo')).toBeInTheDocument()
    expect(screen.getByText('1/2')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente premio' }))
    expect(screen.getByText('2/2')).toBeInTheDocument()
    expect(screen.getAllByTestId('prize-spotlight-card')[1]).toHaveAttribute('data-active', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Premio anterior' }))
    expect(screen.getByText('1/2')).toBeInTheDocument()
  })
})

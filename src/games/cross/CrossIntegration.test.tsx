import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../api/api'
import { getGameModule } from '../../core/gameRuntime/registry'
import type { GameConfigSaveRegistration } from '../../core/types'
import type { GameStageProps } from '../../core/gameRuntime/contract'
import ParticipantPhonePreview from '../../core/participant/ParticipantPhonePreview'
import PlayableGamePreview from '../../core/admin/PlayableGamePreview'
import { CapsuleReveal, confirmedAwardIds } from './CrossPrizePanel'
import { CROSS_CHARACTERS, DEFAULT_CROSS_CONFIG, isCrossConfig, type CrossResult, type CrossStageConfig } from './crossTypes'
import CrossGameConfig from './GameConfig'
import { renderConfigThumbnails } from './configThumbnails'
import './module'

vi.mock('./CrossStage', () => ({
  default: ({ phase, config, onStart, onComplete }: GameStageProps<CrossStageConfig, CrossResult>) =>
    <div data-testid="cross-preview">{phase} {config.scenario} {config.character}
      {phase === 'ready' && <button onClick={onStart}>Start</button>}
      {phase === 'playing' && <button onClick={() => onComplete({ distance: 9, durationSeconds: 4, finishReason: 'lag' })}>Finish</button>}
    </div>,
}))
vi.mock('./configThumbnails', () => ({ renderConfigThumbnails: vi.fn(() => []) }))

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear() })

describe('CROSS configuration and preview', () => {
  it('accepts the 12 cosmetic combinations and saves just the selected IDs', async () => {
    const put = vi.spyOn(api, 'patch').mockResolvedValue({ ok: true, configRevision: 5 })
    const draft = vi.fn()
    const register = vi.fn<[GameConfigSaveRegistration | null], void>()
    render(<CrossGameConfig gameId="g" gameName="CROSS" settingsLoaded configRevision={4} settings={DEFAULT_CROSS_CONFIG}
      onChange={vi.fn()} onDraftChange={draft} registerSave={register} />)
    for (const character of Object.keys(CROSS_CHARACTERS)) {
      for (const scenario of ['barcelona', 'salamandra']) {
        expect(isCrossConfig({ configVersion: '1', character, scenario })).toBe(true)
      }
    }
    expect(isCrossConfig({ ...DEFAULT_CROSS_CONFIG, character: 'constructor' })).toBe(false)
    expect(isCrossConfig({ ...DEFAULT_CROSS_CONFIG, scenario: 'unknown' })).toBe(false)
    expect(screen.getAllByRole('radio')).toHaveLength(8)
    fireEvent.click(screen.getByRole('radio', { name: 'Cubo azul' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Salamandra · Noche navideña' }))
    expect(screen.getByRole('radio', { name: 'Cubo azul' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Salamandra · Noche navideña' })).toBeChecked()
    const cross = { ...DEFAULT_CROSS_CONFIG, character: 'blue-cube', scenario: 'salamandra' }
    expect(draft).toHaveBeenLastCalledWith(cross)
    expect(put).not.toHaveBeenCalled()
    await register.mock.calls[0][0]?.save()
    expect(put).toHaveBeenCalledWith('/v2/events/g/configuration', { gameId: 'g', settings: { cross } }, { 'If-Match': '4' })
  })

  it('renders a locked form and playable trial without transport, tokens or saved participation', () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const storage = vi.spyOn(Storage.prototype, 'setItem')
    const settings = { ...DEFAULT_CROSS_CONFIG, scenario: 'salamandra' }
    expect(getGameModule('CROSS')).toMatchObject({ usesOverlayShell: true, showRankingInOverlay: true })
    const { unmount } = render(<ParticipantPhonePreview screen="form" gameType="CROSS" stageSettings={settings}>Registro</ParticipantPhonePreview>)
    expect(screen.getByTestId('cross-preview')).toHaveTextContent('overlay_locked salamandra')
    unmount()
    render(<PlayableGamePreview gameType="CROSS" settings={settings} />)
    fireEvent.click(screen.getByText('Start'))
    fireEvent.click(screen.getByText('Finish'))
    fireEvent.click(screen.getByText('Nueva tanda'))
    fireEvent.click(screen.getByText('Ver premios'))
    expect(screen.getByText('Premio de prueba 1')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Jugar otra vez'))
    expect(screen.getByText('Start')).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
    expect(storage).not.toHaveBeenCalled()
  })

  it('shows preview failures with retry and keeps options disabled in read-only mode', async () => {
    vi.mocked(renderConfigThumbnails).mockReturnValueOnce(['barcelona'])
    render(<CrossGameConfig gameId="g" gameName="CROSS" settingsLoaded configRevision={4} settings={DEFAULT_CROSS_CONFIG}
      onChange={vi.fn()} readOnly />)
    expect(screen.getByRole('radio', { name: 'Sudorín' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Barcelona · Atardecer voxel' })).toBeDisabled()
    await waitFor(() => expect(screen.getByText('Vista previa no disponible')).toBeInTheDocument())
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron mostrar algunas vistas previas.')
  })

  it('retries failed thumbnails without changing the selection', async () => {
    vi.mocked(renderConfigThumbnails).mockReturnValueOnce(['barcelona'])
    render(<CrossGameConfig gameId="g" gameName="CROSS" settingsLoaded configRevision={4} settings={DEFAULT_CROSS_CONFIG}
      onChange={vi.fn()} />)
    await screen.findByText('Vista previa no disponible')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(screen.queryByText('Vista previa no disponible')).toBeNull())
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('radio', { name: 'Barcelona · Atardecer voxel' })).toBeChecked()
  })
})

describe('CROSS presentation', () => {
  it('does not mistake queued or failed club awards for confirmed prizes', () => {
    const base = { source: 'kivly' as const, condition: 'completed' as const, name: 'Premio' }
    expect(confirmedAwardIds({ rewardSummary: { walletUrl: null, state: 'open', finalPrizesPending: true, awards: [
      { ...base, id: '1', state: 'queued' }, { ...base, id: '2', state: 'confirmed' },
      { ...base, id: '3', state: 'reconciliation_required' }, { ...base, id: '4', state: 'sending' },
    ] } })).toEqual(['2'])
  })
  it('reveals each batch once across polling and reopening, without storing any redemption data', () => {
    const view = (ids: string[]) => <CapsuleReveal ids={ids} historyKey="test">Premios</CapsuleReveal>
    const first = render(view(['a', 'b']))
    fireEvent.click(screen.getByText('Ver premios'))
    first.rerender(view(['b', 'a']))
    expect(screen.getByText('Premios')).toBeInTheDocument()
    first.unmount()
    const second = render(view(['a', 'b']))
    expect(screen.queryByText('Ver premios')).toBeNull()
    second.rerender(view(['a', 'b', 'c']))
    act(() => { fireEvent.click(screen.getByText('Ver premios')) })
    expect(localStorage.getItem('test')).toBe('["a","b","c"]')
  })
  it('queues a second confirmation that arrives while the capsule is opening', () => {
    const { rerender } = render(<CapsuleReveal ids={['a']}>Premios</CapsuleReveal>)
    rerender(<CapsuleReveal ids={['a', 'b']}>Premios</CapsuleReveal>)
    fireEvent.click(screen.getByText('Ver premios'))
    expect(screen.queryByText('Premios')).toBeNull()
    fireEvent.click(screen.getByText('Ver premios'))
    expect(screen.getByText('Premios')).toBeInTheDocument()
  })
})

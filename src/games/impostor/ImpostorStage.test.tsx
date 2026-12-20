import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GAME_MODULE_CONTRACT_VERSION, type GameStageTheme } from '../../core/gameRuntime/contract'
import ImpostorStage from './ImpostorStage'
import type { ImpostorRoundView, ImpostorStageConfig } from './impostorTypes'

const sceneControl = vi.hoisted(() => ({
  fail: false,
  onToggle: null as null | (() => void),
  onStatus: null as null | ((status: 'ready' | 'lost' | 'unavailable', reason?: string) => void),
  updateState: vi.fn(),
  dispose: vi.fn(),
}))

vi.mock('./impostorScene', () => ({
  createImpostorScene: (options: {
    onFolderTap?: () => void
    onStatus?: (status: 'ready' | 'lost' | 'unavailable', reason?: string) => void
  }) => {
    sceneControl.onToggle = options.onFolderTap ?? null
    sceneControl.onStatus = options.onStatus ?? null
    if (sceneControl.fail) {
      options.onStatus?.('unavailable', 'WebGL unavailable')
      return null
    }
    options.onStatus?.('ready')
    return {
      updateState: sceneControl.updateState,
      dispose: sceneControl.dispose,
    }
  },
}))

const theme: GameStageTheme = {
  primary: '#E6DCCB',
  accent: '#C9A66B',
  background: '#12151A',
  surface: 'rgba(255,255,255,0.04)',
  textMain: '#F4EFE6',
  textSub: '#B7AEA0',
  mode: 'dark',
  gameName: 'IMPOSTOR',
}

function makeRound(overrides: Partial<ImpostorRoundView> = {}): ImpostorRoundView {
  return {
    validated: true,
    phase: 'word_round',
    round: 1,
    inRound: true,
    role: 'crew',
    word: 'Maletín',
    currentTurn: { isMine: true, name: 'Bea' },
    winner: null,
    won: null,
    ...overrides,
  }
}

function renderStage(configOverrides: Partial<ImpostorStageConfig> = {}, extraProps: Partial<React.ComponentProps<typeof ImpostorStage>> = {}) {
  const config: ImpostorStageConfig = {
    roundState: makeRound(),
    hostHandlesWebglBlocker: false,
    ...configOverrides,
  }
  return render(
    <ImpostorStage
      contractVersion={GAME_MODULE_CONTRACT_VERSION}
      phase="playing"
      paused={false}
      reducedMotion={false}
      theme={theme}
      player={{ displayName: 'Bea', validationCode: 2468 }}
      config={config}
      result={null}
      prizeOutcome="not_applicable"
      onComplete={() => {}}
      {...extraProps}
    />,
  )
}

describe('ImpostorStage', () => {
  beforeEach(() => {
    sceneControl.fail = false
    sceneControl.onToggle = null
    sceneControl.onStatus = null
    sceneControl.updateState.mockReset()
    sceneControl.dispose.mockReset()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('keeps the dossier closed by default, reveals word only when opened, and toggles via button and 3D tap', () => {
    const { unmount } = renderStage()
    expect(screen.queryByText('Maletín')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Abrir expediente' })).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(screen.getByRole('button', { name: 'Abrir expediente' }))
    expect(screen.getByText('Maletín')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar expediente' })).toHaveAttribute('aria-expanded', 'true')

    act(() => { sceneControl.onToggle?.() })
    expect(screen.queryByText('Maletín')).not.toBeInTheDocument()

    unmount()
    expect(sceneControl.dispose).toHaveBeenCalledTimes(1)
  })

  it('stays open on turn change within the same round, and auto-closes on round change or hidden tab', () => {
    const { rerender } = renderStage()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir expediente' }))
    expect(screen.getByText('Maletín')).toBeInTheDocument()

    // Same round, different turn -> stays open
    rerender(
      <ImpostorStage
        contractVersion={GAME_MODULE_CONTRACT_VERSION}
        phase="playing"
        paused={false}
        reducedMotion={false}
        theme={theme}
        player={{ displayName: 'Bea', validationCode: 2468 }}
        config={{ roundState: makeRound({ currentTurn: { isMine: false, name: 'Ana' } }), hostHandlesWebglBlocker: false }}
        result={null}
        prizeOutcome="not_applicable"
        onComplete={() => {}}
      />,
    )
    expect(screen.getByText('Maletín')).toBeInTheDocument()
    expect(screen.getByText('Turno de Ana')).toBeInTheDocument()

    // Round increments -> auto-closes
    rerender(
      <ImpostorStage
        contractVersion={GAME_MODULE_CONTRACT_VERSION}
        phase="playing"
        paused={false}
        reducedMotion={false}
        theme={theme}
        player={{ displayName: 'Bea', validationCode: 2468 }}
        config={{ roundState: makeRound({ round: 2, word: 'Reloj' }), hostHandlesWebglBlocker: false }}
        result={null}
        prizeOutcome="not_applicable"
        onComplete={() => {}}
      />,
    )
    expect(screen.queryByText('Reloj')).not.toBeInTheDocument()

    // Open again, then hide tab -> auto-closes
    fireEvent.click(screen.getByRole('button', { name: 'Abrir expediente' }))
    expect(screen.getByText('Reloj')).toBeInTheDocument()
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(screen.queryByText('Reloj')).not.toBeInTheDocument()
    Object.defineProperty(document, 'hidden', { value: false, configurable: true })
  })

  it('shows the impostor role confidentially when opened and never displays a word', () => {
    renderStage({ roundState: makeRound({ role: 'impostor', word: null }) })
    expect(screen.queryByText('Eres el impostor')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir expediente' }))
    expect(screen.getByText('Eres el impostor')).toBeInTheDocument()
  })

  it('enforces validation barrier and waiting-for-next-round state without exposing the dossier', () => {
    const { rerender } = renderStage({ roundState: makeRound({ validated: false, phase: 'lobby', inRound: false }) })
    expect(screen.getByText('2468')).toBeInTheDocument()
    expect(screen.getByText('Díselo al equipo del evento para entrar en la partida.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Abrir expediente' })).not.toBeInTheDocument()

    rerender(
      <ImpostorStage
        contractVersion={GAME_MODULE_CONTRACT_VERSION}
        phase="playing"
        paused={false}
        reducedMotion={false}
        theme={theme}
        player={{ displayName: 'Bea', validationCode: 2468 }}
        config={{ roundState: makeRound({ validated: true, phase: 'word_round', inRound: false, role: null, word: null }), hostHandlesWebglBlocker: false }}
        result={null}
        prizeOutcome="not_applicable"
        onComplete={() => {}}
      />,
    )
    expect(screen.getByText('La ronda ya ha empezado. Entrarás en la siguiente.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Abrir expediente' })).not.toBeInTheDocument()
  })

  it('reports WebGL failure and blocks with Retry 3D when host blocker is not active', () => {
    sceneControl.fail = true
    const onWebglStatusChange = vi.fn()
    renderStage({ onWebglStatusChange, hostHandlesWebglBlocker: false })
    expect(onWebglStatusChange).toHaveBeenCalledWith('unavailable', 'WebGL unavailable')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('WebGL 3D')
    expect(screen.getByRole('button', { name: 'Reintentar 3D' })).toBeInTheDocument()

    sceneControl.fail = false
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar 3D' }))
    expect(screen.queryByRole('button', { name: 'Reintentar 3D' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Abrir expediente' })).toBeInTheDocument()
  })
})

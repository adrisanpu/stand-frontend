import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GAME_MODULE_CONTRACT_VERSION, type GameStageProps } from '../../core/gameRuntime/contract'
import type { LetrasStageConfig, LetrasStageResult } from './letrasTypes'
import letrasStageSource from './LetrasStage.tsx?raw'

const sceneMocks = vi.hoisted(() => ({
  createLetrasScene: vi.fn(),
  updateState: vi.fn(),
  dispose: vi.fn(),
}))

vi.mock('./letrasScene', () => ({
  createLetrasScene: sceneMocks.createLetrasScene,
}))

import LetrasStage from './LetrasStage'

function makeProps(
  overrides: Partial<GameStageProps<LetrasStageConfig, LetrasStageResult>> = {},
  configOverrides: Partial<LetrasStageConfig> = {},
): GameStageProps<LetrasStageConfig, LetrasStageResult> {
  return {
    contractVersion: GAME_MODULE_CONTRACT_VERSION,
    phase: 'playing',
    paused: false,
    reducedMotion: false,
    theme: {
      primary: '#1B7F5C',
      accent: '#D4A037',
      background: '#1E140E',
      surface: 'rgba(28, 19, 13, 0.72)',
      textMain: '#FAF3E7',
      textSub: '#E6D6C2',
      mode: 'dark',
      gameName: 'LETRAS',
    },
    player: { displayName: 'Alex', validationCode: 1001 },
    config: {
      objectiveWord: 'STAND',
      stageColors: { primaryColor: '#1B7F5C', accentColor: '#D4A037' },
      ownLetter: 'S',
      play: {
        revision: 0,
        phase: 'idle',
        slots: [null, null, null, null, null],
      },
      showPlayDock: true,
      ...configOverrides,
    },
    result: null,
    prizeOutcome: 'pending',
    onComplete: vi.fn(),
    ...overrides,
  }
}

describe('LetrasStage', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('enforces StandaloneGameModule isolation (no publicApi, playerSession, JoinForm, or NativePrizeClaims imports)', () => {
    expect(letrasStageSource).not.toMatch(/from\s+['"][^'"]*publicApi['"]/)
    expect(letrasStageSource).not.toMatch(/from\s+['"][^'"]*playerSession['"]/)
    expect(letrasStageSource).not.toMatch(/from\s+['"][^'"]*JoinForm['"]/)
    expect(letrasStageSource).not.toMatch(/from\s+['"][^'"]*ParticipantQuiz['"]/)
    expect(letrasStageSource).not.toMatch(/from\s+['"][^'"]*NativePrizeClaims['"]/)
  })

  it('mounts 3D scene, submits 4-digit sticker codes, and disposes cleanly on unmount', () => {
    sceneMocks.createLetrasScene.mockImplementation((options: { onStatus?: (s: string) => void }) => {
      options.onStatus?.('ready')
      return { updateState: sceneMocks.updateState, dispose: sceneMocks.dispose }
    })

    const onSubmitCode = vi.fn()
    const onResetWord = vi.fn()
    const { unmount } = render(
      <LetrasStage
        {...makeProps(
          {},
          {
            play: {
              revision: 1,
              phase: 'collecting',
              slots: ['S', null, null, null, null],
            },
            onSubmitCode,
            onResetWord,
          },
        )}
      />,
    )

    expect(sceneMocks.createLetrasScene).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText(/código de cromo \(4 dígitos\)/i)).toBeInTheDocument()

    const input = screen.getByLabelText(/código de cromo \(4 dígitos\)/i)
    fireEvent.change(input, { target: { value: '1234' } })
    fireEvent.submit(input.closest('form')!)
    expect(onSubmitCode).toHaveBeenCalledWith('1234')

    // Reset button visible while incomplete and collecting
    const resetBtn = screen.getByRole('button', { name: /volver a empezar/i })
    fireEvent.click(resetBtn)
    expect(onResetWord).toHaveBeenCalledTimes(1)

    unmount()
    expect(sceneMocks.dispose).toHaveBeenCalledTimes(1)
  })

  it('hides the play dock when overlay_locked or finished', () => {
    sceneMocks.createLetrasScene.mockImplementation((options: { onStatus?: (s: string) => void }) => {
      options.onStatus?.('ready')
      return { updateState: sceneMocks.updateState, dispose: sceneMocks.dispose }
    })

    const { rerender } = render(
      <LetrasStage {...makeProps({ phase: 'overlay_locked', paused: true }, { showPlayDock: false })} />,
    )
    expect(screen.queryByLabelText(/código de 4 dígitos/i)).not.toBeInTheDocument()

    rerender(
      <LetrasStage
        {...makeProps(
          {
            phase: 'finished',
            result: { validated: true, objectiveWord: 'STAND', slots: ['S', 'T', 'A', 'N', 'D'] },
          },
          {
            play: { revision: 5, phase: 'finished', slots: ['S', 'T', 'A', 'N', 'D'] },
            showPlayDock: false,
          },
        )}
      />,
    )
    expect(screen.queryByRole('button', { name: /volver a empezar/i })).not.toBeInTheDocument()
  })

  it('blocks play with no 2D fallback when WebGL is unavailable and lets user retry 3D', () => {
    sceneMocks.createLetrasScene.mockImplementation((options: { onStatus?: (s: string) => void }) => {
      options.onStatus?.('unavailable')
      return { updateState: sceneMocks.updateState, dispose: sceneMocks.dispose }
    })

    const onWebglStatusChange = vi.fn()
    render(<LetrasStage {...makeProps({}, { onWebglStatusChange })} />)

    expect(onWebglStatusChange).toHaveBeenCalledWith('unavailable', undefined)
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    const retryBtn = screen.getByRole('button', { name: /reintentar 3d/i })
    expect(screen.queryByLabelText(/código de cromo \(4 dígitos\)/i)).not.toBeInTheDocument()

    fireEvent.click(retryBtn)
    expect(sceneMocks.createLetrasScene).toHaveBeenCalledTimes(2)
  })

  it('defers WebGL blocker UI to OverlayGameHost when hostHandlesWebglBlocker is true', () => {
    sceneMocks.createLetrasScene.mockImplementation((options: { onStatus?: (s: string) => void }) => {
      options.onStatus?.('lost')
      return { updateState: sceneMocks.updateState, dispose: sceneMocks.dispose }
    })

    const onWebglStatusChange = vi.fn()
    render(<LetrasStage {...makeProps({}, { hostHandlesWebglBlocker: true, onWebglStatusChange })} />)

    expect(onWebglStatusChange).toHaveBeenCalledWith('lost', undefined)
    expect(screen.queryByRole('button', { name: /reintentar 3d/i })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/código de 4 dígitos/i)).not.toBeInTheDocument()
  })
})

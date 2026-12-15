import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  advanceMatchToNextRound,
  applyAiMatchOutcome,
  applyPvpMatchEconomy,
  computeStealTransfer,
  createMatchRecord,
  createNewPlayerRecord,
  resolveMatchRound,
  resolveRpsRound,
  sanitizeMatchForPlayer,
  toPlayerBrief,
} from './duel3Engine'
import Duel3MobilePage from './Duel3MobilePage'
import Duel3RankingPage from './Duel3RankingPage'
import Duel3Stage from './Duel3Stage'

describe('duel3Engine rules and economy', () => {
  it('resolves all 9 rock-paper-scissors combinations accurately', () => {
    expect(resolveRpsRound('rock', 'scissors')).toBe('p1')
    expect(resolveRpsRound('paper', 'rock')).toBe('p1')
    expect(resolveRpsRound('scissors', 'paper')).toBe('p1')

    expect(resolveRpsRound('scissors', 'rock')).toBe('p2')
    expect(resolveRpsRound('rock', 'paper')).toBe('p2')
    expect(resolveRpsRound('paper', 'scissors')).toBe('p2')

    expect(resolveRpsRound('rock', 'rock')).toBe('tie')
    expect(resolveRpsRound('paper', 'paper')).toBe('tie')
    expect(resolveRpsRound('scissors', 'scissors')).toBe('tie')
  })

  it('plays best-of-3 and repeats ties without incrementing round number', () => {
    const p1 = createNewPlayerRecord('p1', 'Joan', '1111', 100)
    const p2 = createNewPlayerRecord('p2', 'Adria', '2222', 100)
    let match = createMatchRecord('m1', 'pvp', toPlayerBrief(p1), toPlayerBrief(p2), 100)

    match = { ...match, p1Move: 'paper', p2Move: 'paper', p1Confirmed: true, p2Confirmed: true }
    const tieOut = resolveMatchRound(match, 200)
    expect(tieOut.matchFinished).toBe(false)
    expect(tieOut.match.p1Score).toBe(0)
    expect(tieOut.match.p2Score).toBe(0)

    match = advanceMatchToNextRound(tieOut.match, 300)
    expect(match.round).toBe(1)

    match = { ...match, p1Move: 'paper', p2Move: 'rock', p1Confirmed: true, p2Confirmed: true }
    const r1 = resolveMatchRound(match, 400)
    expect(r1.matchFinished).toBe(false)
    expect(r1.match.p1Score).toBe(1)

    match = advanceMatchToNextRound(r1.match, 500)
    expect(match.round).toBe(2)

    match = { ...match, p1Move: 'scissors', p2Move: 'paper', p1Confirmed: true, p2Confirmed: true }
    const r2 = resolveMatchRound(match, 600)
    expect(r2.matchFinished).toBe(true)
    expect(r2.match.winnerId).toBe('p1')
    expect(r2.match.loserId).toBe('p2')
  })

  it('never leaks opponent move while round is still choosing', () => {
    const p1 = createNewPlayerRecord('p1', 'Joan', '1111', 100)
    const p2 = createNewPlayerRecord('p2', 'Adria', '2222', 100)
    const match = {
      ...createMatchRecord('m1', 'pvp', toPlayerBrief(p1), toPlayerBrief(p2), 100),
      p1Move: 'rock' as const,
      p1Confirmed: true,
    }
    const viewForP2 = sanitizeMatchForPlayer(match, 'p2')
    expect(viewForP2.opponentConfirmed).toBe(true)
    expect(viewForP2.myMove).toBeNull()
  })

  it('applies human PvP economy (+25 + 30% steal, -1 life) and AI (+10, restores 3 lives)', () => {
    const winner = createNewPlayerRecord('p1', 'Joan', '1111', 100)
    let loser = createNewPlayerRecord('p2', 'Rival', '2222', 100)
    loser = { ...loser, points: 100, lives: 1 }

    expect(winner.points).toBe(0)
    expect(winner.lives).toBe(3)
    expect(computeStealTransfer(100)).toBe(30)

    const econ = applyPvpMatchEconomy(winner, loser, 200)
    expect(econ.pointsStolen).toBe(30)
    expect(econ.pointsAwarded).toBe(55)
    expect(econ.winner.points).toBe(55)
    expect(econ.winner.streak).toBe(1)
    expect(econ.loser.points).toBe(70)
    expect(econ.loser.lives).toBe(0)
    expect(econ.loser.rechargeAt).not.toBeNull()

    const recovered = applyAiMatchOutcome(econ.loser, true, 300)
    expect(recovered.points).toBe(80)
    expect(recovered.lives).toBe(3)
    expect(recovered.rechargeAt).toBeNull()
  })
})

describe('Duel3 Redesign UI, Lobby, Stage & Ranking 16:9', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('renders Duel3Stage with choice thumbnails, confirm button, and resolved clash scoreboard', () => {
    const onSelectMove = vi.fn()
    const onConfirmMove = vi.fn()

    const { rerender } = render(
      <Duel3Stage
        phase="choosing"
        roundNumber={1}
        myAlias="Joan"
        rivalAlias="Mar"
        myScore={0}
        rivalScore={0}
        targetWins={2}
        opponentConfirmed={false}
        selectedMove="paper"
        locked={false}
        reducedMotion
        muted={false}
        onToggleMute={vi.fn()}
        onSelectMove={onSelectMove}
        onConfirmMove={onConfirmMove}
      />,
    )

    expect(screen.getByText('Elige tu jugada')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /^Papel/i })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: /^Tijera/i }))
    expect(onSelectMove).toHaveBeenCalledWith('scissors')

    fireEvent.click(screen.getByRole('button', { name: /Confirmar papel/i }))
    expect(onConfirmMove).toHaveBeenCalledTimes(1)

    // In JSDOM (no WebGL), clash resolves immediately in fallback mode and displays updated score
    rerender(
      <Duel3Stage
        phase="clash"
        roundNumber={1}
        myAlias="Joan"
        rivalAlias="Mar"
        myScore={1}
        rivalScore={0}
        targetWins={2}
        opponentConfirmed
        selectedMove="scissors"
        locked
        reducedMotion
        clash={{
          key: 'c1',
          myMove: 'scissors',
          rivalMove: 'paper',
          winner: 'p1',
          mySide: 'p1',
        }}
        muted={false}
        onToggleMute={vi.fn()}
        onSelectMove={onSelectMove}
        onConfirmMove={onConfirmMove}
        onAdvanceAfterClash={vi.fn()}
      />,
    )

    expect(screen.getByTestId('duel3-scoreboard-score')).toHaveTextContent('1 – 0')
    expect(screen.getByText('¡Ronda para ti!')).toBeInTheDocument()
    expect(screen.getByText('Tijera corta papel')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Siguiente ronda/i })).toBeInTheDocument()
  })

  it('supports long player names + 4-digit scores and room availability rows', async () => {
    const longName = 'Alejandro Maximiliano'
    window.localStorage.setItem('duel3_alias_confirmed_v1', '1')
    window.localStorage.setItem('duel3_player_id_v1', 'p_me')
    window.localStorage.setItem('duel3_player_alias_v1', longName)
    window.localStorage.setItem(
      'duel3_fallback_room_v1',
      JSON.stringify({
        players: {
          p_me: {
            playerId: 'p_me',
            alias: longName,
            code4: '2366',
            points: 1420,
            lives: 3,
            maxLives: 3,
            streak: 4,
            bestStreak: 4,
            wins: 9,
            losses: 1,
            aiWins: 2,
            rechargeAt: null,
            updatedAt: 100,
          },
          p_mar: {
            playerId: 'p_mar',
            alias: 'Mar',
            code4: '4455',
            points: 120,
            lives: 3,
            maxLives: 3,
            streak: 1,
            bestStreak: 1,
            wins: 2,
            losses: 0,
            aiWins: 0,
            rechargeAt: null,
            updatedAt: 100,
          },
          p_pol: {
            playerId: 'p_pol',
            alias: 'Pol',
            code4: '7788',
            points: 80,
            lives: 2,
            maxLives: 3,
            streak: 0,
            bestStreak: 1,
            wins: 1,
            losses: 1,
            aiWins: 0,
            rechargeAt: null,
            updatedAt: 100,
          },
        },
        matches: {
          m_busy: {
            matchId: 'm_busy',
            mode: 'pvp',
            bestOf: 3,
            targetWins: 2,
            round: 1,
            p1: { playerId: 'p_pol', alias: 'Pol', code4: '7788', points: 80, lives: 2 },
            p2: { playerId: 'p_other', alias: 'Gemma', code4: '9911', points: 50, lives: 3 },
            p1Score: 0,
            p2Score: 0,
            p1Move: null,
            p2Move: null,
            p1Confirmed: false,
            p2Confirmed: false,
            p1ReadyNext: false,
            p2ReadyNext: false,
            status: 'choosing',
            lastRound: null,
            winnerId: null,
            loserId: null,
            pointsAwarded: 0,
            pointsStolen: 0,
            updatedAt: 100,
            createdAt: 100,
          },
        },
        playerMatch: { p_pol: 'm_busy' },
        queue: [],
        feed: [],
      }),
    )

    await act(async () => {
      render(
        <MemoryRouter>
          <Duel3MobilePage />
        </MemoryRouter>,
      )
    })

    expect(await screen.findByText(longName)).toBeInTheDocument()
    expect(screen.getByTestId('duel3-my-points')).toHaveTextContent('1420')
    expect(screen.getByTestId('duel3-my-code')).toHaveTextContent('2366')

    fireEvent.click(screen.getByRole('tab', { name: /En la sala/i }))
    expect(screen.getByText('Mar')).toBeInTheDocument()
    expect(screen.getByText('Libre')).toBeInTheDocument()
    expect(screen.getByText('Pol')).toBeInTheDocument()
    expect(screen.getByText('En duelo')).toBeInTheDocument()

    // Demo viewer still works cleanly
    fireEvent.click(screen.getByRole('button', { name: /Ver animaciones 3D/i }))
    expect(screen.getByRole('button', { name: /Tijera corta papel/i })).toBeInTheDocument()
  })

  it('renders Duel3RankingPage horizontal layout with leaderboard left and fixed QR right', async () => {
    window.localStorage.setItem(
      'duel3_fallback_room_v1',
      JSON.stringify({
        players: {
          p1: {
            playerId: 'p1',
            alias: 'Joan',
            code4: '1111',
            points: 185,
            lives: 3,
            maxLives: 3,
            streak: 3,
            bestStreak: 3,
            wins: 4,
            losses: 0,
            aiWins: 1,
            rechargeAt: null,
            updatedAt: 100,
          },
          p2: {
            playerId: 'p2',
            alias: 'Mar',
            code4: '2222',
            points: 95,
            lives: 2,
            maxLives: 3,
            streak: 0,
            bestStreak: 2,
            wins: 2,
            losses: 1,
            aiWins: 0,
            rechargeAt: null,
            updatedAt: 100,
          },
        },
        matches: {},
        playerMatch: {},
        queue: [],
        feed: [
          {
            id: 'f1',
            mode: 'pvp',
            winnerAlias: 'Joan',
            loserAlias: 'Mar',
            winnerScore: 2,
            loserScore: 1,
            pointsAwarded: 55,
            pointsStolen: 30,
            at: 100,
          },
        ],
      }),
    )

    await act(async () => {
      render(
        <MemoryRouter>
          <Duel3RankingPage />
        </MemoryRouter>,
      )
    })

    expect(await screen.findByText('ESCANEA PARA JUGAR')).toBeInTheDocument()
    expect(screen.getByText('Clasificación')).toBeInTheDocument()
    expect(screen.getByText('185')).toBeInTheDocument()
    expect(screen.getByText(/ÚLTIMO DUELO/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Lanzar Duelo Final/i })).toBeInTheDocument()
  })
})

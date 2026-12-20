import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { savePlayerSession } from '../../core/participant/playerSession'
import T1merParticipantResult from './ParticipantResult'

afterEach(() => { cleanup(); sessionStorage.clear() })

describe('T1MER shared result presentation', () => {
  it('does not infer a missing position from someone else with the same name', () => {
    savePlayerSession('GAME1', 'token', { playerId: 1, displayName: 'Rosa', validated: true })
    render(<T1merParticipantResult gameId="GAME1" time={10.125} rank={null} provisional ranking={[
      { playerId: 2, username: 'Rosa', rank: 1, timer: 10, score: 0 },
    ]} />)
    expect(screen.queryByRole('row', { current: true })).not.toBeInTheDocument()
    expect(screen.queryByText('#1')).not.toBeInTheDocument()
  })

  it('advertises the ranking prize without claiming that an unranked player has won', () => {
    render(<T1merParticipantResult gameId="GAME1" time={10.125} rank={null} prizeCatalog={{
      ranking: { name: 'Auriculares', limit: 10, topX: 3, modelId: 'camiseta' },
    }} />)
    expect(screen.getByRole('img', { name: 'Auriculares' })).toHaveAttribute('src', '/prizes/previews/camiseta.png')
    expect(screen.getByText('Premio del ranking · Top 3')).toBeInTheDocument()
    expect(screen.queryByText(/Has ganado/)).not.toBeInTheDocument()
  })

  it('shows the ranking without separate time and difference blocks', () => {
    savePlayerSession('GAME1', 'token', { playerId: 1, displayName: '@rosa', validated: true })
    render(<T1merParticipantResult gameId="GAME1" time={10.125} rank={2} ranking={[
      { playerId: 1, username: '@rosa', rank: 2, timer: 10.125, score: 125 },
    ]} />)
    expect(screen.getByRole('heading', { name: '¡Hecho!' })).toBeInTheDocument()
    expect(screen.getByRole('table')).toHaveTextContent('@rosa')
    expect(screen.getByRole('table')).toHaveTextContent('10.125 s')
    expect(screen.getByRole('table').querySelector('[aria-current="true"]')).toHaveTextContent('@rosa')
    expect(screen.getByRole('table')).not.toHaveTextContent('Tú')
    expect(screen.queryByText('Tu tiempo')).not.toBeInTheDocument()
    expect(screen.queryByText('Diferencia vs 10.000 s')).not.toBeInTheDocument()
    expect(screen.queryByText('0.125 s')).not.toBeInTheDocument()
    expect(screen.getByRole('table')).toHaveTextContent('#2')
    expect(screen.getByText('Solo un intento. Mira el ranking en la pantalla del evento.')).toBeInTheDocument()
  })
})

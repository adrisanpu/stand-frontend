import type { GameDefinition } from '../../core/types'
import ImpostorGameConfig from './GameConfig'

export const impostorDefinition: GameDefinition = {
  id: 'IMPOSTOR',
  name: 'IMPOSTOR',
  description: 'Adivina quién no conoce la palabra.',
  descriptionLong:
    'Todos reciben una palabra secreta excepto el impostor. Cada jugador dice una palabra relacionada, después se vota y la mayoría decide quién era el impostor.',
  tags: { playerMode: 'multi', social: true, competitive: true, idealFor: ['fiesta', 'evento_corporativo', 'stand_feria'] },
  colors: {
    primary: '#E6DCCB',
    accent: '#C9A66B',
    background: '#12151A',
    surface: 'rgba(255,255,255,0.04)',
    textMain: '#F4EFE6',
    textSub: '#B7AEA0',
  },
  assets: { logo: '/images/impostor-logo.png' },
  showRanking: false,
  GameConfigComponent: ImpostorGameConfig,
}

import type { GameDefinition } from '../../core/types'
import CrossGameConfig from './GameConfig'

export const crossDefinition: GameDefinition = {
  id: 'CROSS',
  name: 'CROSS',
  description: 'Cruza la calle a saltos, esquiva el tráfico y suma metros sin quedarte atrás.',
  descriptionLong: 'Cada nueva fila suma un metro. Toca para avanzar, desliza para cambiar de dirección o usa las flechas del teclado. La partida termina si te alcanza el tráfico o te quedas atrás. Un intento por participante.',
  tags: { playerMode: 'solo', competitive: true, social: false, idealFor: ['stand_feria', 'fiesta'] },
  colors: {
    primary: '#F59E0B', accent: '#FB7185', background: '#16111F',
    surface: 'rgba(255,255,255,0.06)', textMain: '#FFFBEB', textSub: '#E5D5C5',
  },
  assets: { logo: '/images/cross-logo.svg' },
  showRanking: true,
  GameConfigComponent: CrossGameConfig,
}

import type { GameDefinition } from '../../core/types'
import LetrasGameConfig from './GameConfig'

export const letrasDefinition: GameDefinition = {
  id: 'LETRAS',
  name: 'LETRAS',
  description: 'Reúne los cromos de otros asistentes y completa la palabra en el álbum.',
  descriptionLong: 'Cada participante recibe una letra en el reverso de un cromo de fútbol con su código de 4 dígitos. Reunid los códigos del grupo en un móvil para pegar cada cromo en el álbum y validar la palabra objetivo todos juntos, sin límite de tiempo.',
  tags: { playerMode: 'multi', social: true, competitive: false, idealFor: ['fiesta', 'stand_feria'] },
  colors: {
    primary: '#1B7F5C',
    accent: '#D4A037',
    background: '#0B0A12',
    surface: 'rgba(255,255,255,0.04)',
    textMain: '#EAEAF2',
    textSub: '#9AA0A6',
  },
  assets: {
    logo: '/images/letras-logo.png',
    clientLogo: '/client-logo.png',
    standLogo: '/images/stand-logo-dot.png',
  },
  showRanking: false,
  GameConfigComponent: LetrasGameConfig,
}

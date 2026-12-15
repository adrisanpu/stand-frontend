import type { GameDefinition } from '../../core/types'

export const sudorinDefinition: GameDefinition = {
  id: 'SUDORIN',
  name: 'SUDORÍN',
  description: 'Cruza las calles de Barcelona esquivando tráfico y suma metros en el ranking.',
  descriptionLong:
    'Juego arcade 3D estilo voxel ambientado en los cruces de Barcelona. Elige personaje, avanza esquivando taxis, buses y bicicletas sin quedarte atrás y entra en la máquina gachapón al terminar cada partida. Competitivo con clasificación por distancia recorrida.',
  tags: {
    playerMode: 'solo',
    social: false,
    competitive: true,
    idealFor: ['fiesta', 'stand_feria'],
  },
  colors: {
    primary: '#F59E0B',
    accent: '#FB7185',
    background: '#16111F',
    surface: 'rgba(255, 255, 255, 0.06)',
    textMain: '#FFFBEB',
    textSub: '#E5D5C5',
  },
  assets: {
    logo: '/images/sudorin-logo.svg',
    standLogo: '/images/stand-logo-dot.png',
  },
  showRanking: true,
}

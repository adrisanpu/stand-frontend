import type { GameDefinition } from '../../core/types'

export const duel3Definition: GameDefinition = {
  id: 'DUEL3',
  name: 'DUEL3',
  description: 'Duelos 3D de Piedra, Papel o Tijera cara a cara con ranking en directo.',
  descriptionLong:
    'Modo supervivencia de Piedra, Papel o Tijera en 3D con piezas de cristal azul cobalto. Los jugadores se conectan en la sala escaneando su QR o código de 4 cifras, disputan duelos al mejor de 3 robando puntos al rival o entrenan contra la máquina, y suben en la clasificación en pantalla 16:9.',
  tags: {
    playerMode: 'multi',
    social: true,
    competitive: true,
    idealFor: ['fiesta', 'stand_feria', 'evento_corporativo'],
  },
  colors: {
    primary: '#2F7DFF',
    accent: '#6DC2FF',
    background: '#040B1D',
    surface: 'rgba(11, 27, 66, 0.82)',
    textMain: '#F6F9FF',
    textSub: '#B7CEF4',
  },
  assets: {
    logo: '/images/duel3-logo.svg',
    standLogo: '/images/stand-logo-dot.png',
  },
  showRanking: true,
}

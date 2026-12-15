import type { GameDefinition } from '../core/types'
import { empareja2Definition } from './empareja2/config'
import { t1merDefinition } from './t1mer/config'
import { ruletaDefinition } from './ruleta/config'
import { l3trasDefinition } from './l3tras/config'
import { cupidoDefinition } from './cupido/config'
import { semaforoDefinition } from './semaforo/config'
import { infocardsDefinition } from './infocards/config'
import { impostorDefinition } from './impostor/config'
import { stackDefinition } from './stack/config'
import { basketDefinition } from './basket/config'
import { driveDefinition } from './drive/config'
import { sudorinDefinition } from './sudorin/config'
import './t1mer/module'
import './ruleta/module'
import './basket/module'
import './drive/module'
import './empareja2/module'
import './stack/module'

export const games: GameDefinition[] = [empareja2Definition, t1merDefinition, ruletaDefinition, l3trasDefinition, cupidoDefinition, semaforoDefinition, infocardsDefinition, impostorDefinition, stackDefinition, basketDefinition, driveDefinition, sudorinDefinition]

export function getGameById(id: string): GameDefinition | undefined {
  const upper = id.toUpperCase()
  return games.find((g) => g.id === upper)
}

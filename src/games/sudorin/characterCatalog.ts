import * as THREE from 'three'
import {
  createAnotAtModel,
  createGuiriFlashModel,
  createSudorinModel,
  createXaviRuedasModel,
  createYayaTurboModel,
} from './voxelModels'

export type CharacterId = 'sudorin' | 'anot-at' | 'guiri-flash' | 'yaya-turbo' | 'xavi-ruedas'

export interface CharacterCatalogEntry {
  id: CharacterId
  /** Exact playable display name shown on selector button ("Jugar con [name]") */
  name: string
  /** One-line narrator joke displayed below the name */
  narratorLine: string
  /** Visual description of back silhouette for quick recognition */
  silhouetteNote: string
  /** Description of the idle selection animation */
  selectionGesture: string
  /** Primary badge color for thumbnails and ranking mini-avatars */
  accentHex: string
  /** Secondary trim color for thumbnails */
  secondaryHex: string
  /** Marks the 3 editable creative proposals pending final team sign-off */
  provisional: boolean
  /** Builds the Three.js voxel mesh (shared hitbox & scale across all 5) */
  createModel: () => THREE.Group
  /** Applies character-specific selection animation at time t (seconds) */
  animateSelection: (model: THREE.Group, t: number) => void
}

/**
 * Centralized editable 5-character catalog for «SUDORÍN · Cruces de Barcelona».
 *
 * - Slot 1: Sudorín (fixed protagonist, preselected on first visit; NO horns, NO tail).
 * - Slot 2: «Anot At» (fixed parodic example).
 * - Slots 3-5: Three editable provisional proposals (Guiri Flash, Yaya Turbo, Xavi Ruedas).
 * All five share the exact same collision footprint, controls, and prize odds.
 */
export const CHARACTER_CATALOG: readonly CharacterCatalogEntry[] = [
  {
    id: 'sudorin',
    name: 'Sudorín',
    narratorLine: 'Aún no ha cruzado y ya está sudando.',
    silhouetteNote: 'Diablito rosa chicle con cabeza de gota de una punta, sin cuernos ni cola.',
    selectionGesture: 'Se seca la frente nervioso y mira a ambos lados del tráfico.',
    accentHex: '#F22E65',
    secondaryHex: '#FF7EA4',
    provisional: false,
    createModel: createSudorinModel,
    animateSelection: (model, t) => {
      // Looks left/right at traffic while bobbing nervously
      model.rotation.y = Math.PI + Math.sin(t * 2.1) * 0.45
      model.position.y = Math.abs(Math.sin(t * 4.2)) * 0.06
      model.rotation.z = Math.sin(t * 6.0) * 0.05
    },
  },
  {
    id: 'anot-at',
    name: 'Anot At',
    narratorLine: 'Se ajusta las gafas, saca el plano de pasos de cebra... y lo lleva al revés.',
    silhouetteNote: 'Traje azul marino, pelo gris peinado y plano blanco de pasos de cebra al costado.',
    selectionGesture: 'Gira el plano al revés, inclina la cabeza confundido y se recoloca las gafas.',
    accentHex: '#25407A',
    secondaryHex: '#DCE3EE',
    provisional: false,
    createModel: createAnotAtModel,
    animateSelection: (model, t) => {
      model.rotation.y = Math.PI + Math.sin(t * 1.4) * 0.35
      model.position.y = Math.abs(Math.sin(t * 2.8)) * 0.03
      const map = model.getObjectByName('prop_crosswalk_map')
      if (map) {
        // Periodically flips the crosswalk map upside-down!
        const flip = Math.sin(t * 1.8) > 0.25 ? Math.PI : 0
        map.rotation.z += (flip - map.rotation.z) * 0.15
      }
      const head = model.getObjectByName('prop_head')
      if (head) {
        head.rotation.z = Math.sin(t * 1.8) * 0.14
      }
    },
  },
  {
    id: 'guiri-flash',
    name: 'Guiri Flash',
    narratorLine: 'Se para en mitad del carril bici porque ha visto un taxi muy típico.',
    silhouetteNote: 'Gorro pescador crema ancho, camisa turquesa y mochila gigante con cámara.',
    selectionGesture: 'Dispara una foto con flash que le deslumbra y da un pasito atrás.',
    accentHex: '#28C7B7',
    secondaryHex: '#FFE8A6',
    provisional: true,
    createModel: createGuiriFlashModel,
    animateSelection: (model, t) => {
      const cycle = t % 2.4
      model.rotation.y = Math.PI + Math.sin(t * 1.7) * 0.4
      // Small recoil hop right after camera flash
      const recoil = cycle > 1.2 && cycle < 1.55 ? Math.sin(((cycle - 1.2) / 0.35) * Math.PI) : 0
      model.position.y = recoil * 0.14
      model.position.z = recoil * 0.12
      const cam = model.getObjectByName('prop_camera')
      if (cam) {
        cam.position.y = 0.52 + (cycle > 0.9 && cycle < 1.35 ? 0.22 : 0)
      }
    },
  },
  {
    id: 'yaya-turbo',
    name: 'Yaya Turbo',
    narratorLine: 'Lleva el carro a tope de naranjas y aun así te adelanta en el semáforo.',
    silhouetteNote: 'Moño alto blanco-lavanda, chaqueta verde menta y carro rojo de la compra.',
    selectionGesture: 'Agita el carro hacia la calzada y marca el paso con decisión.',
    accentHex: '#4DD49B',
    secondaryHex: '#E83B3B',
    provisional: true,
    createModel: createYayaTurboModel,
    animateSelection: (model, t) => {
      model.rotation.y = Math.PI + Math.sin(t * 1.9) * 0.25
      model.position.y = Math.abs(Math.sin(t * 5.2)) * 0.05
      const trolley = model.getObjectByName('prop_trolley')
      if (trolley) {
        trolley.rotation.x = Math.sin(t * 7.5) * 0.12
      }
    },
  },
  {
    id: 'xavi-ruedas',
    name: 'Xavi Ruedas',
    narratorLine: 'No frena ni en ámbar porque dice que el pedido llega frío.',
    silhouetteNote: 'Casco blanco y mochila térmica cúbica verde lima sobresaliendo por detrás.',
    selectionGesture: 'Le vibra la mochila cúbica mientras mira la hora impaciente.',
    accentHex: '#A4F22C',
    secondaryHex: '#26D9CF',
    provisional: true,
    createModel: createXaviRuedasModel,
    animateSelection: (model, t) => {
      model.rotation.y = Math.PI + Math.sin(t * 2.6) * 0.32
      model.position.y = Math.abs(Math.sin(t * 6.5)) * 0.06
      const cube = model.getObjectByName('prop_delivery_cube')
      if (cube) {
        cube.rotation.z = Math.sin(t * 14) * 0.06
      }
    },
  },
] as const

export const DEFAULT_CHARACTER_ID: CharacterId = 'sudorin'

export function getCharacterById(id: string | null | undefined): CharacterCatalogEntry {
  const found = CHARACTER_CATALOG.find((entry) => entry.id === id)
  return found ?? CHARACTER_CATALOG[0]
}

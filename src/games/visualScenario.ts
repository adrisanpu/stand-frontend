import { createContext, useRef } from 'react'

export type VisualScenario = { id: string; url: string }

export const VisualScenarioContext = createContext<VisualScenario | undefined>(undefined)

export type VisualAsset = VisualScenario & { contentType: 'image/png' | 'model/gltf-binary'; name?: string }
export type VisualAssets = Partial<Record<string, VisualAsset>>
export const VisualAssetsContext = createContext<VisualAssets>({})

export function assetIds(assets: VisualAssets = {}) {
  return Object.fromEntries(Object.keys(assets).sort().map(key => [key, assets[key]?.id]))
}

// Renewed signed URLs for the same immutable files must not restart a running scene.
export function useSceneAssets(assets?: VisualAssets) {
  const signature = JSON.stringify(assetIds(assets))
  const stable = useRef({ signature, assets: assets ?? {} })
  if (stable.current.signature !== signature) stable.current = { signature, assets: assets ?? {} }
  return stable.current.assets
}

export function isVisualAsset(value: unknown): value is VisualAsset {
  return isVisualScenario(value) && 'contentType' in value
    && (value.contentType === 'image/png' || value.contentType === 'model/gltf-binary')
    && (!('name' in value) || typeof value.name === 'string')
}

export function isVisualAssets(value: unknown): value is VisualAssets {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.entries(value).every(([slot, item]) => /^[a-z][a-zA-Z0-9]*$/.test(slot) && isVisualAsset(item))
}

export function isVisualScenario(value: unknown): value is VisualScenario {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const item = value as Record<string, unknown>
  if (typeof item.id !== 'string' || !/^[0-9a-f]{32}$/.test(item.id) || typeof item.url !== 'string') return false
  try {
    return new URL(item.url).protocol === 'https:'
  } catch {
    return false
  }
}

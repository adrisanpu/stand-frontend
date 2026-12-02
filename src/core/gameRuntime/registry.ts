import type { StandaloneGameModule } from './contract'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const registry = new Map<string, StandaloneGameModule<any, any>>()

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function registerGameModule(module: StandaloneGameModule<any, any>): void {
  registry.set(module.gameType.toUpperCase(), module)
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getGameModule(gameType: string): StandaloneGameModule<any, any> | undefined {
  return registry.get(gameType.toUpperCase())
}

export function hasOverlayGameModule(gameType: string): boolean {
  return registry.has(gameType.toUpperCase())
}

export function listRegisteredGameModules(): string[] {
  return Array.from(registry.keys())
}

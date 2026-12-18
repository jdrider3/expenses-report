import { vi } from 'vitest'

// jsdom has no matchMedia: this one answers whether the screen is a phone's. Undo with vi.unstubAllGlobals().
export function stubScreen(phone: boolean) {
  let matches = phone
  const listeners = new Set<() => void>()
  vi.stubGlobal('matchMedia', () => ({
    get matches() { return matches },
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  }))
  return {
    set: (next: boolean) => { matches = next; for (const l of listeners) l() },
    listeners: () => listeners.size,
  }
}

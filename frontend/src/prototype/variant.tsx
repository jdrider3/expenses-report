// PROTOTYPE: throwaway. Variant selection via ?variant=A|B|C and the floating switcher bar.
import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'

export const VARIANTS = [
  { key: 'A', name: 'Icon badge' },
  { key: 'B', name: 'Color chip' },
  { key: 'C', name: 'Tinted row' },
] as const
export type VariantKey = (typeof VARIANTS)[number]['key']

export function useVariant(): VariantKey {
  const [sp] = useSearchParams()
  const v = sp.get('variant')
  return VARIANTS.some((x) => x.key === v) ? (v as VariantKey) : 'A'
}

export function PrototypeSwitcher() {
  const [, setSp] = useSearchParams()
  const cur = useVariant()
  const idx = VARIANTS.findIndex((v) => v.key === cur)
  const go = (delta: number) => {
    const next = VARIANTS[(idx + delta + VARIANTS.length) % VARIANTS.length].key
    setSp({ variant: next }, { replace: true })
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return
      if (e.key === 'ArrowLeft') go(-1)
      if (e.key === 'ArrowRight') go(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  if (import.meta.env.PROD) return null
  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-zinc-900 px-3 py-2 text-white shadow-xl">
      <button type="button" aria-label="Variante anterior" className="rounded-full px-3 py-1 hover:bg-white/20" onClick={() => go(-1)}>←</button>
      <span className="min-w-44 text-center font-medium">{cur} ({VARIANTS[idx].name})</span>
      <button type="button" aria-label="Variante siguiente" className="rounded-full px-3 py-1 hover:bg-white/20" onClick={() => go(1)}>→</button>
    </div>
  )
}

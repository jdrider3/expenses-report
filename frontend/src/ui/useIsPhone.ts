import { useEffect, useSyncExternalStore } from 'react'

// Just under Tailwind's md, so this and the max-md: classes agree.
export const PHONE_QUERY = '(max-width: 767.98px)'

const query = () => window.matchMedia?.(PHONE_QUERY)

function subscribe(onChange: () => void) {
  const list = query()
  list?.addEventListener('change', onChange)
  return () => list?.removeEventListener('change', onChange)
}

export function useIsPhone() {
  return useSyncExternalStore(subscribe, () => query()?.matches ?? false)
}

let holds = 0
let held: boolean | null = null
const released = new Set<() => void>()

// The two layouts are different trees, so swapping them would drop what is being typed or can still be undone.
export function useHoldLayout(active = true) {
  useEffect(() => {
    if (!active) return
    if (holds++ === 0) held = query()?.matches ?? false
    return () => {
      if (--holds > 0) return
      held = null
      for (const notify of released) notify()
    }
  }, [active])
}

function subscribeLayout(onChange: () => void) {
  released.add(onChange)
  const stop = subscribe(onChange)
  return () => { released.delete(onChange); stop() }
}

/** useIsPhone for what picks a layout: it waits while something holds it. */
export function useLayoutIsPhone() {
  return useSyncExternalStore(subscribeLayout, () => held ?? query()?.matches ?? false)
}

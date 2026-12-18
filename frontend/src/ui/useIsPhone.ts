import { useSyncExternalStore } from 'react'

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

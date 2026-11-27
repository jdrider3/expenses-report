import { useCallback, useState } from 'react'

// Tracks an in-flight request so submit buttons can be disabled (avoids duplicate writes).
export function useBusy() {
  const [busy, setBusy] = useState(false)
  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true)
    try { await fn() } finally { setBusy(false) }
  }, [])
  return [busy, run] as const
}

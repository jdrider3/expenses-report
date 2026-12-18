import { useEffect, useRef } from 'react'

export const TOAST_MS = 8000

// Says what just changed and offers to take it back, then goes away. Give it a key per change, so each gets its full time.
export function UndoBar({ message, onUndo, onExpire }: { message: string; onUndo: () => void; onExpire: () => void }) {
  const expire = useRef(onExpire)
  expire.current = onExpire
  useEffect(() => {
    const timer = setTimeout(() => expire.current(), TOAST_MS)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div role="status" className="fixed inset-x-3 bottom-[9.5rem] z-10 flex min-h-12 items-center gap-2 rounded-2xl bg-zinc-800 py-1 pr-2 pl-4 text-white">
      <span className="min-w-0 flex-1">{message}</span>
      <button type="button" className="min-h-11 rounded-full px-3 font-bold text-indigo-200" onClick={onUndo}>Deshacer</button>
    </div>
  )
}

import { useCallback } from 'react'
import { useMatch } from 'react-router-dom'

// Turns a page address such as '/deudas' into the same page of the board in the current address.
export function useBoardPath() {
  const id = useMatch('/tableros/:boardId/*')?.params.boardId
  return useCallback(
    (path: string) => (id ? `/tableros/${id}${path === '/' ? '' : path}` : path),
    [id],
  )
}

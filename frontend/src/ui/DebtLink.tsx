import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useBoardPath } from './useBoardPath'

export function DebtLink({ id, className = 'text-xs text-primary underline', children = 'Se cambia en Deudas' }:
  { id: number; className?: string; children?: ReactNode }) {
  const boardPath = useBoardPath()
  return <Link className={className} to={boardPath(`/deudas/${id}`)}>{children}</Link>
}

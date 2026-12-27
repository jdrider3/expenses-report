import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icon, PATHS } from './icons'
import { useBoardPath } from './useBoardPath'

export function DebtLink({ id, className = 'text-xs text-primary underline', children = 'Se cambia en Deudas' }:
  { id: number; className?: string; children?: ReactNode }) {
  const boardPath = useBoardPath()
  return <Link className={className} to={boardPath(`/deudas/${id}`)}>{children}</Link>
}

export function DebtLinkButton({ id }: { id: number }) {
  const boardPath = useBoardPath()
  return (
    <Link
      aria-label="Se cambia en Deudas" title="Se cambia en Deudas" to={boardPath(`/deudas/${id}`)}
      className="inline-grid size-8 place-items-center rounded-full text-primary hover:bg-white"
    >
      <Icon d={PATHS.openInNew} className="size-[18px]" />
    </Link>
  )
}

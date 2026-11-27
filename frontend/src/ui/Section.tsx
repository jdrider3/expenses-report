import { useId, type ReactNode } from 'react'
import { t } from './styles'

export function Section({ title, total, className = '', children }:
  { title: string; total?: string; className?: string; children: ReactNode }) {
  const titleId = useId()
  return (
    <section aria-labelledby={titleId} className={`${t.card} ${className}`}>
      <div className={t.head}>
        <h2 id={titleId} className={t.title}>{title}</h2>
        {total && <span className={t.chip}>{total}</span>}
      </div>
      {children}
    </section>
  )
}

export function Th({ children, right }: { children?: ReactNode; right?: boolean }) {
  return <th className={`${t.th} ${right ? 'text-right' : 'text-left'}`}>{children}</th>
}

export function TableWrap({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto">{children}</div>
}

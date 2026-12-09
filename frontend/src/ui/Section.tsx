import { useId, type ReactNode } from 'react'
import { t } from './styles'

// What a section does with money, told by colour and a sign that does not depend on it: green for what comes in, red
// for what goes out, blue for what is set aside.
export type Flow = 'in' | 'out' | 'save'
export const FLOW = {
  in: { glyph: '▲', text: 'text-ok', fill: 'bg-ok' },
  out: { glyph: '▼', text: 'text-neg', fill: 'bg-neg' },
  save: { glyph: '→', text: 'text-save', fill: 'bg-save' },
} as const

// neutralTotal keeps the total in the usual blue when it is not an amount of the flow (like what is still available).
export function Section({ title, total, flow, neutralTotal, className = '', children }:
  { title: string; total?: string; flow?: Flow; neutralTotal?: boolean; className?: string; children: ReactNode }) {
  const titleId = useId()
  const tone = flow ? FLOW[flow] : null
  return (
    <section aria-labelledby={titleId} className={`${t.card} ${className}`}>
      <div className={t.head}>
        <h2 id={titleId} className={tone ? `text-base font-medium ${tone.text}` : t.title}>
          {tone && <span aria-hidden="true" className="mr-1.5">{tone.glyph}</span>}
          {title}
        </h2>
        {total && <span className={tone && !neutralTotal ? t.chip.replace('bg-primary', tone.fill) : t.chip}>{total}</span>}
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

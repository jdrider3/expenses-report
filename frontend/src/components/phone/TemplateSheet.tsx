import { useState } from 'react'
import { api, type FixedTemplate, type IncomeTemplate } from '../../api'
import { CategorySelect } from '../../ui/CategorySelect'
import { DaySlider } from '../../ui/DaySlider'
import { modalLabel } from '../../ui/Modal'
import { useReadOnly } from '../../ui/readOnly'
import { Sheet } from '../../ui/Sheet'
import { field, phoneBtn } from '../../ui/styles'
import { formatCOP } from '../../util'
import { MoneyField } from './MoneyField'
import { useSheetAction } from './useSheetAction'

export type Template = { kind: 'fixed'; tpl: FixedTemplate } | { kind: 'income'; tpl: IncomeTemplate }

export const templateName = (t: Template) => (t.kind === 'fixed' ? t.tpl.concept : t.tpl.source)

export function TemplateSheet({ template, onClose, onSaved }: { template: Template; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const readOnly = useReadOnly()
  const [draft, setDraft] = useState(template)
  const { error, busy, attempt, remove, dialog } = useSheetAction(onClose)
  const name = templateName(template)
  const dirty = JSON.stringify(draft.tpl) !== JSON.stringify(template.tpl)

  const change = (patch: Partial<FixedTemplate> & Partial<IncomeTemplate>) =>
    setDraft((d) => ({ ...d, tpl: { ...d.tpl, ...patch } }) as Template)

  const write = (work: () => Promise<unknown>) => attempt(async () => { await work(); await onSaved() })

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    return write(() => (draft.kind === 'fixed' ? api.saveFixedTemplate(draft.tpl) : api.saveIncomeTemplate(draft.tpl)))
  }

  const removeTemplate = () => remove(name, async () => {
    await (template.kind === 'fixed' ? api.deleteFixedTemplate(template.tpl.id) : api.deleteIncomeTemplate(template.tpl.id))
    await onSaved()
  })

  return (
    <>
      <Sheet title={name} onClose={onClose}>
        {readOnly ? (
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-2">
            {draft.kind === 'fixed' && (
              <>
                <dt className="text-zinc-600">Categoría</dt>
                <dd>{draft.tpl.category || 'Sin categoría'}</dd>
                <dt className="text-zinc-600">Día del mes</dt>
                <dd>{draft.tpl.dueDay}</dd>
              </>
            )}
            <dt className="text-zinc-600">Monto</dt>
            <dd className="font-medium">{formatCOP(draft.tpl.defaultAmount)}</dd>
            <dt className="text-zinc-600">Activo</dt>
            <dd>{draft.tpl.active ? 'Sí' : 'No'}</dd>
          </dl>
        ) : (
          <form onSubmit={save} className="mt-2 flex flex-col gap-3">
            {draft.kind === 'fixed' ? (
              <>
                <div className={modalLabel}>
                  <span aria-hidden="true">Categoría</span>
                  <CategorySelect value={draft.tpl.category} onChange={(category) => change({ category })} selectClass={`${field} h-12 text-zinc-900`} inputClass={`${field} h-12 text-zinc-900`} />
                </div>
                <label className={modalLabel}>
                  Concepto
                  <input required className={`${field} h-12 text-zinc-900`} value={draft.tpl.concept} onChange={(e) => change({ concept: e.target.value })} />
                </label>
                <DaySlider aria-label="Día" caption="Día del mes" value={draft.tpl.dueDay} onChange={(dueDay) => change({ dueDay })} />
              </>
            ) : (
              <label className={modalLabel}>
                Fuente
                <input required className={`${field} h-12 text-zinc-900`} value={draft.tpl.source} onChange={(e) => change({ source: e.target.value })} />
              </label>
            )}
            <MoneyField value={draft.tpl.defaultAmount} onChange={(defaultAmount) => change({ defaultAmount })} />
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" className="size-5 accent-primary" checked={draft.tpl.active} onChange={(e) => change({ active: e.target.checked })} />
              Activo: se copia a los meses nuevos
            </label>
            {error && <p role="alert" className="text-sm text-neg">Error: {error}</p>}
            <button type="submit" disabled={busy || !dirty} className={phoneBtn.filled}>Guardar cambios</button>
            <button type="button" disabled={busy} className={`${phoneBtn.pill} text-neg`} onClick={removeTemplate}>Eliminar</button>
          </form>
        )}
      </Sheet>
      {dialog}
    </>
  )
}

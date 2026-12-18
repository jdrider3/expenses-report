import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { api } from '../../api'
import { TemplateSheet, templateName } from './TemplateSheet'

vi.mock('../../api', () => ({ api: { saveIncomeTemplate: vi.fn(), saveFixedTemplate: vi.fn(), deleteFixedTemplate: vi.fn(), deleteIncomeTemplate: vi.fn() } }))

const template = { kind: 'income' as const, tpl: { id: 7, source: 'Salario', defaultAmount: 4_000_000, active: true } }

describe('TemplateSheet', () => {
  it('closes only once the reload is back', async () => {
    let arrive: () => void = () => {}
    const onSaved = vi.fn(() => new Promise<void>((resolve) => { arrive = resolve }))
    const onClose = vi.fn()
    render(<TemplateSheet template={template} onClose={onClose} onSaved={onSaved} />)
    await userEvent.type(screen.getByLabelText('Fuente'), ' 2')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(api.saveIncomeTemplate).toHaveBeenCalledWith({ ...template.tpl, source: 'Salario 2' })
    expect(onClose).not.toHaveBeenCalled()
    arrive()
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('names either kind of template', () => {
    expect(templateName(template)).toBe('Salario')
    expect(templateName({ kind: 'fixed', tpl: { id: 1, category: '', concept: 'Luz', dueDay: 1, defaultAmount: 0, active: true } })).toBe('Luz')
  })
})

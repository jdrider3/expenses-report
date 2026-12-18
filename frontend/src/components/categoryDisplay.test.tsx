import userEvent from '@testing-library/user-event'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { fixed, summary, variable } from '../test/fixtures'
import FixedExpensesTable from './FixedExpensesTable'
import OtherExpensesTable from './OtherExpensesTable'

vi.mock('../api', () => ({ api: { saveFixed: vi.fn(), deleteFixed: vi.fn(), saveVariable: vi.fn(), deleteVariable: vi.fn() } }))

describe('Gastos fijos: categories and compact columns', () => {
  const setup = (rows = [
    fixed({ category: 'Vivienda', concept: 'Arriendo' }),
    fixed({ id: 2, category: 'Salud', concept: 'Plan Complementario' }),
    fixed({ id: 3, category: '', concept: 'Sin clasificar' }),
  ]) => render(<FixedExpensesTable monthId={1} year={2026} month={12} rows={rows} summary={summary()} onChange={() => {}} />)

  it('folds the category into the Concepto cell instead of its own column (keeps the table narrow)', () => {
    setup()
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers).toEqual(['Concepto', 'Fecha', 'Monto', 'Estado', ''])
  })

  it('shows each row with its category label and a colored icon badge', () => {
    setup()
    const rent = screen.getByText('Arriendo').closest('tr') as HTMLElement
    expect(within(rent).getByText('Vivienda')).toBeInTheDocument()
    expect(rent.querySelector('span.rounded-full')).toHaveClass('bg-amber-100')

    const health = screen.getByText('Plan Complementario').closest('tr') as HTMLElement
    expect(health.querySelector('span.rounded-full')).toHaveClass('bg-red-100')
  })

  it('labels rows without a category', () => {
    setup()
    expect(within(screen.getByText('Sin clasificar').closest('tr') as HTMLElement).getByText('Sin categoría')).toBeInTheDocument()
  })

  it('uses icon buttons for row actions', () => {
    setup([fixed()])
    const row = screen.getByText('Arriendo').closest('tr') as HTMLElement
    const button = within(row).getByRole('button', { name: 'Eliminar' })
    expect(button).toHaveAttribute('title', 'Eliminar')
    expect(button.textContent).toBe('')
  })

  // The inline free-text input was replaced by a predefined list in the add dialog (see EntryDialog.test.tsx).
  it('offers predefined categories, plus "Otra…" for free text, in the add dialog', async () => {
    setup([])
    await userEvent.click(screen.getByRole('button', { name: 'Agregar gasto' }))
    const dlg = within(screen.getByRole('dialog', { name: 'Nuevo gasto fijo' }))
    expect(dlg.getByRole('option', { name: 'Vivienda' })).toBeInTheDocument()
    await userEvent.selectOptions(dlg.getByLabelText('Categoría'), 'Otra…')
    expect(dlg.getByLabelText('Otra categoría')).toBeInTheDocument()
  })
})

describe('Gastos del día a día: category tag', () => {
  it('shows a colored badge and the category name in the Categoría column', () => {
    render(
      <OtherExpensesTable
        monthId={1}
        year={2026}
        month={12}
        rows={[variable({ category: 'Comida', concept: 'Mercado' }), variable({ id: 2, category: 'Transporte', concept: 'Gasolina' })]}
        summary={summary()}
        onChange={() => {}}
      />,
    )
    const food = screen.getByText('Mercado').closest('tr') as HTMLElement
    expect(within(food).getByText('Comida')).toBeInTheDocument()
    expect(food.querySelector('span.rounded-full')).toHaveClass('bg-orange-100')
    const car = screen.getByText('Gasolina').closest('tr') as HTMLElement
    expect(car.querySelector('span.rounded-full')).toHaveClass('bg-blue-100')
  })
})

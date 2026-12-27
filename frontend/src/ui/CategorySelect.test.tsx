import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { CATEGORIES } from './categories'
import { CategorySelect } from './CategorySelect'

function Harness({ start, onChange }: { start: string; onChange: (c: string) => void }) {
  const [value, setValue] = useState(start)
  return <CategorySelect value={value} onChange={(c) => { setValue(c); onChange(c) }} selectClass="" inputClass="" />
}

describe('CategorySelect', () => {
  it('lists no category, the categories of the add dialogs, Mercado among them, and Otra…', () => {
    render(<Harness start="" onChange={() => {}} />)
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Sin categoría', ...CATEGORIES, 'Otra…'])
    expect(CATEGORIES).toContain('Mercado')
  })

  it('reports the category picked', async () => {
    const onChange = vi.fn()
    render(<Harness start="Vivienda" onChange={onChange} />)
    expect(screen.getByLabelText('Categoría')).toHaveValue('Vivienda')
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'Mercado')
    expect(onChange).toHaveBeenCalledWith('Mercado')
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'Sin categoría')
    expect(onChange).toHaveBeenLastCalledWith('')
  })

  it('keeps a category typed before, as one more option', () => {
    render(<Harness start="Mascotas" onChange={() => {}} />)
    expect(screen.getByLabelText('Categoría')).toHaveValue('Mascotas')
    expect(screen.getByRole('option', { name: 'Mascotas' })).toBeInTheDocument()
  })

  it('takes free text after Otra…, and goes back to the list', async () => {
    const onChange = vi.fn()
    render(<Harness start="Vivienda" onChange={onChange} />)
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'Otra…')
    expect(onChange).toHaveBeenLastCalledWith('')
    await userEvent.type(screen.getByLabelText('Otra categoría'), 'Mascotas')
    expect(onChange).toHaveBeenLastCalledWith('Mascotas')
    expect(screen.getByLabelText('Categoría')).toHaveValue('Otra…')
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'Salud')
    expect(screen.queryByLabelText('Otra categoría')).not.toBeInTheDocument()
  })
})

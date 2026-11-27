import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { StatusSelect } from './StatusSelect'

const OPTIONS = ['Pendiente', 'Pagado', 'N/A'] as const

describe('StatusSelect', () => {
  it('shows the current value and every option', () => {
    render(<StatusSelect value="Pagado" options={OPTIONS} onChange={() => {}} />)
    expect(screen.getByRole('combobox', { name: 'Estado' })).toHaveValue('Pagado')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([...OPTIONS])
  })

  it('calls onChange with the selected status', async () => {
    const onChange = vi.fn()
    render(<StatusSelect value="Pendiente" options={OPTIONS} onChange={onChange} />)
    await userEvent.selectOptions(screen.getByRole('combobox'), 'Pagado')
    expect(onChange).toHaveBeenCalledWith('Pagado')
  })

  it.each([
    ['Pagado', 'text-ok'],
    ['Pendiente', 'text-warn'],
    ['N/A', 'text-muted'],
  ] as const)('colors %s with %s', (value, cls) => {
    render(<StatusSelect value={value} options={OPTIONS} onChange={() => {}} />)
    expect(screen.getByRole('combobox')).toHaveClass(cls)
  })
})

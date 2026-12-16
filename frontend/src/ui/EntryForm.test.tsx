import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EntryForm } from './EntryForm'

describe('EntryForm', () => {
  it('empties itself after saving when asked to, to add another one', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const onSaved = vi.fn()
    render(<EntryForm nameLabel="Concepto" withCategory withDueDay clearOnSave submitLabel="Agregar" onSubmit={onSubmit} onSaved={onSaved} />)
    await userEvent.type(screen.getByLabelText('Concepto'), 'Gym')
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'Otra…')
    await userEvent.type(screen.getByLabelText('Otra categoría'), 'Salud')
    fireEvent.change(screen.getByLabelText('Día'), { target: { value: '12' } })
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '90000' } })
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }))
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Gym', category: 'Salud', date: '', amount: 90_000, dueDay: 12 })
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText('Concepto')).toHaveValue('')
    expect(screen.getByLabelText('Categoría')).toHaveValue('')
    expect(screen.getByLabelText('Día')).toHaveValue('1')
    expect(screen.getByLabelText('Monto')).toHaveValue('')
  })

  it('keeps what was typed when it is not told to empty itself', async () => {
    render(<EntryForm nameLabel="Fuente" onSubmit={async () => {}} />)
    await userEvent.type(screen.getByLabelText('Fuente'), 'Salario')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByLabelText('Fuente')).toHaveValue('Salario')
  })

  it('keeps what was typed and says so when saving fails', async () => {
    const onSaved = vi.fn()
    render(<EntryForm nameLabel="Fuente" clearOnSave onSubmit={() => Promise.reject(new Error('x'))} onSaved={onSaved} />)
    await userEvent.type(screen.getByLabelText('Fuente'), 'Salario')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar')
    expect(screen.getByLabelText('Fuente')).toHaveValue('Salario')
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('has a Cancelar button only when it is given something to do', async () => {
    const onCancel = vi.fn()
    const { rerender } = render(<EntryForm nameLabel="Fuente" onSubmit={async () => {}} />)
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument()
    rerender(<EntryForm nameLabel="Fuente" onSubmit={async () => {}} onCancel={onCancel} />)
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onCancel).toHaveBeenCalled()
  })
})

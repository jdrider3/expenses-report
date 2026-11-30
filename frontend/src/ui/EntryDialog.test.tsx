import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { moneyValue } from '../test/format'
import { EntryDialog, type EntryValues } from './EntryDialog'

const setup = (over: Partial<Parameters<typeof EntryDialog>[0]> = {}) => {
  const onSubmit = vi.fn<(v: EntryValues) => Promise<void>>().mockResolvedValue(undefined)
  const onClose = vi.fn()
  render(<EntryDialog title="Nuevo gasto fijo" nameLabel="Concepto" withCategory date="2026-12-01" onSubmit={onSubmit} onClose={onClose} {...over} />)
  return { onSubmit, onClose, dlg: within(screen.getByRole('dialog', { name: over.title ?? 'Nuevo gasto fijo' })) }
}

describe('EntryDialog', () => {
  it('names the kind of entry in its header', () => {
    setup({ title: 'Nuevo ingreso', nameLabel: 'Fuente', withCategory: false, date: undefined })
    expect(screen.getByRole('heading', { name: 'Nuevo ingreso' })).toBeInTheDocument()
  })

  it('shows a date picker, a peso amount and a category list', () => {
    const { dlg } = setup()
    expect(dlg.getByLabelText('Fecha')).toHaveAttribute('type', 'date')
    expect(dlg.getByLabelText('Fecha')).toHaveValue('2026-12-01')
    expect(dlg.getByLabelText('Monto')).toHaveValue(moneyValue(0))
    expect(dlg.getByRole('option', { name: 'Vivienda' })).toBeInTheDocument()
    expect(dlg.getByRole('option', { name: 'Servicios Públicos' })).toBeInTheDocument()
  })

  it('omits the date and category when the entry has none', () => {
    const { dlg } = setup({ withCategory: false, date: undefined, nameLabel: 'Fuente' })
    expect(dlg.getByLabelText('Fuente')).toBeInTheDocument()
    expect(dlg.queryByLabelText('Fecha')).not.toBeInTheDocument()
    expect(dlg.queryByLabelText('Categoría')).not.toBeInTheDocument()
  })

  it('submits the typed values with a predefined category', async () => {
    const { dlg, onSubmit, onClose } = setup()
    await userEvent.selectOptions(dlg.getByLabelText('Categoría'), 'Salud')
    fireEvent.change(dlg.getByLabelText('Concepto'), { target: { value: 'Plan Complementario' } })
    fireEvent.change(dlg.getByLabelText('Fecha'), { target: { value: '2026-12-09' } })
    fireEvent.change(dlg.getByLabelText('Monto'), { target: { value: '720000' } })
    await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }))

    expect(onSubmit).toHaveBeenCalledWith({ name: 'Plan Complementario', category: 'Salud', date: '2026-12-09', amount: 720_000 })
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('lets the user type another category via "Otra…"', async () => {
    const { dlg, onSubmit } = setup()
    await userEvent.selectOptions(dlg.getByLabelText('Categoría'), 'Otra…')
    fireEvent.change(dlg.getByLabelText('Otra categoría'), { target: { value: 'Mascotas' } })
    fireEvent.change(dlg.getByLabelText('Concepto'), { target: { value: 'Veterinario' } })
    await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ category: 'Mascotas' }))
  })

  it('requires a name', async () => {
    const { dlg, onSubmit } = setup()
    await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }))
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('closes without submitting on Cancelar', async () => {
    const { dlg, onSubmit, onClose } = setup()
    await userEvent.click(dlg.getByRole('button', { name: 'Cancelar' }))
    expect(onClose).toHaveBeenCalled()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('stays open and shows the error when saving fails', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('boom'))
    const { dlg, onClose } = setup({ onSubmit })
    fireEvent.change(dlg.getByLabelText('Concepto'), { target: { value: 'X' } })
    await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }))
    expect(await dlg.findByRole('alert')).toHaveTextContent('No se pudo guardar')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('disables Guardar while the request is in flight', async () => {
    let finish!: () => void
    const onSubmit = vi.fn(() => new Promise<void>((r) => { finish = r }))
    const { dlg } = setup({ onSubmit })
    fireEvent.change(dlg.getByLabelText('Concepto'), { target: { value: 'X' } })
    await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }))
    expect(dlg.getByRole('button', { name: 'Guardar' })).toBeDisabled()
    finish()
    await waitFor(() => expect(dlg.getByRole('button', { name: 'Guardar' })).toBeEnabled())
  })

  it('focuses the amount field when its visible label is clicked', async () => {
    const { dlg } = setup()
    await userEvent.click(dlg.getByText('Monto'))
    expect(dlg.getByLabelText('Monto')).toHaveFocus()
  })

  it('rejects a whitespace-only name and trims the one it sends', async () => {
    const { dlg, onSubmit } = setup()
    fireEvent.change(dlg.getByLabelText('Concepto'), { target: { value: '   ' } })
    await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(await dlg.findByRole('alert')).toHaveTextContent('Concepto')

    fireEvent.change(dlg.getByLabelText('Concepto'), { target: { value: '  Cine ' } })
    await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: 'Cine' }))
  })

  it('closes on Escape when idle', () => {
    const { onClose } = setup()
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(onClose).toHaveBeenCalled()
  })

  it('ignores Escape while a save is in flight', async () => {
    let finish!: () => void
    const onSubmit = vi.fn(() => new Promise<void>((r) => { finish = r }))
    const { dlg, onClose } = setup({ onSubmit })
    fireEvent.change(dlg.getByLabelText('Concepto'), { target: { value: 'X' } })
    await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }))
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(onClose).not.toHaveBeenCalled()
    finish()
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('shows the reason the server gave when saving fails', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('monto inválido'))
    const { dlg } = setup({ onSubmit })
    fireEvent.change(dlg.getByLabelText('Concepto'), { target: { value: 'X' } })
    await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }))
    expect(await dlg.findByRole('alert')).toHaveTextContent('monto inválido')
  })
})

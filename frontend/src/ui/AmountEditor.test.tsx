import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { money, moneyValue } from '../test/format'
import { AmountEditor } from './AmountEditor'
import { ReadOnlyContext } from './readOnly'

const WARNING = 'Cambiarlo afecta el saldo.'
const setup = (value: number, onSave = vi.fn().mockResolvedValue(undefined)) => {
  render(<AmountEditor label="meta" value={value} onSave={onSave} warning={WARNING} />)
  return onSave
}
const unlock = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Desbloquear meta' }))
  await userEvent.click(screen.getByRole('button', { name: 'Desbloquear' }))
}

describe('AmountEditor', () => {
  it('starts locked once it has a value: text with a padlock, nothing to type in', () => {
    setup(1_000)
    expect(screen.getByText(money(1_000))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desbloquear meta' })).toBeInTheDocument()
    expect(screen.queryByLabelText('meta')).not.toBeInTheDocument()
  })

  it('can show another amount than the one it edits while locked', async () => {
    render(<AmountEditor label="meta" value={1_000} display={400} onSave={vi.fn()} warning={WARNING} />)
    expect(screen.getByText(money(400))).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Desbloquear meta' }))
    await userEvent.click(screen.getByRole('button', { name: 'Desbloquear' }))
    expect(screen.getByLabelText('meta')).toHaveValue(moneyValue(1_000))
  })

  it('asks before unlocking, saying what changing it affects, and stays locked if you cancel', async () => {
    setup(1_000)
    await userEvent.click(screen.getByRole('button', { name: 'Desbloquear meta' }))
    expect(screen.getByRole('heading', { name: 'Cambiar meta' })).toBeInTheDocument()
    expect(screen.getByText(WARNING)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByLabelText('meta')).not.toBeInTheDocument()
  })

  it('unlocks after confirming, and offers to save only once the amount changes', async () => {
    const onSave = setup(1_000)
    await unlock()
    const input = screen.getByLabelText('meta')
    expect(input).toHaveValue(moneyValue(1_000))
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()
    await userEvent.clear(input)
    await userEvent.type(input, '2500')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(onSave).toHaveBeenCalledWith(2_500)
  })

  it('locks again, discarding what was typed', async () => {
    setup(1_000)
    await unlock()
    await userEvent.type(screen.getByLabelText('meta'), '0')
    await userEvent.click(screen.getByRole('button', { name: 'Bloquear meta' }))
    expect(screen.getByText(money(1_000))).toBeInTheDocument()
    await unlock()
    expect(screen.getByLabelText('meta')).toHaveValue(moneyValue(1_000))
  })

  it('stops offering to save when the amount goes back to the saved one', async () => {
    setup(1_000)
    await unlock()
    await userEvent.type(screen.getByLabelText('meta'), '0')
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('meta'))
    await userEvent.type(screen.getByLabelText('meta'), '1000')
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()
  })

  it('starts open when there is no value yet, with no padlock to lock again', async () => {
    const onSave = setup(0)
    expect(screen.queryByRole('button', { name: 'Desbloquear meta' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Bloquear meta' })).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('meta'), '700')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(onSave).toHaveBeenCalledWith(700)
  })

  it('only shows the amount when the board is shared for viewing', () => {
    render(<ReadOnlyContext.Provider value><AmountEditor label="meta" value={1_000} onSave={vi.fn()} warning={WARNING} /></ReadOnlyContext.Provider>)
    expect(screen.getByText(money(1_000))).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

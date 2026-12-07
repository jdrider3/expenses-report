import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { debt } from '../test/fixtures'
import { ENTITIES } from '../ui/entities'
import { DebtDialog } from './DebtDialog'

const setup = (initial?: ReturnType<typeof debt>) => {
  const onSubmit = vi.fn().mockResolvedValue(undefined)
  const onClose = vi.fn()
  render(<DebtDialog title="Nueva deuda" initial={initial} onSubmit={onSubmit} onClose={onClose} />)
  return { onSubmit, onClose }
}
const entity = () => screen.getByLabelText('Entidad (opcional)')

describe('DebtDialog entity field', () => {
  it('suggests the listed entities', () => {
    setup()
    expect(entity()).toHaveAttribute('list', 'debt-entities')
    const options = [...document.querySelectorAll('#debt-entities option')].map((o) => o.getAttribute('value'))
    expect(options).toEqual(ENTITIES.map((e) => e.name))
  })

  it('shows the badge of what is typed, and none while empty', async () => {
    setup()
    expect(screen.queryByTestId('entity-badge')).not.toBeInTheDocument()
    await userEvent.type(entity(), 'Davivienda')
    expect(screen.getByTestId('entity-badge')).toHaveTextContent('DV')
  })

  it('keeps an entity outside the list and sends it', async () => {
    const { onSubmit, onClose } = setup()
    await userEvent.type(screen.getByLabelText('Nombre'), 'Préstamo')
    await userEvent.type(entity(), 'Cooperativa La Esperanza')
    fireEvent.change(screen.getByLabelText('Tasa de interés (%)'), { target: { value: '0' } })
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: 'Préstamo', entity: 'Cooperativa La Esperanza' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('shows the saved entity when editing', () => {
    setup(debt({ entity: 'Nu' }))
    expect(entity()).toHaveValue('Nu')
    expect(screen.getByTestId('entity-badge')).toHaveTextContent('Nu')
  })
})

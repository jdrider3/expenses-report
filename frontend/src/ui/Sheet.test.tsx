import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Sheet } from './Sheet'

describe('Sheet', () => {
  it('is a titled dialog closed only by its button or Esc', async () => {
    const onClose = vi.fn()
    render(<Sheet title="Detalle" onClose={onClose}><p>contenido</p></Sheet>)
    const dialog = screen.getByRole('dialog', { name: 'Detalle' })
    await userEvent.click(dialog)
    expect(onClose).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

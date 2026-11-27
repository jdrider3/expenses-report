import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { useConfirm } from './useConfirm'

function Harness() {
  const { ask, dialog } = useConfirm()
  const [answer, setAnswer] = useState('none')
  return (
    <>
      <button type="button" onClick={async () => setAnswer((await ask('¿Eliminar abril 2026?')) ? 'yes' : 'no')}>open</button>
      <output>{answer}</output>
      {dialog}
    </>
  )
}

describe('useConfirm', () => {
  it('renders nothing until a question is asked', () => {
    render(<Harness />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the message and resolves true on Eliminar', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByText('open'))
    expect(screen.getByRole('dialog', { name: 'Confirmar eliminación' })).toBeInTheDocument()
    expect(screen.getByText('¿Eliminar abril 2026?')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Eliminar' }))
    expect(await screen.findByText('yes')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('resolves false on Cancelar', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByText('open'))
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('no')).toBeInTheDocument()
  })

  it('resolves false when dismissed with Escape (cancel event)', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByText('open'))
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(await screen.findByText('no')).toBeInTheDocument()
  })
})

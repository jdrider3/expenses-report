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

describe('useConfirm with its own wording', () => {
  function Custom() {
    const { ask, dialog } = useConfirm()
    const [answer, setAnswer] = useState('none')
    return (
      <>
        <button type="button" onClick={async () => setAnswer((await ask('Ana no podrá iniciar sesión.', { title: 'Desactivar usuario', confirmLabel: 'Desactivar' })) ? 'yes' : 'no')}>open</button>
        <output>{answer}</output>
        {dialog}
      </>
    )
  }

  it('uses the given title and button, and still resolves true or false', async () => {
    render(<Custom />)
    await userEvent.click(screen.getByText('open'))
    expect(screen.getByRole('dialog', { name: 'Desactivar usuario' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Eliminar' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Desactivar' }))
    expect(screen.getByRole('status')).toHaveTextContent('yes')
  })

  it('falls back to the deletion wording when none is given', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByText('open'))
    expect(screen.getByRole('button', { name: 'Eliminar' })).toBeInTheDocument()
  })
})

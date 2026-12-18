import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState } from 'react'
import { describe, expect, it } from 'vitest'
import { useDismiss } from './useDismiss'

function Menu() {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useDismiss(open, root, button, () => setOpen(false))
  return (
    <>
      <div ref={root}>
        <button ref={button} type="button" onClick={() => setOpen(true)}>abrir</button>
        {open && <button type="button">dentro</button>}
      </div>
      <p>fuera</p>
    </>
  )
}

describe('useDismiss', () => {
  it('stays open for a press inside and closes for one outside', async () => {
    render(<Menu />)
    await userEvent.click(screen.getByRole('button', { name: 'abrir' }))
    await userEvent.click(screen.getByRole('button', { name: 'dentro' }))
    expect(screen.getByRole('button', { name: 'dentro' })).toBeInTheDocument()
    await userEvent.click(screen.getByText('fuera'))
    expect(screen.queryByRole('button', { name: 'dentro' })).not.toBeInTheDocument()
  })

  it('closes on Escape and gives the focus back', async () => {
    render(<Menu />)
    const opener = screen.getByRole('button', { name: 'abrir' })
    await userEvent.click(opener)
    screen.getByRole('button', { name: 'dentro' }).focus()
    await userEvent.keyboard('a{Escape}')
    expect(screen.queryByRole('button', { name: 'dentro' })).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })
})

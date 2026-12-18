import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { summary } from '../../test/fixtures'
import { SavingsTab } from './SavingsTab'

describe('SavingsTab', () => {
  it('offers changes only when it can make them', async () => {
    const { rerender } = render(<SavingsTab s={summary()} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    rerender(<SavingsTab s={summary()} onChange={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar meta' }))
    expect(screen.getByRole('dialog', { name: 'Meta de ahorro' })).toBeInTheDocument()
  })

  it('says how much is missing for the goal', () => {
    render(<SavingsTab s={summary({ metaAhorro: 500_000, ahorroPosible: 200_000 })} />)
    expect(screen.getByText(/Te faltan/)).toBeInTheDocument()
  })
})

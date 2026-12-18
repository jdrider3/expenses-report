import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StatusChip } from './StatusChip'

describe('StatusChip', () => {
  it.each(['Pendiente', 'Pagado', 'Recibido', 'N/A'] as const)('writes %s as a label', (status) => {
    render(<StatusChip status={status} />)
    expect(screen.getByText(status)).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

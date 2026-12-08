import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { BoardIcon } from '../api'
import { BoardGlyph, IconPicker } from './boardIcons'

describe('board icons', () => {
  it('offers every icon by name and reports the one picked', async () => {
    const onChange = vi.fn()
    render(<IconPicker value="personal" onChange={onChange} />)
    expect(screen.getAllByRole('radio')).toHaveLength(8)
    expect(screen.getByRole('radio', { name: 'Personal' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'Casa' }))
    expect(onChange).toHaveBeenCalledWith('home')
  })

  it('draws the default for an icon it does not know', () => {
    const { container } = render(<BoardGlyph icon={'rocket' as BoardIcon} />)
    expect(container.querySelector('svg')).toBeInTheDocument()
  })
})

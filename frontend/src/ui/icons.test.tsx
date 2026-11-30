import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Icon, IconButton, PATHS } from './icons'

describe('Icon', () => {
  it('draws the given path and is hidden from assistive tech', () => {
    const { container } = render(<Icon d={PATHS.check} className="size-4" />)
    const svg = container.querySelector('svg') as SVGElement
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveClass('size-4')
    expect(svg.querySelector('path')).toHaveAttribute('d', PATHS.check)
  })

  it('has a default size', () => {
    const { container } = render(<Icon d={PATHS.trash} />)
    expect(container.querySelector('svg')).toHaveClass('size-5')
  })
})

describe('IconButton', () => {
  it('is named by its label and shows it as a tooltip', () => {
    render(<IconButton label="Eliminar" d={PATHS.trash} tone="danger" onClick={() => {}} />)
    const button = screen.getByRole('button', { name: 'Eliminar' })
    expect(button).toHaveAttribute('title', 'Eliminar')
    expect(button).toHaveAttribute('type', 'button')
  })

  it('calls onClick', async () => {
    const onClick = vi.fn()
    render(<IconButton label="Guardar" d={PATHS.check} tone="primary" onClick={onClick} />)
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['danger', 'text-neg'],
    ['primary', 'text-primary'],
  ] as const)('uses the %s color', (tone, cls) => {
    render(<IconButton label="x" d={PATHS.check} tone={tone} onClick={() => {}} />)
    expect(screen.getByRole('button')).toHaveClass(cls)
  })
})

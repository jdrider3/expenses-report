import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EntityBadge } from './EntityBadge'

const badge = () => screen.getByTestId('entity-badge')

describe('EntityBadge', () => {
  it('shows a listed entity with its initials and brand colors', () => {
    render(<EntityBadge name="bancolombia" />)
    expect(badge()).toHaveTextContent('BC')
    expect(badge()).toHaveStyle({ backgroundColor: '#fdda24', color: '#2c2a29' })
    expect(badge()).toHaveAttribute('aria-hidden', 'true')
  })

  it('uses initials and a stable neutral tone for an unlisted entity', () => {
    const { unmount } = render(<EntityBadge name="Cooperativa La Esperanza" />)
    expect(badge()).toHaveTextContent('CE')
    expect(badge().getAttribute('style')).toBeNull()
    const tone = badge().className
    unmount()
    render(<EntityBadge name="Cooperativa La Esperanza" />)
    expect(badge().className).toBe(tone)
  })

  it('fits four letters and grows in the medium size', () => {
    render(<EntityBadge name="BBVA" size="md" />)
    expect(badge()).toHaveTextContent('BBVA')
    expect(badge()).toHaveClass('size-9', 'text-[10px]')
  })

  it('renders nothing for an empty name', () => {
    const { container } = render(<EntityBadge name="  " />)
    expect(container).toBeEmptyDOMElement()
  })
})

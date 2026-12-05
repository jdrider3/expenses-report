import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CategoryTag, ConceptCell, DebtBadge, categoryStyle } from './category'

describe('categoryStyle', () => {
  it.each([
    ['Ahorro e Inversión', 'emerald'],
    ['Aportes Personales (quincenal)', 'violet'],
    ['Vivienda', 'amber'],
    ['Telecomunicaciones', 'sky'],
    ['Deudas y Financiación', 'rose'],
    ['Servicios Públicos', 'yellow'],
    ['Salud', 'red'],
    ['Comida', 'orange'],
    ['Transporte', 'blue'],
    ['Compras', 'fuchsia'],
  ])('maps %s to the %s color', (category, color) => {
    expect(categoryStyle(category).badge).toContain(`bg-${color}-100`)
  })

  it('gives each known family its own icon', () => {
    const names = ['Ahorro', 'Aportes', 'Vivienda', 'Telecomunicaciones', 'Deudas', 'Servicios', 'Salud', 'Comida', 'Transporte', 'Compras']
    const icons = new Set(names.map((n) => categoryStyle(n).icon))
    expect(icons.size).toBe(names.length)
  })

  it('ignores case, accents and surrounding spaces', () => {
    expect(categoryStyle('  SERVICIOS PÚBLICOS ')).toEqual(categoryStyle('servicios publicos'))
    expect(categoryStyle('financiación')).toEqual(categoryStyle('FINANCIACION'))
  })

  it('uses the neutral tag style for an empty category', () => {
    const empty = categoryStyle('')
    expect(empty.badge).toContain('slate')
    expect(categoryStyle('   ')).toEqual(empty)
  })

  it('gives unknown categories the generic icon and a stable color', () => {
    const tag = categoryStyle('Mascotas').icon
    expect(categoryStyle('Viajes').icon).toBe(tag)
    expect(categoryStyle('Mascotas')).toEqual(categoryStyle('Mascotas'))
    expect(categoryStyle('Mascotas').badge).toMatch(/^bg-(teal|slate|blue|fuchsia)-100 /)
  })
})

describe('ConceptCell', () => {
  it('shows the concept with its category underneath', () => {
    render(<ConceptCell concept="Arriendo" category="Vivienda" />)
    expect(screen.getByText('Arriendo')).toBeInTheDocument()
    expect(screen.getByText('Vivienda')).toBeInTheDocument()
  })

  it('falls back to "Sin categoría" when there is none', () => {
    render(<ConceptCell concept="Algo" category="" />)
    expect(screen.getByText('Sin categoría')).toBeInTheDocument()
  })

  it('renders a colored icon badge hidden from screen readers', () => {
    const { container } = render(<ConceptCell concept="Arriendo" category="Vivienda" />)
    const badge = container.querySelector('span.rounded-full') as HTMLElement
    expect(badge).toHaveClass('bg-amber-100')
    expect(badge.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('CategoryTag', () => {
  it('shows the category name with its badge', () => {
    const { container } = render(<CategoryTag category="Comida" />)
    expect(screen.getByText('Comida')).toBeInTheDocument()
    expect(container.querySelector('span.rounded-full')).toHaveClass('bg-orange-100')
  })

  it('falls back to "Sin categoría"', () => {
    render(<CategoryTag category="" />)
    expect(screen.getByText('Sin categoría')).toBeInTheDocument()
  })
})

describe('DebtBadge', () => {
  const path = (container: HTMLElement) => container.querySelector('path')?.getAttribute('d')

  it('uses the icon the name suggests', () => {
    const { container } = render(<DebtBadge name="Carro" />)
    expect(path(container)).toBe(categoryStyle('carro').icon)
    expect(container.firstChild).toHaveClass(categoryStyle('carro').badge)
  })

  it('falls back to the debt icon for an unknown name', () => {
    const { container } = render(<DebtBadge name="Nevera" />)
    expect(path(container)).toBe(categoryStyle('deuda').icon)
    expect(container.firstChild).toHaveClass(categoryStyle('deuda').badge)
  })
})

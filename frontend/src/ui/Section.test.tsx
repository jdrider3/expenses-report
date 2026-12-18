import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Section, TableWrap, Th } from './Section'

describe('Section', () => {
  it('paints the total with the colour it is given', () => {
    render(<Section title="Meta" total="80%" flow="save" totalColor="rgb(1, 2, 3)"><p>contenido</p></Section>)
    expect(screen.getByText('80%')).toHaveStyle({ backgroundColor: 'rgb(1, 2, 3)' })
    expect(screen.getByText('80%')).not.toHaveClass('bg-save')
  })

  it('keeps the total blue when it is not an amount of the flow', () => {
    render(<Section title="Gastos" total="Disponible $ 5" flow="out" neutralTotal><p>contenido</p></Section>)
    expect(screen.getByText('Disponible $ 5')).toHaveClass('bg-primary')
    expect(screen.getByText('Disponible $ 5')).not.toHaveClass('bg-neg')
    expect(screen.getByRole('heading', { name: 'Gastos' })).toHaveClass('text-neg')
  })

  it.each([
    ['in', '▲', 'text-ok', 'bg-ok'],
    ['out', '▼', 'text-neg', 'bg-neg'],
    ['save', '→', 'text-save', 'bg-save'],
  ] as const)('marks money that goes %s with a sign and a colour', (flow, glyph, text, fill) => {
    render(<Section title="Gastos" total="$ 5" flow={flow}><p>contenido</p></Section>)
    const section = screen.getByRole('region', { name: 'Gastos' })
    expect(screen.getByRole('heading', { name: 'Gastos' })).toHaveClass(text)
    expect(screen.getByRole('heading')).toHaveTextContent(glyph)
    expect(screen.getByText('$ 5')).toHaveClass(fill)
    expect(section).toBeInTheDocument()
  })

  it('renders the title, total chip and children', () => {
    render(<Section title="Ingresos" total="$ 100"><p>contenido</p></Section>)
    expect(screen.getByRole('heading', { name: 'Ingresos' })).toBeInTheDocument()
    expect(screen.getByText('$ 100')).toBeInTheDocument()
    expect(screen.getByText('contenido')).toBeInTheDocument()
  })

  it('omits the chip when there is no total', () => {
    render(<Section title="Fuentes">x</Section>)
    expect(screen.getByRole('heading', { name: 'Fuentes' }).parentElement?.children).toHaveLength(1)
  })

  it('applies the extra className to the card', () => {
    render(<Section title="Gastos del día a día" className="lg:col-span-12">x</Section>)
    expect(screen.getByRole('region', { name: 'Gastos del día a día' })).toHaveClass('lg:col-span-12')
  })
})

describe('Th', () => {
  const header = (right?: boolean) => {
    render(<table><thead><tr><Th right={right}>Monto</Th></tr></thead></table>)
    return screen.getByRole('columnheader', { name: 'Monto' })
  }

  it('aligns left by default', () => expect(header()).toHaveClass('text-left'))
  it('aligns right when asked', () => expect(header(true)).toHaveClass('text-right'))
})

describe('TableWrap', () => {
  it('makes wide tables horizontally scrollable', () => {
    render(<TableWrap><span>t</span></TableWrap>)
    expect(screen.getByText('t').parentElement).toHaveClass('overflow-x-auto')
  })
})

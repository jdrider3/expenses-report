import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { debt } from '../test/fixtures'
import { groupByEntity } from '../ui/entities'
import { EntityPanel } from './EntityPanel'

const setup = (debts: ReturnType<typeof debt>[]) =>
  render(<MemoryRouter><EntityPanel group={groupByEntity(debts)[0]} /></MemoryRouter>)

describe('EntityPanel', () => {
  it('names the entity once and holds a card per debt', () => {
    setup([debt({ id: 1, name: 'Carro', entity: 'Colpatria' }), debt({ id: 2, name: 'Tarjeta', entity: 'Scotiabank Colpatria' })])
    const panel = screen.getByRole('region', { name: 'Scotiabank Colpatria' })
    expect(within(panel).getByRole('heading', { name: 'Scotiabank Colpatria' })).toBeInTheDocument()
    expect(within(panel).getByText('2 deudas')).toBeInTheDocument()
    expect(within(panel).getAllByRole('listitem')).toHaveLength(2)
    expect(within(panel).getByRole('link', { name: 'Tarjeta' })).toHaveAttribute('href', '/deudas/2')
    // The cards leave the entity to the header: a single badge, the panel's.
    expect(within(panel).getAllByTestId('entity-badge')).toHaveLength(1)
    expect(within(panel).queryByText('Colpatria')).not.toBeInTheDocument()
  })

  it('gathers the debts without entity under "Sin entidad"', () => {
    setup([debt({ entity: '' })])
    expect(screen.getByRole('heading', { name: 'Sin entidad' })).toBeInTheDocument()
    expect(screen.getByText('1 deuda')).toBeInTheDocument()
    expect(screen.queryByTestId('entity-badge')).not.toBeInTheDocument()
  })
})

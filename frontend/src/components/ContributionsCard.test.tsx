import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { contribution, summary } from '../test/fixtures'
import { money as formatCOP } from '../test/format'
import ContributionsCard from './ContributionsCard'

vi.mock('../api', () => ({ api: { updateContribution: vi.fn() } }))

const onChange = vi.fn()
const contributions = [contribution(), contribution({ id: 2, quincena: 2, amount: 1_650_000 })]
const setup = () => render(<ContributionsCard contributions={contributions} summary={summary()} onChange={onChange} />)
const rowOf = (label: string) => screen.getByText(label).closest('tr') as HTMLElement

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.updateContribution).mockResolvedValue(undefined as never)
})

describe('ContributionsCard', () => {
  it('shows both quincenas and the fund budget from the summary', () => {
    setup()
    expect(screen.getByText('Aporte Quincena 1')).toBeInTheDocument()
    expect(screen.getByText('Aporte Quincena 2')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Aportes quincenales (Fondo común)' })).toHaveTextContent(formatCOP(3_300_000))
  })

  it('shows Guardar only when the amount changed', () => {
    setup()
    const row = rowOf('Aporte Quincena 1')
    expect(within(row).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()
    fireEvent.change(within(row).getByLabelText('Monto'), { target: { value: '1700000' } })
    expect(within(row).getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
  })

  it('saves the edited contribution by id', async () => {
    setup()
    const row = rowOf('Aporte Quincena 2')
    fireEvent.change(within(row).getByLabelText('Monto'), { target: { value: '2000000' } })
    await userEvent.click(within(row).getByRole('button', { name: 'Guardar' }))
    expect(api.updateContribution).toHaveBeenCalledWith(2, 2_000_000)
    await waitFor(() => expect(onChange).toHaveBeenCalled())
  })
})

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Coachmark } from './Coachmark'

const props = { step: 1, target: 'fijos' as const, title: 'Tus gastos fijos', onSkip: () => {} }

describe('Coachmark', () => {
  it('lights up the page section it points at, and puts it back when it goes', () => {
    const { unmount } = render(<><section data-tour="fijos">Gastos</section><section data-tour="otra">Otra</section><Coachmark {...props} /></>)
    const target = screen.getByText('Gastos')
    expect(target).toHaveClass('z-[60]', 'ring-primary')
    expect(screen.getByText('Otra')).not.toHaveClass('z-[60]')
    unmount()
    expect(target).not.toHaveClass('z-[60]')
  })

  it('finds a section that appears after the guide, once the page has loaded', async () => {
    render(<Coachmark {...props} />)
    const late = document.createElement('section')
    late.dataset.tour = 'fijos'
    document.body.append(late)
    await vi.waitFor(() => expect(late).toHaveClass('z-[60]'))
    late.remove()
  })

  it('says where the person is and puts the focus on the title', () => {
    render(<Coachmark {...props} />)
    expect(screen.getByText('Paso 2 de 6')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Tus gastos fijos' })).toHaveFocus()
  })

  it('offers only the buttons it is given', () => {
    render(<Coachmark {...props} />)
    expect(screen.getByRole('button', { name: 'Saltar guía' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Siguiente' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Atrás' })).not.toBeInTheDocument()
  })

  it('calls back for each button, and explains a blocked Siguiente', async () => {
    const onNext = vi.fn(), onBack = vi.fn(), onSkip = vi.fn()
    const { rerender } = render(<Coachmark {...props} onNext={onNext} onBack={onBack} onSkip={onSkip} nextDisabled nextHint="Agrega uno." />)
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled()
    expect(screen.getByText('Agrega uno.')).toBeInTheDocument()
    rerender(<Coachmark {...props} onNext={onNext} onBack={onBack} onSkip={onSkip} nextHint="Agrega uno." />)
    expect(screen.queryByText('Agrega uno.')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    await userEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar guía' }))
    expect([onNext, onBack, onSkip].map((f) => f.mock.calls.length)).toEqual([1, 1, 1])
  })
})

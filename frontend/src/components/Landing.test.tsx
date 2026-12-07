import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Landing from './Landing'

const scrollTo = vi.fn()

const setup = () => render(<Landing signIn={<button type="button">Entrar de prueba</button>} />)
// jsdom does not scroll: put the window where the browser would and tell the page.
const scrollToPanel = (i: number) => act(() => {
  vi.stubGlobal('scrollY', i * window.innerHeight)
  fireEvent.scroll(window)
})
// Inert panels are still in the tree, so ask which section is the reachable one.
const showing = (container: HTMLElement) =>
  [...container.querySelectorAll('section')].filter((s) => !s.hasAttribute('inert')).map((s) => s.getAttribute('aria-label'))

beforeEach(() => {
  scrollTo.mockClear()
  vi.stubGlobal('scrollTo', scrollTo)
})
afterEach(() => vi.unstubAllGlobals())

describe('Landing', () => {
  it('opens at the top, with the headline and the sign-in it was given', () => {
    const { container } = setup()
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Conoce cuánto te queda cada mes')
    expect(screen.getByRole('button', { name: 'Entrar de prueba' })).toBeInTheDocument()
    expect(showing(container)).toEqual(['Inicio'])
    expect(screen.queryByRole('button', { name: 'Iniciar sesión' })).not.toBeInTheDocument()
  })

  it('shows one panel at a time as the window scrolls', () => {
    const { container } = setup()
    scrollToPanel(1)
    expect(showing(container)).toEqual(['Tu saldo del mes, de un vistazo'])
    expect(screen.getByRole('button', { name: 'Tu saldo del mes, de un vistazo' })).toHaveAttribute('aria-current', 'step')
    scrollToPanel(99)
    expect(showing(container)).toEqual(['La amortización, cuota por cuota'])
  })

  it('presents the debts grouped by entity and then the amortization table', () => {
    setup()
    const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(titles.slice(-2)).toEqual(['Todas tus deudas, organizadas por entidad', 'La amortización, cuota por cuota'])
  })

  it('offers a narrower picture of each screen to phones', () => {
    const { container } = setup()
    const pictures = [...container.querySelectorAll('picture')]
    expect(pictures).toHaveLength(7)
    for (const picture of pictures) {
      const source = picture.querySelector('source')
      expect(source).toHaveAttribute('media', '(max-width: 640px)')
      expect(source?.getAttribute('srcset')).not.toBe(within(picture as HTMLElement).getByRole('img', { hidden: true }).getAttribute('src'))
    }
  })

  it('jumps to a panel from the dots and back to the sign-in', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Registra un gasto en segundos' }))
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 4 * window.innerHeight, behavior: 'smooth' })
    await userEvent.click(screen.getByRole('button', { name: /Descubre cómo funciona/ }))
    expect(scrollTo).toHaveBeenLastCalledWith({ top: window.innerHeight, behavior: 'smooth' })
    scrollToPanel(3)
    await userEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'smooth' })
  })

  it('does not animate for people who ask for less motion', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Cierra el mes y ahorra' }))
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 5 * window.innerHeight, behavior: 'auto' })
  })

  it('snaps the window to panels only while it is on screen', () => {
    const { unmount } = setup()
    expect(document.documentElement.style.scrollSnapType).toBe('y mandatory')
    unmount()
    expect(document.documentElement.style.scrollSnapType).toBe('')
  })
})

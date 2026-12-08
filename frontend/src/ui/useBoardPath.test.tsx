import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { useBoardPath } from './useBoardPath'

const at = (path: string) =>
  renderHook(useBoardPath, { wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter> }).result.current

describe('useBoardPath', () => {
  it('keeps links inside the board in the address', () => {
    const to = at('/tableros/4/meses/2')
    expect(to('/')).toBe('/tableros/4')
    expect(to('/deudas/7')).toBe('/tableros/4/deudas/7')
  })

  it('leaves the path alone outside a board', () => {
    expect(at('/usuarios')('/deudas')).toBe('/deudas')
  })
})

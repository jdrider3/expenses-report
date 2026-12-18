import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { stubScreen } from '../test/screen'
import { useIsPhone } from './useIsPhone'

afterEach(() => vi.unstubAllGlobals())

describe('useIsPhone', () => {
  it('is false where the browser cannot tell', () => {
    expect(renderHook(() => useIsPhone()).result.current).toBe(false)
  })

  it('follows the width of the screen as it changes', () => {
    const screen = stubScreen(true)
    const { result, unmount } = renderHook(() => useIsPhone())
    expect(result.current).toBe(true)
    act(() => screen.set(false))
    expect(result.current).toBe(false)
    unmount()
    expect(screen.listeners()).toBe(0)
  })
})

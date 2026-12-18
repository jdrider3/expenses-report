import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { stubScreen } from '../test/screen'
import { useHoldLayout, useIsPhone, useLayoutIsPhone } from './useIsPhone'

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

describe('useLayoutIsPhone', () => {
  it('waits to follow the screen until the last hold is gone', () => {
    const screen = stubScreen(true)
    const layout = renderHook(() => useLayoutIsPhone())
    const first = renderHook(() => useHoldLayout())
    const second = renderHook(({ active }) => useHoldLayout(active), { initialProps: { active: true } })

    act(() => screen.set(false))
    expect(layout.result.current).toBe(true)
    act(() => first.unmount())
    expect(layout.result.current).toBe(true)
    act(() => second.rerender({ active: false }))
    expect(layout.result.current).toBe(false)
  })

  it('leaves useIsPhone following the screen', () => {
    const screen = stubScreen(true)
    const { result } = renderHook(() => useIsPhone())
    renderHook(() => useHoldLayout())
    act(() => screen.set(false))
    expect(result.current).toBe(false)
  })
})

import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useBusy } from './useBusy'

describe('useBusy', () => {
  it('is busy only while the wrapped function is running', async () => {
    const { result } = renderHook(() => useBusy())
    expect(result.current[0]).toBe(false)

    let finish!: () => void
    let pending!: Promise<void>
    act(() => {
      pending = result.current[1](() => new Promise<void>((r) => { finish = r }))
    })
    expect(result.current[0]).toBe(true)

    await act(async () => { finish(); await pending })
    expect(result.current[0]).toBe(false)
  })

  it('clears busy and rethrows when the function fails', async () => {
    const { result } = renderHook(() => useBusy())
    await act(async () => {
      await expect(result.current[1](async () => { throw new Error('boom') })).rejects.toThrow('boom')
    })
    expect(result.current[0]).toBe(false)
  })
})

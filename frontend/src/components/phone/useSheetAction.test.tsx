import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useSheetAction } from './useSheetAction'

describe('useSheetAction', () => {
  it('closes after a write that worked', async () => {
    const onClose = vi.fn()
    const { result } = renderHook(() => useSheetAction(onClose))
    await act(async () => { await result.current.attempt(async () => {}) })
    expect(onClose).toHaveBeenCalled()
  })

  it('stays open and keeps the reason of one that failed', async () => {
    const onClose = vi.fn()
    const { result } = renderHook(() => useSheetAction(onClose))
    await act(async () => { await result.current.attempt(() => Promise.reject(new Error('sin red'))) })
    expect(onClose).not.toHaveBeenCalled()
    expect(result.current.error).toBe('sin red')
  })
})

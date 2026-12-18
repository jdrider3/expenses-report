import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TOAST_MS, UndoBar } from './UndoBar'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('UndoBar', () => {
  it('offers to undo, and expires', () => {
    const onUndo = vi.fn()
    const onExpire = vi.fn()
    render(<UndoBar message="Hecho" onUndo={onUndo} onExpire={onExpire} />)
    expect(screen.getByRole('status')).toHaveTextContent('Hecho')
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(onUndo).toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(TOAST_MS - 1) })
    expect(onExpire).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(1) })
    expect(onExpire).toHaveBeenCalled()
  })
})

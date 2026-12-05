import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'
import { debt } from './test/fixtures'

afterEach(() => vi.unstubAllGlobals())

describe('api: debts', () => {
  it.each([
    [() => api.listDebts(), 'GET', '/api/debts'],
    [() => api.getDebt(3), 'GET', '/api/debts/3'],
    [() => api.createDebt(debt()), 'POST', '/api/debts'],
    [() => api.updateDebt(3, debt()), 'PUT', '/api/debts/3'],
    [() => api.deleteDebt(3), 'DELETE', '/api/debts/3'],
    [() => api.payDebtInstallment(3, 4), 'POST', '/api/debts/3/payments'],
    [() => api.addDebtAbono(3, 10, '2027-01-01', 'cuota'), 'POST', '/api/debts/3/abonos'],
    [() => api.undoDebtEntry(3), 'DELETE', '/api/debts/3/entries/last'],
  ])('calls the right endpoint %#', async (call, method, url) => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchMock)
    await call()
    expect(fetchMock).toHaveBeenCalledWith(url, expect.objectContaining({ method }))
  })
})

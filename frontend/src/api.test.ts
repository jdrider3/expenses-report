import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'

const fetchMock = vi.fn()

const reply = (body: unknown, init: { ok?: boolean; status?: number; statusText?: string } = {}) => ({
  ok: init.ok ?? true,
  status: init.status ?? 200,
  statusText: init.statusText ?? 'OK',
  json: async () => body,
})

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockResolvedValue(reply({}))
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

const lastCall = () => fetchMock.mock.calls.at(-1) as [string, RequestInit]

describe('request handling', () => {
  it('sends GET requests without a body or content type', async () => {
    fetchMock.mockResolvedValue(reply([{ id: 1, year: 2026, month: 1 }]))
    expect(await api.listMonths()).toEqual([{ id: 1, year: 2026, month: 1 }])
    expect(lastCall()).toEqual(['/api/months', { method: 'GET', headers: undefined, body: undefined }])
  })

  it('sends JSON bodies with a content type', async () => {
    await api.createMonth(2026, 3, true, { frequency: 'Quincenal', aporte1: 1_650_000, aporte2: 1_500_000 }, 500_000)
    const [url, init] = lastCall()
    expect(url).toBe('/api/months')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' })
    expect(JSON.parse(init.body as string)).toEqual({
      year: 2026, month: 3, copyPrevious: true, frequency: 'Quincenal', aporte1: 1_650_000, aporte2: 1_500_000, savingsBase: 500_000,
    })
  })

  it('returns undefined for 204 No Content without reading a body', async () => {
    const json = vi.fn()
    fetchMock.mockResolvedValue({ ok: true, status: 204, statusText: 'No Content', json })
    expect(await api.deleteMonth(4)).toBeUndefined()
    expect(json).not.toHaveBeenCalled()
    expect(lastCall()).toEqual(['/api/months/4', { method: 'DELETE', headers: undefined, body: undefined }])
  })

  it('throws the message sent by the server', async () => {
    fetchMock.mockResolvedValue(reply({ error: 'el mes ya existe' }, { ok: false, status: 400, statusText: 'Bad Request' }))
    await expect(api.createMonth(2026, 1, false, { frequency: 'Quincenal', aporte1: 0, aporte2: 0 }, 0)).rejects.toThrow('el mes ya existe')
  })

  it('falls back to the status text when the error has no message', async () => {
    fetchMock.mockResolvedValue(reply({}, { ok: false, status: 500, statusText: 'Internal Server Error' }))
    await expect(api.getMonth(1)).rejects.toThrow('Internal Server Error')
  })

  it('falls back to the status text when the error body is not JSON', async () => {
    fetchMock.mockResolvedValue({
      ok: false, status: 502, statusText: 'Bad Gateway',
      json: async () => { throw new SyntaxError('Unexpected token <') },
    })
    await expect(api.getMonth(1)).rejects.toThrow('Bad Gateway')
  })
})

describe('endpoints', () => {
  it('closes a month with a destination and reopens it with a JSON body', async () => {
    await api.closeMonth(4, 'Ahorro')
    let [url, init] = lastCall()
    expect([url, init.method, JSON.parse(init.body as string)]).toEqual(['/api/months/4/close', 'POST', { destination: 'Ahorro' }])
    await api.reopenMonth(4)
    ;[url, init] = lastCall()
    expect([url, init.method, init.headers, init.body]).toEqual(['/api/months/4/reopen', 'POST', { 'Content-Type': 'application/json' }, '{}'])
  })

  it('reads and saves the savings plantilla', async () => {
    await api.getSavingsSettings()
    expect([lastCall()[0], lastCall()[1].method]).toEqual(['/api/templates/savings', 'GET'])
    await api.saveSavingsSettings({ defaultBase: 500_000, goal: 5_000_000 })
    const [url, init] = lastCall()
    expect([url, init.method, JSON.parse(init.body as string)]).toEqual([
      '/api/templates/savings', 'PUT', { defaultBase: 500_000, goal: 5_000_000 },
    ])
  })

  it('reads and saves the fund plantilla', async () => {
    await api.getFundSettings()
    expect([lastCall()[0], lastCall()[1].method]).toEqual(['/api/templates/fund', 'GET'])
    await api.saveFundSettings({ frequency: 'Mensual', aporte1: 3_000_000, aporte2: 0 })
    const [url, init] = lastCall()
    expect([url, init.method, JSON.parse(init.body as string)]).toEqual([
      '/api/templates/fund', 'PUT', { frequency: 'Mensual', aporte1: 3_000_000, aporte2: 0 },
    ])
  })

  it('reads a single month', async () => {
    await api.getMonth(7)
    expect(lastCall()[0]).toBe('/api/months/7')
  })

  it.each([
    ['listFixedTemplates', () => api.listFixedTemplates(), '/api/templates/fixed'],
    ['listIncomeTemplates', () => api.listIncomeTemplates(), '/api/templates/income'],
  ])('%s calls GET %s', async (_name, call, url) => {
    await call()
    expect(lastCall()[0]).toBe(url)
    expect(lastCall()[1].method).toBe('GET')
  })

  it.each([
    ['deleteFixed', () => api.deleteFixed(5), '/api/fixed-expenses/5'],
    ['deleteIncome', () => api.deleteIncome(5), '/api/incomes/5'],
    ['deleteVariable', () => api.deleteVariable(5), '/api/variable-expenses/5'],
    ['deleteFixedTemplate', () => api.deleteFixedTemplate(5), '/api/templates/fixed/5'],
    ['deleteIncomeTemplate', () => api.deleteIncomeTemplate(5), '/api/templates/income/5'],
  ])('%s calls DELETE %s', async (_name, call, url) => {
    fetchMock.mockResolvedValue({ ok: true, status: 204, statusText: 'No Content', json: vi.fn() })
    await call()
    expect(lastCall()[0]).toBe(url)
    expect(lastCall()[1].method).toBe('DELETE')
  })
})

describe('save helpers choose create or update by id', () => {
  const fixed = { monthId: 1, category: 'c', concept: 'x', dueDate: '2026-01-01', amount: 1, status: 'Pendiente' as const }
  const income = { monthId: 1, source: 's', amount: 1, status: 'Pendiente' as const }
  const variable = { monthId: 1, date: '2026-01-01', concept: 'x', category: 'c', amount: 1 }
  const fixedTpl = { category: 'c', concept: 'x', dueDay: 1, defaultAmount: 1, active: true }
  const incomeTpl = { source: 's', defaultAmount: 1, active: true }

  it.each([
    ['saveFixed', (id?: number) => api.saveFixed({ ...fixed, id }), '/api/fixed-expenses'],
    ['saveIncome', (id?: number) => api.saveIncome({ ...income, id }), '/api/incomes'],
    ['saveVariable', (id?: number) => api.saveVariable({ ...variable, id }), '/api/variable-expenses'],
    ['saveFixedTemplate', (id?: number) => api.saveFixedTemplate({ ...fixedTpl, id }), '/api/templates/fixed'],
    ['saveIncomeTemplate', (id?: number) => api.saveIncomeTemplate({ ...incomeTpl, id }), '/api/templates/income'],
  ])('%s: POST to create, PUT to update', async (_name, save, base) => {
    await save()
    expect(lastCall()[0]).toBe(base)
    expect(lastCall()[1].method).toBe('POST')

    await save(9)
    expect(lastCall()[0]).toBe(`${base}/9`)
    expect(lastCall()[1].method).toBe('PUT')
    expect(JSON.parse(lastCall()[1].body as string).id).toBe(9)
  })
})

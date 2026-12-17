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
  window.history.replaceState(null, '', '/tableros/1')
})
afterEach(() => vi.unstubAllGlobals())

const lastCall = () => fetchMock.mock.calls.at(-1) as [string, RequestInit]

describe('refused board requests', () => {
  it.each([
    ['a board that is not found', '/tableros/1', { status: 404 }, undefined, 1],
    ['a write on a view-only board', '/tableros/1', { status: 403 }, 'read_only', 1],
    ['another error', '/tableros/1', { status: 500 }, undefined, 0],
  ])('reports %s', async (_, path, init, code, calls) => {
    window.history.replaceState(null, '', path)
    fetchMock.mockResolvedValue(reply({ error: 'no', code }, { ok: false, ...init }))
    const listener = vi.fn()
    const off = api.onBoardDenied(listener)
    await expect(api.listMonths()).rejects.toThrow('no')
    expect(listener).toHaveBeenCalledTimes(calls)
    off()
    await expect(api.listMonths()).rejects.toThrow('no')
    expect(listener).toHaveBeenCalledTimes(calls)
  })
})

describe('request handling', () => {
  it('sends GET requests without a body or content type', async () => {
    fetchMock.mockResolvedValue(reply([{ id: 1, year: 2026, month: 1 }]))
    expect(await api.listMonths()).toEqual([{ id: 1, year: 2026, month: 1 }])
    expect(lastCall()).toEqual(['/api/boards/1/months', { method: 'GET', headers: undefined, body: undefined }])
  })

  it('sends JSON bodies with a content type', async () => {
    await api.createMonth(2026, 3, true, { frequency: 'Quincenal', aporte1: 1_650_000, aporte2: 1_500_000 }, 500_000)
    const [url, init] = lastCall()
    expect(url).toBe('/api/boards/1/months')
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
    expect(lastCall()).toEqual(['/api/boards/1/months/4', { method: 'DELETE', headers: undefined, body: undefined }])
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
    expect([url, init.method, JSON.parse(init.body as string)]).toEqual(['/api/boards/1/months/4/close', 'POST', { destination: 'Ahorro' }])
    await api.reopenMonth(4)
    ;[url, init] = lastCall()
    expect([url, init.method, init.headers, init.body]).toEqual(['/api/boards/1/months/4/reopen', 'POST', { 'Content-Type': 'application/json' }, '{}'])
  })

  it('changes the fixed Ahorro and the goal of a month', async () => {
    await api.setSavings(4, { savingsBase: 250_000 })
    let [url, init] = lastCall()
    expect([url, init.method, JSON.parse(init.body as string)]).toEqual(['/api/boards/1/months/4/savings', 'PUT', { savingsBase: 250_000 }])
    await api.setSavings(4, { savingsGoal: 9_000_000 })
    ;[url, init] = lastCall()
    expect(JSON.parse(init.body as string)).toEqual({ savingsGoal: 9_000_000 })
  })

  it('reads and saves the savings plantilla', async () => {
    await api.getSavingsSettings()
    expect([lastCall()[0], lastCall()[1].method]).toEqual(['/api/boards/1/templates/savings', 'GET'])
    await api.saveSavingsSettings({ defaultBase: 500_000, goal: 5_000_000 })
    const [url, init] = lastCall()
    expect([url, init.method, JSON.parse(init.body as string)]).toEqual([
      '/api/boards/1/templates/savings', 'PUT', { defaultBase: 500_000, goal: 5_000_000 },
    ])
  })

  it('reads and saves the fund plantilla', async () => {
    await api.getFundSettings()
    expect([lastCall()[0], lastCall()[1].method]).toEqual(['/api/boards/1/templates/fund', 'GET'])
    await api.saveFundSettings({ frequency: 'Mensual', aporte1: 3_000_000, aporte2: 0 })
    const [url, init] = lastCall()
    expect([url, init.method, JSON.parse(init.body as string)]).toEqual([
      '/api/boards/1/templates/fund', 'PUT', { frequency: 'Mensual', aporte1: 3_000_000, aporte2: 0 },
    ])
  })

  it('reads a single month', async () => {
    await api.getMonth(7)
    expect(lastCall()[0]).toBe('/api/boards/1/months/7')
  })

  it.each([
    ['listFixedTemplates', () => api.listFixedTemplates(), '/api/boards/1/templates/fixed'],
    ['listIncomeTemplates', () => api.listIncomeTemplates(), '/api/boards/1/templates/income'],
  ])('%s calls GET %s', async (_name, call, url) => {
    await call()
    expect(lastCall()[0]).toBe(url)
    expect(lastCall()[1].method).toBe('GET')
  })

  it.each([
    ['deleteFixed', () => api.deleteFixed(5), '/api/boards/1/fixed-expenses/5'],
    ['deleteIncome', () => api.deleteIncome(5), '/api/boards/1/incomes/5'],
    ['deleteVariable', () => api.deleteVariable(5), '/api/boards/1/variable-expenses/5'],
    ['deleteFixedTemplate', () => api.deleteFixedTemplate(5), '/api/boards/1/templates/fixed/5'],
    ['deleteIncomeTemplate', () => api.deleteIncomeTemplate(5), '/api/boards/1/templates/income/5'],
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
    ['saveFixed', (id?: number) => api.saveFixed({ ...fixed, id }), '/api/boards/1/fixed-expenses'],
    ['saveIncome', (id?: number) => api.saveIncome({ ...income, id }), '/api/boards/1/incomes'],
    ['saveVariable', (id?: number) => api.saveVariable({ ...variable, id }), '/api/boards/1/variable-expenses'],
    ['saveFixedTemplate', (id?: number) => api.saveFixedTemplate({ ...fixedTpl, id }), '/api/boards/1/templates/fixed'],
    ['saveIncomeTemplate', (id?: number) => api.saveIncomeTemplate({ ...incomeTpl, id }), '/api/boards/1/templates/income'],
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

describe('accounts and sessions', () => {
  const user = { id: 2, username: 'ana', role: 'user', active: true, mustChangePassword: false, hasPassword: true, createdAt: '2026-01-01 10:00:00' }

  it('logs in with the credentials as JSON and returns the account', async () => {
    fetchMock.mockResolvedValue(reply(user))
    expect(await api.login('ana', 'a-long-password')).toEqual(user)
    const [url, init] = lastCall()
    expect(url).toBe('/api/auth/login')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ username: 'ana', password: 'a-long-password' })
  })

  it('relies on the browser sending the session cookie to the same origin (no credentials override)', async () => {
    await api.me()
    expect(lastCall()[1]).not.toHaveProperty('credentials')
  })

  it('reads the current account, the login methods and the user list', async () => {
    await api.me()
    expect(lastCall()[0]).toBe('/api/auth/me')
    await api.authConfig()
    expect(lastCall()[0]).toBe('/api/auth/config')
    await api.listUsers()
    expect(lastCall()[0]).toBe('/api/admin/users')
  })

  it('logs out with an empty JSON body (the API only accepts JSON writes)', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 204, statusText: 'No Content', json: vi.fn() })
    expect(await api.logout()).toBeUndefined()
    const [url, init] = lastCall()
    expect([url, init.method, init.body]).toEqual(['/api/auth/logout', 'POST', '{}'])
  })

  it('records that the first-run guide is closed, or wanted again', async () => {
    await api.setTourDone(true)
    let [url, init] = lastCall()
    expect([url, init.method, JSON.parse(init.body as string)]).toEqual(['/api/auth/tour', 'PUT', { done: true }])
    await api.setTourDone(false)
    ;[url, init] = lastCall()
    expect(JSON.parse(init.body as string)).toEqual({ done: false })
  })

  it('sends the current and the new password', async () => {
    await api.changePassword('old-password-1', 'new-password-12')
    const [url, init] = lastCall()
    expect(url).toBe('/api/auth/password')
    expect(JSON.parse(init.body as string)).toEqual({ current: 'old-password-1', new: 'new-password-12' })
  })

  it('keeps the HTTP status and code on the error', async () => {
    fetchMock.mockResolvedValue(reply({ error: 'demasiados intentos' }, { ok: false, status: 429, statusText: 'Too Many Requests' }))
    await expect(api.login('ana', 'x')).rejects.toMatchObject({ message: 'demasiados intentos', status: 429 })
  })

  describe('session events', () => {
    it('tells listeners when a request finds the session gone', async () => {
      const seen = vi.fn()
      const off = api.onSessionEvent(seen)
      fetchMock.mockResolvedValue(reply({ error: 'inicia sesión' }, { ok: false, status: 401, statusText: 'Unauthorized' }))
      await expect(api.listMonths()).rejects.toThrow('inicia sesión')
      expect(seen).toHaveBeenCalledExactlyOnceWith('unauthorized')

      off()
      await expect(api.listMonths()).rejects.toThrow()
      expect(seen).toHaveBeenCalledTimes(1)
    })

    it('does not treat a failed login as a lost session', async () => {
      const seen = vi.fn()
      const off = api.onSessionEvent(seen)
      fetchMock.mockResolvedValue(reply({ error: 'usuario o contraseña incorrectos' }, { ok: false, status: 401, statusText: 'Unauthorized' }))
      await expect(api.login('ana', 'bad')).rejects.toThrow('usuario o contraseña incorrectos')
      expect(seen).not.toHaveBeenCalled()
      off()
    })

    it('tells listeners when the account must change its password first', async () => {
      const seen = vi.fn()
      const off = api.onSessionEvent(seen)
      fetchMock.mockResolvedValue(
        reply({ error: 'debes cambiar tu contraseña', code: 'must_change_password' }, { ok: false, status: 403, statusText: 'Forbidden' }),
      )
      await expect(api.listMonths()).rejects.toMatchObject({ status: 403, code: 'must_change_password' })
      expect(seen).toHaveBeenCalledExactlyOnceWith('must-change-password')
      off()
    })

    it('ignores other errors', async () => {
      const seen = vi.fn()
      const off = api.onSessionEvent(seen)
      fetchMock.mockResolvedValue(reply({ error: 'no tienes acceso a esto' }, { ok: false, status: 403, statusText: 'Forbidden' }))
      await expect(api.listUsers()).rejects.toThrow('no tienes acceso a esto')
      expect(seen).not.toHaveBeenCalled()
      off()
    })
  })
})

describe('account management', () => {
  const user = { id: 5, username: 'cris', email: 'cris@example.com', role: 'user', active: true, mustChangePassword: true, hasPassword: true, createdAt: '2026-01-01 10:00:00' }

  it('creates an account and returns the temporary password', async () => {
    fetchMock.mockResolvedValue(reply({ user, temporaryPassword: 'Abc123xyz' }, { status: 201 }))
    const got = await api.createUser({ username: 'cris', email: 'cris@example.com', role: 'user', passwordless: false })
    expect(got).toEqual({ user, temporaryPassword: 'Abc123xyz' })
    const [url, init] = lastCall()
    expect([url, init.method]).toEqual(['/api/admin/users', 'POST'])
    expect(JSON.parse(init.body as string)).toEqual({ username: 'cris', email: 'cris@example.com', role: 'user', passwordless: false })
  })

  it('changes only the fields it is given', async () => {
    fetchMock.mockResolvedValue(reply(user))
    await api.updateUser(5, { active: false })
    const [url, init] = lastCall()
    expect([url, init.method]).toEqual(['/api/admin/users/5', 'PATCH'])
    expect(JSON.parse(init.body as string)).toEqual({ active: false })
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' })
  })

  it('resets a password with an empty JSON body and returns the new temporary one', async () => {
    fetchMock.mockResolvedValue(reply({ temporaryPassword: 'Zzz999' }))
    expect(await api.resetUserPassword(5)).toEqual({ temporaryPassword: 'Zzz999' })
    const [url, init] = lastCall()
    expect([url, init.method, init.body]).toEqual(['/api/admin/users/5/password', 'POST', '{}'])
  })

  it('deletes an account', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 204, statusText: 'No Content', json: vi.fn() })
    expect(await api.deleteUser(5)).toBeUndefined()
    expect(lastCall()).toEqual(['/api/admin/users/5', { method: 'DELETE', headers: undefined, body: undefined }])
  })

  it('reads the activity log a page at a time', async () => {
    fetchMock.mockResolvedValue(reply([]))
    await api.listAudit()
    expect(lastCall()[0]).toBe('/api/admin/audit')
    await api.listAudit({ limit: 25 })
    expect(lastCall()[0]).toBe('/api/admin/audit?limit=25')
    await api.listAudit({ limit: 25, before: 90 })
    expect(lastCall()[0]).toBe('/api/admin/audit?limit=25&before=90')
  })
})

describe('boards', () => {
  it('lists, creates, renames and deletes them', async () => {
    const calls = [
      [() => api.listBoards(), 'GET', '/api/boards'],
      [() => api.listShares(1), 'GET', '/api/boards/1/shares'],
      [() => api.saveShare(1, 'a@b.co', 'view'), 'PUT', '/api/boards/1/shares'],
      [() => api.removeShare(1, 2), 'DELETE', '/api/boards/1/shares/2'],
      [() => api.leaveBoard(1), 'DELETE', '/api/boards/1/membership'],
      [() => api.createBoard('Casa', 'home'), 'POST', '/api/boards'],
      [() => api.updateBoard(2, 'Hogar', 'home'), 'PUT', '/api/boards/2'],
      [() => api.deleteBoard(2), 'DELETE', '/api/boards/2'],
    ] as const
    for (const [call, method, url] of calls) {
      await call()
      expect([lastCall()[1].method, lastCall()[0]]).toEqual([method, url])
    }
  })

  it('asks for the data of the board in the address', async () => {
    window.history.replaceState(null, '', '/tableros/7/deudas')
    await api.listDebts()
    expect(lastCall()[0]).toBe('/api/boards/7/debts')
  })
})

describe('notifications', () => {
  it('reads the inbox and the unread count at the user level, whatever board is open', async () => {
    window.history.replaceState(null, '', '/tableros/5')
    await api.listNotifications()
    expect(lastCall()).toEqual(['/api/notifications', { method: 'GET', headers: undefined, body: undefined }])
    await api.notificationCount()
    expect(lastCall()[0]).toBe('/api/notifications/count')
  })

  it('marks one as read and dismisses it with a JSON body', async () => {
    await api.readNotification(4)
    expect(lastCall()).toEqual(['/api/notifications/4/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }])
    await api.dismissNotification(4)
    expect(lastCall()[0]).toBe('/api/notifications/4/dismiss')
  })
})

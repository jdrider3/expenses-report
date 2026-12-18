// A separate set of finances (for example "Casa" or "Personal").
export type BoardIcon = 'personal' | 'home' | 'savings' | 'family' | 'car' | 'travel' | 'business' | 'education'
// What the signed-in user can do with a board. Editors change everything inside it but not the board itself.
export type ShareMode = 'view' | 'edit'
export type BoardAccess = 'owner' | ShareMode
// owner: who shared it (only on boards of someone else).
export interface Board { id: number; name: string; icon: BoardIcon; access: BoardAccess; owner?: string }
// Someone a board is shared with: what the owner typed, whether or not such an account exists.
export interface Share { id: number; email: string; mode: ShareMode }
export type NotificationKind = 'due_soon' | 'due_today' | 'overdue' | 'ready_to_close' | 'month_closed' | 'shared'
export type NotificationSeverity = 'info' | 'warning' | 'danger'
// createdAt is in seconds.
export interface AppNotification {
  id: number; kind: NotificationKind; severity: NotificationSeverity; title: string; detail: string
  boardId: number; boardName: string; monthId?: number; debtId?: number; createdAt: number; read: boolean
}
export type FixedStatus = 'Pendiente' | 'Pagado' | 'N/A'
export type IncomeStatus = 'Pendiente' | 'Recibido' | 'N/A'

// savingsBase: the month's fixed Ahorro (ahorro fijo), set at creation and editable until the month is closed.
// closedAt is set once the month is closed (a closed month is read-only).
export interface Month { id: number; year: number; month: number; savingsBase: number; closedAt?: string }
// Plantilla for Ahorro: the default starting amount for new months and the goal.
export interface SavingsSettings { defaultBase: number; goal: number }
export interface FixedExpense { id: number; monthId: number; category: string; concept: string; dueDate: string; amount: number; status: FixedStatus; debtId?: number }
// carry: the "Saldo del mes anterior" income created by closing the previous month.
export interface Income { id: number; monthId: number; source: string; amount: number; status: IncomeStatus; carry: boolean }
export interface Contribution { id: number; monthId: number; quincena: number; amount: number }
export interface VariableExpense { id: number; monthId: number; date: string; concept: string; category: string; amount: number }
// Budget for Gastos del día a día: Quincenal = two aportes, Mensual = one (aporte2 unused).
export type FundFrequency = 'Quincenal' | 'Mensual'
export interface FundSettings { frequency: FundFrequency; aporte1: number; aporte2: number }
export interface FixedTemplate { id: number; category: string; concept: string; dueDay: number; defaultAmount: number; active: boolean; debtId?: number }
export interface IncomeTemplate { id: number; source: string; defaultAmount: number; active: boolean }
export type RateType = 'EA' | 'MV'
// What an abono extraordinario reduces.
export type AbonoStrategy = 'plazo' | 'cuota'
// A debt's current state as the latest statement shows it. payment includes insurance.
export interface DebtInput {
  name: string; entity: string; originalAmount: number; balance: number; rate: number; rateType: RateType
  payment: number; insurance: number; nextNumber: number; totalCuotas: number; dueDay: number
  // "YYYY-MM" of the next cuota; empty means the current month for a new debt.
  nextMonth: string
}
// nextPayment, nextDate, endDate and lastNumber are empty once paid. mismatch: the table ends away from totalCuotas.
export interface Debt extends DebtInput {
  id: number; paid: boolean; nextPayment: number; nextDate: string; endDate: string; lastNumber: number; mismatch: boolean
}
export interface DebtRow { date: string; number: number; interest: number; principal: number; insurance: number; payment: number; balance: number }
export interface DebtEntry {
  id: number; kind: 'cuota' | 'abono'; date: string; number: number; amount: number; interest: number
  strategy: AbonoStrategy | ''
}
export interface DebtDetail { debt: Debt; schedule: DebtRow[]; history: DebtEntry[]; canUndo: boolean }
export interface DebtList { debts: Debt[]; totalBalance: number; totalOriginal: number; totalMonthly: number }
export interface Summary {
  ingresosEsperados: number; ingresosRecibidos: number
  gastosFijos: number; gastosPagados: number; gastosPendientes: number
  presupuestoFondo: number; gastadoFondo: number; disponibleFondo: number
  saldoMes: number
  // The month's fixed Ahorro (already taken off saldoMes), the goal and how much of it the month reaches.
  // ahorroFijo is what is actually set aside: the planned amount, or less when the month's money does not cover it.
  ahorroFijo: number; ahorroPlaneado: number; ahorroMaximo: number; metaAhorro: number; ahorroPosible: number; porcentajeMeta: number
}
// Where the final Saldo of a month goes when it is closed.
export type CloseDestination = 'Ahorro' | 'Siguiente'
// Snapshot stored when a month is closed.
export interface CloseReport {
  summary: Summary
  destination: CloseDestination
  ahorroBase: number; ahorroCierre: number; ahorroMeta: number
  pendingIncomes: string[]
}
export interface MonthDetail {
  month: Month
  fixed: FixedExpense[]
  incomes: Income[]
  contributions: Contribution[]
  variable: VariableExpense[]
  summary: Summary
  // The month's own savings goal.
  savingsGoal: number
  report?: CloseReport
}

export type Role = 'admin' | 'user'
// An account. The API never sends the password hash.
export interface User {
  id: number; username: string; email?: string; role: Role
  active: boolean; mustChangePassword: boolean; hasPassword: boolean; createdAt: string
  // True once the person has finished or skipped the first-run guide of the Plan Mensual page.
  tourDone: boolean
}
// A line of the activity log (admin only). action is a code such as 'user.create' or 'login.failure'.
export interface AuditEvent { id: number; at: string; actor: string; action: string; target?: string; detail?: string; ip?: string }
// What an admin sends to create an account. passwordless: the person signs in with Google or Microsoft.
export interface NewAccount { username: string; email: string; role: Role; passwordless: boolean }
// The new account, and the temporary password to hand over (shown once; absent for accounts without one).
export interface CreatedAccount { user: User; temporaryPassword?: string }
// Which sign-in methods the server offers. With google or microsoft on, only the admin signs in with a password.
// signup: 'off' only the admin creates accounts, 'open' anyone with Google or Microsoft may, 'full' the account limit is reached.
export type SignupState = 'off' | 'open' | 'full'
export interface AuthConfig { password: boolean; google: boolean; microsoft: boolean; signup: SignupState }

// An error answered by the API: status is the HTTP status and code an optional machine-readable reason.
export class ApiError extends Error {
  status: number
  code?: string
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

// What a request can find out about the session besides its own result.
export type SessionEvent = 'unauthorized' | 'must-change-password'
const sessionListeners = new Set<(event: SessionEvent) => void>()

// Called when a board request is refused: the access to the board may have been removed or reduced.
const boardListeners = new Set<() => void>()

const LOGIN_URL = '/api/auth/login'

function notifySession(event: SessionEvent) {
  for (const listener of [...sessionListeners]) listener(event)
}

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    let msg = res.statusText
    let code: string | undefined
    try {
      const data = await res.json()
      msg = data.error ?? msg
      code = data.code
    } catch { /* no body */ }
    // A 401 on the login form just means wrong credentials; anywhere else it means the session is gone.
    if (res.status === 401 && url !== LOGIN_URL) notifySession('unauthorized')
    if (res.status === 403 && code === 'must_change_password') notifySession('must-change-password')
    if (url.startsWith('/api/boards/') && (res.status === 404 || code === 'read_only')) {
      for (const listener of [...boardListeners]) listener()
    }
    throw new ApiError(msg, res.status, code)
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T)
}

// Financial data belongs to a board, and the board on screen is the one in the address (/tableros/{id}/...), so a
// request can never go to a board other than the one shown.
const inBoard = (path: string) => `/api/boards/${window.location.pathname.match(/^\/tableros\/(\d+)/)?.[1] ?? 0}${path}`

export const api = {
  // Calls back when any request finds the session gone or the password still to be changed. Returns the unsubscribe.
  onSessionEvent: (listener: (event: SessionEvent) => void) => {
    sessionListeners.add(listener)
    return () => { sessionListeners.delete(listener) }
  },
  // Calls back when a request on a board is refused as not found or read only. Returns the unsubscribe.
  onBoardDenied: (listener: () => void) => {
    boardListeners.add(listener)
    return () => { boardListeners.delete(listener) }
  },
  login: (username: string, password: string) => req<User>('POST', LOGIN_URL, { username, password }),
  // The empty JSON body is needed: the API only accepts JSON writes.
  logout: () => req<void>('POST', '/api/auth/logout', {}),
  me: () => req<User>('GET', '/api/auth/me'),
  // done=false brings the first-run guide back.
  setTourDone: (done: boolean) => req<User>('PUT', '/api/auth/tour', { done }),
  authConfig: () => req<AuthConfig>('GET', '/api/auth/config'),
  changePassword: (current: string, next: string) => req<User>('POST', '/api/auth/password', { current, new: next }),
  listNotifications: () => req<AppNotification[]>('GET', '/api/notifications'),
  notificationCount: () => req<{ unread: number }>('GET', '/api/notifications/count'),
  // The empty JSON body is needed: the API only accepts JSON writes.
  readNotification: (id: number) => req<void>('POST', `/api/notifications/${id}/read`, {}),
  dismissNotification: (id: number) => req<void>('POST', `/api/notifications/${id}/dismiss`, {}),
  listBoards: () => req<Board[]>('GET', '/api/boards'),
  createBoard: (name: string, icon: BoardIcon) => req<Board>('POST', '/api/boards', { name, icon }),
  updateBoard: (id: number, name: string, icon: BoardIcon) => req<Board>('PUT', `/api/boards/${id}`, { name, icon }),
  deleteBoard: (id: number) => req<void>('DELETE', `/api/boards/${id}`),
  listShares: (board: number) => req<Share[]>('GET', `/api/boards/${board}/shares`),
  // Adds a share or changes its mode. email is a username when the server has no Google or Microsoft login.
  saveShare: (board: number, email: string, mode: ShareMode) => req<Share>('PUT', `/api/boards/${board}/shares`, { email, mode }),
  removeShare: (board: number, id: number) => req<void>('DELETE', `/api/boards/${board}/shares/${id}`),
  leaveBoard: (board: number) => req<void>('DELETE', `/api/boards/${board}/membership`),
  listUsers: () => req<User[]>('GET', '/api/admin/users'),
  createUser: (input: NewAccount) => req<CreatedAccount>('POST', '/api/admin/users', input),
  // Only the fields given are changed.
  updateUser: (id: number, changes: { role?: Role; email?: string; active?: boolean }) =>
    req<User>('PATCH', `/api/admin/users/${id}`, changes),
  // The empty JSON body is needed: the API only accepts JSON writes.
  resetUserPassword: (id: number) => req<{ temporaryPassword: string }>('POST', `/api/admin/users/${id}/password`, {}),
  deleteUser: (id: number) => req<void>('DELETE', `/api/admin/users/${id}`),
  // Newest first; `before` is the id of the last event of the previous page.
  listAudit: (page: { limit?: number; before?: number } = {}) => {
    const q = new URLSearchParams()
    if (page.limit !== undefined) q.set('limit', String(page.limit))
    if (page.before !== undefined) q.set('before', String(page.before))
    return req<AuditEvent[]>('GET', `/api/admin/audit${q.size ? `?${q}` : ''}`)
  },

  listMonths: () => req<Month[]>('GET', inBoard('/months')),
  // fund: the budget for Gastos del día a día, fixed for the month and set only at creation.
  // savingsBase: the month's fixed Ahorro.
  createMonth: (year: number, month: number, copyPrevious: boolean, fund: FundSettings, savingsBase: number) =>
    req<MonthDetail>('POST', inBoard('/months'), { year, month, copyPrevious, ...fund, savingsBase }),
  getMonth: (id: number) => req<MonthDetail>('GET', inBoard(`/months/${id}`)),
  deleteMonth: (id: number) => req<void>('DELETE', inBoard(`/months/${id}`)),
  closeMonth: (id: number, destination: CloseDestination) =>
    req<MonthDetail>('POST', inBoard(`/months/${id}/close`), { destination }),
  // The empty JSON body is needed: the API only accepts JSON writes.
  // Changes the fixed Ahorro and/or the savings goal of an open month; what is left out stays as it is.
  setSavings: (id: number, changes: { savingsBase?: number; savingsGoal?: number }) =>
    req<MonthDetail>('PUT', inBoard(`/months/${id}/savings`), changes),
  reopenMonth: (id: number) => req<MonthDetail>('POST', inBoard(`/months/${id}/reopen`), {}),

  saveFixed: (e: Omit<FixedExpense, 'id'> & { id?: number }) =>
    e.id ? req('PUT', inBoard(`/fixed-expenses/${e.id}`), e) : req('POST', inBoard('/fixed-expenses'), e),
  deleteFixed: (id: number) => req<void>('DELETE', inBoard(`/fixed-expenses/${id}`)),

  saveIncome: (e: Omit<Income, 'id' | 'carry'> & { id?: number; carry?: boolean }) =>
    e.id ? req('PUT', inBoard(`/incomes/${e.id}`), e) : req('POST', inBoard('/incomes'), e),
  deleteIncome: (id: number) => req<void>('DELETE', inBoard(`/incomes/${id}`)),

  saveVariable: (e: Omit<VariableExpense, 'id'> & { id?: number }) =>
    e.id ? req('PUT', inBoard(`/variable-expenses/${e.id}`), e) : req('POST', inBoard('/variable-expenses'), e),
  deleteVariable: (id: number) => req<void>('DELETE', inBoard(`/variable-expenses/${id}`)),

  listDebts: () => req<DebtList>('GET', inBoard('/debts')),
  getDebt: (id: number) => req<DebtDetail>('GET', inBoard(`/debts/${id}`)),
  createDebt: (d: DebtInput) => req<DebtDetail>('POST', inBoard('/debts'), d),
  updateDebt: (id: number, d: DebtInput) => req<DebtDetail>('PUT', inBoard(`/debts/${id}`), d),
  deleteDebt: (id: number) => req<void>('DELETE', inBoard(`/debts/${id}`)),
  // number: the cuota shown as next, so a repeated click cannot register two.
  payDebtInstallment: (id: number, number: number) => req<DebtDetail>('POST', inBoard(`/debts/${id}/payments`), { number }),
  addDebtAbono: (id: number, amount: number, date: string, strategy: AbonoStrategy) =>
    req<DebtDetail>('POST', inBoard(`/debts/${id}/abonos`), { amount, date, strategy }),
  undoDebtEntry: (id: number) => req<DebtDetail>('DELETE', inBoard(`/debts/${id}/entries/last`)),

  getSavingsSettings: () => req<SavingsSettings>('GET', inBoard('/templates/savings')),
  saveSavingsSettings: (s: SavingsSettings) => req<SavingsSettings>('PUT', inBoard('/templates/savings'), s),
  getFundSettings: () => req<FundSettings>('GET', inBoard('/templates/fund')),
  saveFundSettings: (f: FundSettings) => req<FundSettings>('PUT', inBoard('/templates/fund'), f),
  listFixedTemplates: () => req<FixedTemplate[]>('GET', inBoard('/templates/fixed')),
  saveFixedTemplate: (t: Omit<FixedTemplate, 'id'> & { id?: number }) =>
    t.id ? req('PUT', inBoard(`/templates/fixed/${t.id}`), t) : req('POST', inBoard('/templates/fixed'), t),
  deleteFixedTemplate: (id: number) => req<void>('DELETE', inBoard(`/templates/fixed/${id}`)),

  listIncomeTemplates: () => req<IncomeTemplate[]>('GET', inBoard('/templates/income')),
  saveIncomeTemplate: (t: Omit<IncomeTemplate, 'id'> & { id?: number }) =>
    t.id ? req('PUT', inBoard(`/templates/income/${t.id}`), t) : req('POST', inBoard('/templates/income'), t),
  deleteIncomeTemplate: (id: number) => req<void>('DELETE', inBoard(`/templates/income/${id}`)),
}

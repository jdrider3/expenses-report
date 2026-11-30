export type FixedStatus = 'Pendiente' | 'Pagado' | 'N/A'
export type IncomeStatus = 'Pendiente' | 'Recibido' | 'N/A'

// savingsBase: the month's starting Ahorro, set at creation and never edited.
export interface Month { id: number; year: number; month: number; savingsBase: number }
// Plantilla for Ahorro: the default starting amount for new months and the goal.
export interface SavingsSettings { defaultBase: number; goal: number }
export interface FixedExpense { id: number; monthId: number; category: string; concept: string; dueDate: string; amount: number; status: FixedStatus }
export interface Income { id: number; monthId: number; source: string; amount: number; status: IncomeStatus }
export interface Contribution { id: number; monthId: number; quincena: number; amount: number }
export interface VariableExpense { id: number; monthId: number; date: string; concept: string; category: string; amount: number }
// Budget for Otros gastos: Quincenal = two aportes, Mensual = one (aporte2 unused).
export type FundFrequency = 'Quincenal' | 'Mensual'
export interface FundSettings { frequency: FundFrequency; aporte1: number; aporte2: number }
export interface FixedTemplate { id: number; category: string; concept: string; dueDay: number; defaultAmount: number; active: boolean }
export interface IncomeTemplate { id: number; source: string; defaultAmount: number; active: boolean }
export interface Summary {
  ingresosEsperados: number; ingresosRecibidos: number
  gastosFijos: number; gastosPagados: number; gastosPendientes: number
  presupuestoFondo: number; gastadoFondo: number; disponibleFondo: number
  saldoMes: number
}
export interface MonthDetail {
  month: Month
  fixed: FixedExpense[]
  incomes: Income[]
  contributions: Contribution[]
  variable: VariableExpense[]
  summary: Summary
  savingsGoal: number
}

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    let msg = res.statusText
    try { msg = (await res.json()).error ?? msg } catch { /* no body */ }
    throw new Error(msg)
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T)
}

export const api = {
  listMonths: () => req<Month[]>('GET', '/api/months'),
  // fund: the budget for Otros gastos, fixed for the month and set only at creation.
  // savingsBase: the month's starting Ahorro, also fixed at creation.
  createMonth: (year: number, month: number, copyPrevious: boolean, fund: FundSettings, savingsBase: number) =>
    req<MonthDetail>('POST', '/api/months', { year, month, copyPrevious, ...fund, savingsBase }),
  getMonth: (id: number) => req<MonthDetail>('GET', `/api/months/${id}`),
  deleteMonth: (id: number) => req<void>('DELETE', `/api/months/${id}`),

  saveFixed: (e: Omit<FixedExpense, 'id'> & { id?: number }) =>
    e.id ? req('PUT', `/api/fixed-expenses/${e.id}`, e) : req('POST', '/api/fixed-expenses', e),
  deleteFixed: (id: number) => req<void>('DELETE', `/api/fixed-expenses/${id}`),

  saveIncome: (e: Omit<Income, 'id'> & { id?: number }) =>
    e.id ? req('PUT', `/api/incomes/${e.id}`, e) : req('POST', '/api/incomes', e),
  deleteIncome: (id: number) => req<void>('DELETE', `/api/incomes/${id}`),

  saveVariable: (e: Omit<VariableExpense, 'id'> & { id?: number }) =>
    e.id ? req('PUT', `/api/variable-expenses/${e.id}`, e) : req('POST', '/api/variable-expenses', e),
  deleteVariable: (id: number) => req<void>('DELETE', `/api/variable-expenses/${id}`),


  getSavingsSettings: () => req<SavingsSettings>('GET', '/api/templates/savings'),
  saveSavingsSettings: (s: SavingsSettings) => req<SavingsSettings>('PUT', '/api/templates/savings', s),
  getFundSettings: () => req<FundSettings>('GET', '/api/templates/fund'),
  saveFundSettings: (f: FundSettings) => req<FundSettings>('PUT', '/api/templates/fund', f),
  listFixedTemplates: () => req<FixedTemplate[]>('GET', '/api/templates/fixed'),
  saveFixedTemplate: (t: Omit<FixedTemplate, 'id'> & { id?: number }) =>
    t.id ? req('PUT', `/api/templates/fixed/${t.id}`, t) : req('POST', '/api/templates/fixed', t),
  deleteFixedTemplate: (id: number) => req<void>('DELETE', `/api/templates/fixed/${id}`),

  listIncomeTemplates: () => req<IncomeTemplate[]>('GET', '/api/templates/income'),
  saveIncomeTemplate: (t: Omit<IncomeTemplate, 'id'> & { id?: number }) =>
    t.id ? req('PUT', `/api/templates/income/${t.id}`, t) : req('POST', '/api/templates/income', t),
  deleteIncomeTemplate: (id: number) => req<void>('DELETE', `/api/templates/income/${id}`),
}

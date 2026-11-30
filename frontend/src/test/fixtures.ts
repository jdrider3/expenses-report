import type { Contribution, FixedExpense, Income, MonthDetail, Summary, User, VariableExpense } from '../api'

export const summary = (over: Partial<Summary> = {}): Summary => ({
  ingresosEsperados: 16_200_000,
  ingresosRecibidos: 4_000_000,
  gastosFijos: 9_000_000,
  gastosPagados: 3_000_000,
  gastosPendientes: 6_000_000,
  presupuestoFondo: 3_300_000,
  gastadoFondo: 500_000,
  disponibleFondo: 2_800_000,
  saldoMes: 3_900_000,
  ...over,
})

export const fixed = (over: Partial<FixedExpense> = {}): FixedExpense => ({
  id: 1, monthId: 1, category: 'Vivienda', concept: 'Arriendo',
  dueDate: '2026-12-03', amount: 1_500_000, status: 'Pendiente', ...over,
})

export const income = (over: Partial<Income> = {}): Income => ({
  id: 1, monthId: 1, source: 'Salario 1', amount: 4_000_000, status: 'Pendiente', carry: false, ...over,
})

export const contribution = (over: Partial<Contribution> = {}): Contribution => ({
  id: 1, monthId: 1, quincena: 1, amount: 1_650_000, ...over,
})

export const variable = (over: Partial<VariableExpense> = {}): VariableExpense => ({
  id: 1, monthId: 1, date: '2026-12-05', concept: 'Mercado', category: 'Comida', amount: 250_000, ...over,
})

export const monthDetail = (over: Partial<MonthDetail> = {}): MonthDetail => ({
  month: { id: 1, year: 2026, month: 12, savingsBase: 500_000 },
  fixed: [fixed()],
  incomes: [income()],
  contributions: [contribution(), contribution({ id: 2, quincena: 2 })],
  variable: [variable()],
  summary: summary(),
  savingsGoal: 5_000_000,
  ...over,
})

export const account = (over: Partial<User> = {}): User => ({
  id: 2, username: 'ana', email: 'ana@example.com', role: 'user', active: true,
  mustChangePassword: false, hasPassword: true, createdAt: '2026-01-01 10:00:00', ...over,
})

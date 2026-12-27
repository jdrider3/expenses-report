import type { AppNotification, Contribution, Debt, DebtDetail, FixedExpense, Income, MonthDetail, Summary, User, VariableExpense } from '../api'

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
  ahorroFijo: 500_000,
  ahorroPlaneado: 500_000,
  ahorroMaximo: 3_000_000,
  metaAhorro: 5_000_000,
  ahorroPosible: 4_400_000,
  porcentajeMeta: 88,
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
  mustChangePassword: false, hasPassword: true, createdAt: '2026-01-01 10:00:00', tourDone: true, ...over,
})

export const debt = (over: Partial<Debt> = {}): Debt => ({
  id: 1, name: 'Carro', entity: 'Banco Uno', originalAmount: 1_200_000, balance: 900_000, rate: 1.5, rateType: 'MV',
  payment: 100_000, insurance: 0, nextNumber: 4, totalCuotas: 12, dueDay: 5, nextMonth: '2026-03',
  paid: false, nextPayment: 100_000, nextDate: '2027-01-05', endDate: '2027-09-05', lastNumber: 12, mismatch: false, ...over,
})

export const debtDetail = (over: Partial<DebtDetail> = {}): DebtDetail => ({
  debt: debt(),
  schedule: [{ date: '2027-01-05', number: 4, interest: 13_500, principal: 86_500, insurance: 0, payment: 100_000, balance: 813_500 }],
  history: [],
  canUndo: false,
  ...over,
})

export const notice = (over: Partial<AppNotification> = {}): AppNotification => ({
  id: 1, kind: 'due_today', severity: 'danger', title: 'Arriendo vence hoy', detail: 'Arriendo · $ 1.800.000',
  boardId: 1, boardName: 'Casa', monthId: 7, createdAt: Math.floor(Date.now() / 1000) - 3600, read: false, ...over,
})

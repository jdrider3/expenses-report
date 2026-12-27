import { type APIRequestContext, expect, type Locator, type Page, request, test, type TestInfo } from '@playwright/test'
import { APP_URL, stateFile } from './accounts'
import { monthFromNow, newBoard, newMonth, post } from './helpers'

// How a debt and the gastos fijos stay in step. Every test has its own board, so none sees another's debts.
test.use({ storageState: stateFile('owner') })

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
const DEBT = 'Carro de prueba'

let api: APIRequestContext
const boards: number[] = []

// The specs after this one share the account, which holds a limited number of boards, and their inbox would fill with
// the notices of these debts.
test.afterEach(async () => {
  for (const id of boards.splice(0)) {
    const res = await api.delete(`/api/boards/${id}`, { headers: { 'Content-Type': 'application/json' } })
    expect(res.ok(), `delete board ${id}: ${res.status()}`).toBeTruthy()
  }
})

async function ownBoard(name: string) {
  const id = await newBoard(api, name)
  boards.push(id)
  return id
}

test.beforeAll(async () => {
  api = await request.newContext({ baseURL: APP_URL, storageState: stateFile('owner') })
})
test.afterAll(async () => {
  await api.dispose()
})

// Kept in test-results/ and in the HTML report, to look the screens over after a run.
async function snapshot(page: Page, info: TestInfo, name: string) {
  const path = info.outputPath(`${name}.png`)
  await page.screenshot({ path, fullPage: true, animations: 'disabled' })
  await info.attach(name, { path, contentType: 'image/png' })
}

async function newDebt(board: number, over: Record<string, unknown> = {}) {
  const { debt } = await post<{ debt: { id: number } }>(api, `/api/boards/${board}/debts`, {
    name: DEBT, entity: 'Banco Ejemplo', originalAmount: 12_000_000, balance: 9_000_000, rate: 0, rateType: 'MV',
    payment: 300_000, insurance: 0, nextNumber: 5, totalCuotas: 34, dueDay: 5, ...over,
  })
  return debt.id
}

/** A board with the current month, the next one too when asked, and no debts yet. */
async function setup({ months = 1 } = {}) {
  const board = await ownBoard('Deudas e2e')
  const ids: number[] = []
  for (let ahead = 0; ahead < months; ahead++) ids.push(await newMonth(api, board, ahead))
  const base = `/tableros/${board}`
  return {
    board,
    monthId: ids[0],
    month: (i = 0) => `${base}/meses/${ids[i]}`,
    plan: `${base}/plantillas`,
    debts: `${base}/deudas`,
    debt: (id: number) => `${base}/deudas/${id}`,
  }
}

const fixed = (page: Page) => page.getByRole('region', { name: 'Gastos fijos y personales' })
const fixedRow = (page: Page, name = DEBT) => fixed(page).getByRole('row').filter({ hasText: name })
const planRow = (page: Page) => page.getByRole('region', { name: 'Gastos fijos' }).getByRole('row').filter({ hasText: DEBT })
const history = (page: Page) => page.getByRole('region', { name: 'Historial' })

const status = (page: Page) => fixedRow(page).getByLabel('Estado')

async function fillDebt(page: Page, firstPayment?: 'next') {
  await page.getByRole('button', { name: 'Agregar deuda' }).click()
  const add = page.getByRole('dialog', { name: 'Nueva deuda' })
  await add.getByLabel('Nombre').fill(DEBT)
  await add.getByLabel('Monto original').fill('12000000')
  await add.getByLabel('Saldo actual').fill('9000000')
  await add.getByLabel('Tasa de interés (%)').fill('0')
  await add.getByLabel('Valor de la cuota').fill('300000')
  await add.getByLabel('Total de cuotas').fill('34')
  await add.getByLabel('Cuota actual (la próxima a pagar)').fill('5')
  if (firstPayment) await add.getByLabel('Primer pago').selectOption({ index: 1 })
  return add
}

test('a new debt appears by itself in the month and in Plan Mensual, where only its status changes', async ({ page }, info) => {
  const at = await setup()
  await page.goto(at.debts)
  const add = await fillDebt(page)
  await expect(add.getByText('La cuota aparece como gasto en Gastos fijos')).toBeVisible()
  await snapshot(page, info, 'new-debt-dialog')
  await add.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByRole('link', { name: DEBT })).toBeVisible()

  await page.goto(at.month())
  await expect(fixedRow(page)).toContainText('300.000')
  await expect(status(page)).toHaveValue('Pendiente')
  await expect(status(page).getByRole('option')).toHaveText(['Pendiente', 'Pagado'])
  await expect(fixedRow(page).locator('input:not([readonly])')).toHaveCount(0)
  await expect(fixedRow(page).getByRole('button', { name: 'Eliminar' })).toHaveCount(0)
  await snapshot(page, info, 'month-with-cuota')

  await page.goto(at.plan)
  await expect(planRow(page)).toContainText('300.000')
  await expect(planRow(page).locator('input:not([disabled])')).toHaveCount(0)
  await expect(planRow(page).getByRole('button')).toHaveCount(0)
  await expect(planRow(page).getByRole('slider', { name: 'Día' })).toBeDisabled()
  await snapshot(page, info, 'plan-with-cuota')
  await planRow(page).getByRole('link', { name: 'Se cambia en Deudas' }).click()
  await expect(page.getByRole('heading', { name: DEBT })).toBeVisible()
})

test('paying in the month pays the debt, and undoing in the debt puts the month back', async ({ page }) => {
  const at = await setup()
  const id = await newDebt(at.board)
  await page.goto(at.month())
  await status(page).selectOption('Pagado')
  await expect(status(page)).toHaveValue('Pagado')

  await page.goto(at.debt(id))
  await expect(history(page)).toContainText('Cuota 5')
  await page.getByRole('button', { name: 'Deshacer último' }).click()
  await expect(history(page)).toHaveCount(0)

  await page.goto(at.month())
  await expect(status(page)).toHaveValue('Pendiente')
})

test('paying in the debt marks the month, and going back to Pendiente there undoes it', async ({ page }) => {
  const at = await setup()
  const id = await newDebt(at.board)
  await page.goto(at.debt(id))
  await page.getByRole('button', { name: 'Registrar pago' }).click()
  await expect(history(page)).toContainText('Cuota 5')

  await page.goto(at.month())
  await expect(status(page)).toHaveValue('Pagado')
  await status(page).selectOption('Pendiente')
  await expect(status(page)).toHaveValue('Pendiente')
  await page.goto(at.debt(id))
  await expect(page.getByRole('button', { name: 'Registrar pago' })).toBeVisible()
  await expect(history(page)).toHaveCount(0)
})

test('a later cuota cannot be paid before the earlier one', async ({ page }, info) => {
  const at = await setup({ months: 2 })
  await newDebt(at.board)
  await page.goto(at.month(1))
  await status(page).selectOption('Pagado')
  await expect(page.getByRole('alert')).toContainText('primero paga la cuota de')
  await expect(status(page)).toHaveValue('Pendiente')
  await snapshot(page, info, 'out-of-order')
})

test('a first payment next month leaves the current month without the cuota', async ({ page }) => {
  const at = await setup({ months: 2 })
  await page.goto(at.debts)
  const add = await fillDebt(page, 'next')
  await add.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByRole('link', { name: DEBT })).toBeVisible()

  await page.goto(at.month(0))
  await expect(fixed(page)).toBeVisible()
  await expect(fixedRow(page)).toHaveCount(0)
  await page.goto(at.month(1))
  await expect(fixedRow(page)).toContainText('300.000')
})

test('Plan Mensual keeps its gastos fijos in order of the day, the debt among them', async ({ page }) => {
  const at = await setup({ months: 0 })
  for (const [concept, dueDay] of [['Arriendo e2e', 20], ['Internet e2e', 2]] as const) {
    await post(api, `/api/boards/${at.board}/templates/fixed`, { category: 'Vivienda', concept, dueDay, defaultAmount: 100_000, active: true })
  }
  await newDebt(at.board, { dueDay: 10 })
  await page.goto(at.plan)
  const rows = page.getByRole('region', { name: 'Gastos fijos' }).getByRole('row')
  const order = () => rows.evaluateAll((all) => all.slice(1).map((r) => r.querySelector<HTMLInputElement>('input[aria-label="Concepto"]')?.value ?? r.textContent))
  await expect.poll(order).toEqual([expect.stringContaining('Internet e2e'), expect.stringContaining(DEBT), expect.stringContaining('Arriendo e2e')])

  await rows.nth(1).getByRole('slider', { name: 'Día' }).fill('28')
  await rows.nth(1).getByRole('button', { name: 'Guardar' }).click()
  const last = [expect.stringContaining(DEBT), expect.stringContaining('Arriendo e2e'), expect.stringContaining('Internet e2e')]
  await expect.poll(order).toEqual(last)
  await page.reload()
  await expect.poll(order).toEqual(last)
})

const box = async (l: Locator) => (await l.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }
const right = async (l: Locator) => { const b = await box(l); return Math.round(b.x + b.width) }

test('the cuota row looks like the other rows: same date, same amount alignment, same height', async ({ page }, info) => {
  const at = await setup()
  const { year, month } = monthFromNow(0)
  await post(api, `/api/boards/${at.board}/fixed-expenses`, {
    monthId: at.monthId, category: 'Vivienda', concept: 'Arriendo propio', dueDate: `${year}-${String(month).padStart(2, '0')}-20`, amount: 1_500_000, status: 'Pendiente',
  })
  await post(api, `/api/boards/${at.board}/templates/fixed`, { category: 'Vivienda', concept: 'Arriendo propio', dueDay: 20, defaultAmount: 1_500_000, active: true })
  await newDebt(at.board, { dueDay: 10 })

  await page.goto(at.month())
  const own = fixedRow(page, 'Arriendo propio')
  const cuota = fixedRow(page)
  await expect(cuota).toBeVisible()
  const ownDate = own.locator('input[type="date"]')
  const cuotaDate = cuota.locator('input[type="date"]')
  expect(await cuotaDate.evaluate((e: HTMLInputElement) => e.value)).toMatch(/^\d{4}-\d{2}-10$/)
  expect(await cuotaDate.evaluate((e: HTMLInputElement) => e.type)).toBe(await ownDate.evaluate((e: HTMLInputElement) => e.type))
  expect(await cuotaDate.evaluate((e) => getComputedStyle(e).fontFamily)).toBe(await ownDate.evaluate((e) => getComputedStyle(e).fontFamily))
  expect((await box(cuotaDate)).x).toBe((await box(ownDate)).x)
  expect(await right(cuota.getByText('300.000'))).toBe(await right(own.getByLabel('Monto')))
  expect((await box(cuota)).height).toBe((await box(own)).height)
  await snapshot(page, info, 'month-rows')

  await page.goto(at.plan)
  const rows = page.getByRole('region', { name: 'Gastos fijos' }).getByRole('row')
  const ownPlan = rows.filter({ has: page.getByLabel('Concepto') })
  const cuotaPlan = planRow(page)
  expect(await right(cuotaPlan.getByText('300.000'))).toBe(await right(ownPlan.getByLabel('Monto')))
  expect((await box(cuotaPlan.getByLabel('Día'))).x).toBe((await box(ownPlan.getByLabel('Día'))).x)
  expect((await box(cuotaPlan)).height).toBe((await box(ownPlan)).height)
  await snapshot(page, info, 'plan-rows')
})

test('editing a debt changes the pending cuota and leaves the paid one', async ({ page }) => {
  const at = await setup({ months: 2 })
  const id = await newDebt(at.board)
  await page.goto(at.month(0))
  await status(page).selectOption('Pagado')
  await expect(status(page)).toHaveValue('Pagado')

  await page.goto(at.debt(id))
  await page.getByRole('button', { name: 'Editar', exact: true }).click()
  const edit = page.getByRole('dialog', { name: 'Editar deuda' })
  const cuota = edit.getByLabel('Valor de la cuota')
  // Focusing swaps the formatted amount for its digits, which drops the selection fill() would replace.
  await cuota.focus()
  await cuota.fill('450000')
  await expect(cuota).toHaveValue('450.000')
  await edit.getByRole('button', { name: 'Guardar' }).click()
  await expect(edit).toBeHidden()

  await page.goto(at.month(0))
  await expect(fixedRow(page)).toContainText('300.000')
  await page.goto(at.month(1))
  await expect(fixedRow(page)).toContainText('450.000')
})

test('paying off a debt with an abono removes its pending cuotas', async ({ page }) => {
  const at = await setup()
  const id = await newDebt(at.board)
  await page.goto(at.debt(id))
  await page.getByRole('button', { name: 'Abono extraordinario' }).click()
  const abono = page.getByRole('dialog', { name: 'Abono extraordinario' })
  await abono.getByLabel('Valor del abono').fill('9000000')
  await abono.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByText('Deuda pagada')).toBeVisible()

  await page.goto(at.month())
  await expect(fixed(page)).toBeVisible()
  await expect(fixedRow(page)).toHaveCount(0)
})

test('deleting a debt keeps what was paid as an ordinary expense', async ({ page }) => {
  const at = await setup({ months: 2 })
  const id = await newDebt(at.board)
  await page.goto(at.month(0))
  await status(page).selectOption('Pagado')
  await expect(status(page)).toHaveValue('Pagado')

  await page.goto(at.debt(id))
  await page.getByRole('button', { name: 'Eliminar' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Eliminar' }).click()
  await expect(page).toHaveURL(/\/deudas$/)

  await page.goto(at.month(0))
  await expect(fixedRow(page).getByRole('button', { name: 'Eliminar' })).toBeVisible()
  await expect(status(page)).toHaveValue('Pagado')
  await page.goto(at.month(1))
  await expect(fixed(page)).toBeVisible()
  await expect(fixedRow(page)).toHaveCount(0)
  await page.goto(at.plan)
  await expect(page.getByRole('heading', { name: 'Plan Mensual' })).toBeVisible()
  await expect(planRow(page)).toHaveCount(0)
})

test('a payment in a closed month is only undone after reopening it', async ({ page }, info) => {
  const at = await setup()
  const id = await newDebt(at.board)
  await page.goto(at.month())
  await status(page).selectOption('Pagado')
  await expect(status(page)).toHaveValue('Pagado')
  await page.getByRole('button', { name: 'Cerrar mes' }).click()
  const close = page.getByRole('dialog', { name: 'Cerrar mes' })
  await close.getByLabel(/mes siguiente/i).check()
  await close.getByRole('button', { name: 'Cerrar mes' }).click()
  await expect(page.getByRole('region', { name: 'Reporte de cierre' })).toBeVisible()

  await page.goto(at.debt(id))
  await page.getByRole('button', { name: 'Deshacer último' }).click()
  await expect(page.getByRole('alert')).toContainText('mes cerrado')
  await expect(history(page)).toContainText('Cuota 5')
  await snapshot(page, info, 'undo-blocked')

  await page.goto(at.month())
  await page.getByRole('button', { name: 'Reabrir mes' }).click()
  await expect(page.getByRole('button', { name: 'Cerrar mes' })).toBeVisible()
  await page.goto(at.debt(id))
  await page.getByRole('button', { name: 'Deshacer último' }).click()
  await expect(history(page)).toHaveCount(0)
})

test('the first-run guide says that debts add their cuotas by themselves', async ({ page }, info) => {
  const board = await ownBoard('Guía deudas')
  const setTourDone = (done: boolean) => api.put('/api/auth/tour', { data: { done } })
  await setTourDone(false)
  try {
    await page.goto(`/tableros/${board}`)
    const guide = (title: string) => page.getByRole('dialog', { name: `Guía: ${title}` })
    await guide('Tus ingresos').getByLabel('Fuente').fill('Salario')
    await guide('Tus ingresos').getByLabel('Monto').fill('100000')
    await guide('Tus ingresos').getByRole('button', { name: 'Agregar ingreso' }).click()
    await guide('Tus ingresos').getByRole('button', { name: 'Siguiente' }).click()
    await expect(guide('Tus gastos fijos')).toContainText('al registrarlas en Deudas aparecen solas')
    await snapshot(page, info, 'guide-fixed-step')
  } finally {
    await setTourDone(true)
  }
})

test.describe('on a phone', () => {
  test.use(PHONE)

  test('the cuota leads to its debt, and can only be marked paid', async ({ page }, info) => {
    const at = await setup()
    await newDebt(at.board)
    await page.goto(at.month())
    await page.getByRole('tab', { name: 'Fijos', exact: true }).click()
    await page.getByRole('tabpanel').getByRole('button', { name: new RegExp(DEBT) }).click()
    const sheet = page.getByRole('dialog', { name: DEBT })
    await expect(sheet.getByRole('button', { name: /^Marcar como pagado/ })).toBeVisible()
    await expect(sheet.getByRole('button', { name: 'No aplica este mes' })).toHaveCount(0)
    await expect(sheet.getByRole('button', { name: 'Eliminar' })).toHaveCount(0)
    await expect(sheet.getByRole('textbox')).toHaveCount(0)
    await snapshot(page, info, 'phone-cuota-sheet')

    await page.goto(at.plan)
    await page.getByRole('tab', { name: 'Fijos', exact: true }).click()
    await snapshot(page, info, 'phone-plan')
    await page.getByRole('tabpanel').getByRole('link', { name: new RegExp(DEBT) }).click()
    await expect(page).toHaveURL(/\/deudas\/\d+$/)
  })
})

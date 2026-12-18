import { type APIRequestContext, expect, type Page, request, test } from '@playwright/test'
import { APP_URL, bob, owner, stateFile } from './accounts'

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }

test.use({ ...PHONE, storageState: stateFile('owner') })

// The browser runs on Bogotá time, so "the current month" has to be Bogotá's too.
const NOW = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Bogota' }))
let api: APIRequestContext
let board: number

async function post<T>(url: string, data: unknown): Promise<T> {
  const res = await api.post(url, { data })
  expect(res.ok(), `${url}: ${res.status()}`).toBeTruthy()
  return (await res.json()) as T
}

const today = `${NOW.getFullYear()}-${String(NOW.getMonth() + 1).padStart(2, '0')}-${String(NOW.getDate()).padStart(2, '0')}`

async function newBoard(name: string) {
  const { id } = await post<{ id: number }>('/api/boards', { name: `${name} ${Date.now()}`, icon: 'home' })
  const { month } = await post<{ month: { id: number } }>(`/api/boards/${id}/months`, {
    year: NOW.getFullYear(), month: NOW.getMonth() + 1, copyPrevious: false,
    frequency: 'Mensual', aporte1: 1_200_000, aporte2: 0, savingsBase: 0,
  })
  return { id, month: month.id }
}

let monthId: number

test.beforeAll(async () => {
  api = await request.newContext({ baseURL: APP_URL, storageState: stateFile('owner') })
  const created = await newBoard('Móvil')
  board = created.id
  monthId = created.month
  const base = `/api/boards/${board}`
  await post(`${base}/incomes`, { monthId, source: 'Salario de prueba', amount: 5_200_000, status: 'Pendiente' })
  await post(`${base}/fixed-expenses`, { monthId, category: 'Vivienda', concept: 'Arriendo de prueba', dueDate: today, amount: 1_500_000, status: 'Pendiente' })
  await post(`${base}/variable-expenses`, { monthId, date: today, concept: 'Mercado de prueba', category: 'Comida', amount: 312_000 })
  await post(`${base}/debts`, {
    name: 'Crédito de prueba', entity: 'Banco Ejemplo', originalAmount: 24_000_000, balance: 18_400_000, rate: 16.5,
    rateType: 'EA', payment: 620_000, insurance: 18_000, nextNumber: 13, totalCuotas: 48, dueDay: 5,
  })
})
test.afterAll(async () => {
  await api.dispose()
})

const bar = (page: Page) => page.getByRole('navigation', { name: 'Funciones' })
const topBar = (page: Page) => page.getByRole('banner')

async function expectPhoneLayout(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, 'sideways overflow in px').toBeLessThanOrEqual(0)
  await expect(bar(page)).toBeInViewport({ ratio: 1 })
  const box = await bar(page).boundingBox()
  expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(PHONE.viewport.height)
}

const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true })
const panel = (page: Page) => page.getByRole('tabpanel')
const row = (page: Page, name: string) => panel(page).getByRole('button', { name: new RegExp(name) })
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true })

test('a board opens on the current month, and its name opens the list', async ({ page }) => {
  await page.goto(`/tableros/${board}`)
  await expect(page).toHaveURL(new RegExp(`/meses/${monthId}$`))
  await expect(tab(page, 'Día a día')).toHaveAttribute('aria-selected', 'true')
  await expectPhoneLayout(page)

  await page.getByRole('link', { name: /ver todos los meses/ }).click()
  await expect(page.getByRole('heading', { name: 'Meses', exact: true })).toBeVisible()
  await expectPhoneLayout(page)
  await page.getByRole('main').getByRole('listitem').getByRole('link').click()
  await expect(page).toHaveURL(new RegExp(`/meses/${monthId}$`))

  await topBar(page).getByRole('link', { name: 'Volver a Meses' }).click()
  await expect(page).toHaveURL(new RegExp(`/tableros/${board}/meses$`))
})

test('every tab of the month fits the screen', async ({ page }) => {
  await page.goto(`/tableros/${board}`)
  for (const [name, content] of [['Día a día', 'Mercado de prueba'], ['Fijos', 'Arriendo de prueba'], ['Ingresos', 'Salario de prueba'], ['Ahorro', 'Ahorro posible']]) {
    await tab(page, name).click()
    await expect(panel(page)).toContainText(content)
    await expectPhoneLayout(page)
  }
})

test('a fixed expense is marked paid from its sheet, and undone', async ({ page }) => {
  await page.goto(`/tableros/${board}`)
  await tab(page, 'Fijos').click()
  await row(page, 'Arriendo de prueba').click()
  await sheet(page, 'Arriendo de prueba').getByRole('button', { name: /^Marcar como pagado/ }).click()
  await expect(row(page, 'Arriendo de prueba')).toContainText('Pagado')

  await page.getByRole('button', { name: 'Deshacer' }).click()
  await expect(row(page, 'Arriendo de prueba')).toContainText('Pendiente')
})

test('an income is marked received and stays so after a reload', async ({ page }) => {
  const source = `Extra ${Date.now()}`
  await page.goto(`/tableros/${board}`)
  await tab(page, 'Ingresos').click()
  await page.getByRole('button', { name: 'Agregar ingreso' }).click()
  const add = sheet(page, 'Nuevo ingreso')
  await add.getByLabel('Fuente').fill(source)
  await add.getByLabel('Monto').fill('250000')
  await add.getByRole('button', { name: 'Guardar' }).click()

  await row(page, source).click()
  await sheet(page, source).getByRole('button', { name: /^Marcar como recibido/ }).click()
  await page.reload()
  await tab(page, 'Ingresos').click()
  await expect(row(page, source)).toContainText('Recibido')
})

test('a daily expense is added, edited and deleted', async ({ page }) => {
  const concept = `Cine ${Date.now()}`
  await page.goto(`/tableros/${board}`)
  await page.getByRole('button', { name: 'Agregar gasto', exact: true }).click()
  const add = sheet(page, 'Nuevo gasto')
  await add.getByLabel('Concepto').fill(concept)
  await add.getByLabel('Monto').fill('54000')
  await add.getByRole('button', { name: 'Guardar' }).click()
  await expect(row(page, concept)).toContainText('54.000')

  await row(page, concept).click()
  await sheet(page, concept).getByLabel('Monto').fill('61000')
  await sheet(page, concept).getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(row(page, concept)).toContainText('61.000')

  await row(page, concept).click()
  await sheet(page, concept).getByRole('button', { name: 'Eliminar' }).click()
  await page.getByRole('dialog', { name: 'Confirmar eliminación' }).getByRole('button', { name: 'Eliminar' }).click()
  await expect(row(page, concept)).toHaveCount(0)
})

test('the savings goal is set from its sheet', async ({ page }) => {
  await page.goto(`/tableros/${board}`)
  await tab(page, 'Ahorro').click()
  await page.getByRole('button', { name: 'Cambiar meta' }).click()
  await sheet(page, 'Meta de ahorro').getByLabel('Monto').fill('3000000')
  await sheet(page, 'Meta de ahorro').getByRole('button', { name: 'Guardar' }).click()
  await expect(panel(page)).toContainText('% de la meta')
})

test('a month is created from the list and opened', async ({ page }) => {
  const { id } = await post<{ id: number }>('/api/boards', { name: `Nuevo ${Date.now()}`, icon: 'home' })
  const before = new Date(NOW.getFullYear(), NOW.getMonth() - 1, 1)
  await post(`/api/boards/${id}/months`, {
    year: before.getFullYear(), month: before.getMonth() + 1, copyPrevious: false,
    frequency: 'Mensual', aporte1: 1_000_000, aporte2: 0, savingsBase: 0,
  })

  await page.goto(`/tableros/${id}`)
  await expectPhoneLayout(page)
  await page.getByRole('button', { name: 'Crear', exact: true }).click()
  await expect(page).toHaveURL(/\/meses\/\d+$/)
  await expect(tab(page, 'Día a día')).toHaveAttribute('aria-selected', 'true')
})

test('a payment notice opens the fixed expenses of the month on screen', async ({ page }) => {
  const other = await newBoard('Avisos')
  const concept = `Internet ${Date.now()}`
  await post(`/api/boards/${other.id}/fixed-expenses`, {
    monthId: other.month, category: 'Servicios', concept, dueDate: today, amount: 90_000, status: 'Pendiente',
  })
  await page.goto(`/tableros/${other.id}/meses/${other.month}`)
  await expect(tab(page, 'Día a día')).toHaveAttribute('aria-selected', 'true')

  const inbox = page.getByRole('dialog', { name: 'Avisos' })
  const notice = inbox.getByRole('link', { name: new RegExp(concept) })
  await expect(async () => {
    await page.reload()
    await bar(page).getByRole('button', { name: /^Avisos/ }).click()
    await expect(notice).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 20_000 })
  await notice.click()
  await expect(tab(page, 'Fijos')).toHaveAttribute('aria-selected', 'true')
  await expect(row(page, concept)).toBeVisible()
})

test('a view-only board shows its month without ways to change it', async ({ browser }) => {
  const other = await newBoard('Solo ver')
  await post(`/api/boards/${other.id}/variable-expenses`, { monthId: other.month, date: today, concept: 'Pan de prueba', category: 'Comida', amount: 8_000 })
  const shared = await api.put(`/api/boards/${other.id}/shares`, { data: { email: bob.username, mode: 'view' } })
  expect(shared.ok()).toBeTruthy()

  const context = await browser.newContext({ ...PHONE, baseURL: APP_URL, storageState: stateFile('bob') })
  const page = await context.newPage()
  await page.goto(`/tableros/${other.id}/meses/${other.month}`)
  await expect(page.getByRole('tablist')).toBeVisible()
  await expectPhoneLayout(page)
  await expect(page.getByRole('button', { name: /^Agregar|^Cerrar mes/ })).toHaveCount(0)
  await row(page, 'Pan de prueba').click()
  await expect(sheet(page, 'Pan de prueba').getByRole('button')).toHaveCount(1)
  await context.close()
})

test('a month is closed and reopened from the end of its page', async ({ page }) => {
  const other = await newBoard('Cierre')
  await page.goto(`/tableros/${other.id}`)
  await page.getByRole('button', { name: 'Cerrar mes' }).click()
  await page.getByRole('dialog', { name: 'Cerrar mes' }).getByRole('button', { name: 'Cerrar mes' }).click()
  await expect(page.getByRole('region', { name: 'Reporte de cierre' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Agregar gasto' })).toHaveCount(0)
  await expectPhoneLayout(page)

  await page.getByRole('button', { name: 'Reabrir mes' }).click()
  await expect(page.getByRole('button', { name: 'Agregar gasto', exact: true })).toBeVisible()
})

test('the bottom bar reaches Plan Mensual, Deudas and back', async ({ page }) => {
  await page.goto(`/tableros/${board}`)

  await bar(page).getByRole('link', { name: 'Plan Mensual' }).click()
  await expect(page.getByRole('heading', { name: 'Plan Mensual' })).toBeVisible()
  await expectPhoneLayout(page)

  await bar(page).getByRole('link', { name: 'Deudas' }).click()
  await expect(page.getByRole('link', { name: 'Crédito de prueba' })).toBeVisible()
  await expectPhoneLayout(page)

  await bar(page).getByRole('link', { name: 'Meses' }).click()
  await expect(page).toHaveURL(new RegExp(`/meses/${monthId}$`))
})

test('a recurring expense is added, edited and deleted from its tab', async ({ page }) => {
  const concept = `Gimnasio ${Date.now()}`
  await page.goto(`/tableros/${board}/plantillas`)
  await expect(page.getByRole('table')).toHaveCount(0)
  await tab(page, 'Fijos').click()
  await page.getByRole('button', { name: 'Agregar gasto fijo' }).click()
  const add = sheet(page, 'Nuevo gasto fijo')
  await add.getByLabel('Concepto').fill(concept)
  await add.getByLabel('Monto').fill('90000')
  await add.getByRole('button', { name: 'Guardar' }).click()
  await expect(row(page, concept)).toContainText('90.000')
  await expectPhoneLayout(page)

  await row(page, concept).click()
  await sheet(page, concept).getByLabel('Monto').fill('95000')
  await sheet(page, concept).getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(row(page, concept)).toContainText('95.000')

  await row(page, concept).click()
  await sheet(page, concept).getByRole('button', { name: 'Eliminar' }).click()
  await page.getByRole('dialog', { name: 'Confirmar eliminación' }).getByRole('button', { name: 'Eliminar' }).click()
  await expect(row(page, concept)).toHaveCount(0)
})

test('the budget and the savings are saved from their tabs', async ({ page }) => {
  const other = await newBoard('Plantillas')
  await page.goto(`/tableros/${other.id}/plantillas`)
  await tab(page, 'Presupuesto').click()
  await page.getByRole('button', { name: 'Guardar presupuesto' }).click()
  await expectPhoneLayout(page)
  await tab(page, 'Ahorro').click()
  await page.getByLabel('Meta de ahorro', { exact: true }).fill('2000000')
  await page.getByRole('button', { name: 'Guardar ahorro' }).click()
  await expectPhoneLayout(page)
  await page.reload()
  await tab(page, 'Ahorro').click()
  await expect(page.getByLabel('Meta de ahorro', { exact: true })).toHaveValue(/2\.000\.000/)
})

test('the month list keeps the form behind a button once the current month exists', async ({ page }) => {
  await page.goto(`/tableros/${board}/meses`)
  await expect(page.getByRole('button', { name: 'Crear', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Crear otro mes' }).click()
  await expect(page.getByRole('button', { name: 'Crear', exact: true })).toBeVisible()
  await expectPhoneLayout(page)
})

test('the boards and their sharing fill the screen', async ({ page }) => {
  const name = `Viaje ${Date.now()}`
  await page.goto(`/tableros/${board}`)
  await topBar(page).getByRole('button', { name: /^Tablero:/ }).click()
  await page.getByRole('button', { name: 'Administrar tableros' }).click()
  const boards = page.getByRole('dialog', { name: 'Tableros' })
  expect(await boards.boundingBox()).toMatchObject({ x: 0, y: 0, width: PHONE.viewport.width, height: PHONE.viewport.height })
  await boards.getByLabel('Nuevo tablero').fill(name)
  await boards.getByRole('button', { name: 'Crear', exact: true }).click()

  await topBar(page).getByRole('button', { name: /^Tablero:/ }).click()
  await page.getByRole('button', { name: 'Administrar tableros' }).click()
  await boards.getByRole('button', { name: `Compartir ${name}` }).click()
  const share = page.getByRole('dialog', { name: `Compartir ${name}` })
  await share.getByLabel('Usuario').fill(bob.username)
  await share.getByRole('button', { name: 'Compartir', exact: true }).click()
  await expect(share.getByRole('button', { name: `Quitar a ${bob.username}` })).toBeVisible()
})

test('the first-run guide walks the tabs to the first month', async ({ page }) => {
  const { id } = await post<{ id: number }>('/api/boards', { name: `Guía ${Date.now()}`, icon: 'home' })
  const setTourDone = (done: boolean) => api.put('/api/auth/tour', { data: { done } })
  await setTourDone(false)
  try {
    await page.goto(`/tableros/${id}`)
    const guide = (title: string) => page.getByRole('dialog', { name: `Guía: ${title}` })
    for (const [title, name, field, button] of [
      ['Tus ingresos', 'Ingresos', 'Fuente', 'Agregar ingreso'],
      ['Tus gastos fijos', 'Fijos', 'Concepto', 'Agregar gasto fijo'],
    ]) {
      await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true')
      await guide(title).getByLabel(field).fill('De la guía')
      await guide(title).getByLabel('Monto').fill('100000')
      await guide(title).getByRole('button', { name: button }).click()
      await guide(title).getByRole('button', { name: 'Siguiente' }).click()
    }
    await expect(tab(page, 'Presupuesto')).toHaveAttribute('aria-selected', 'true')
    await guide('Presupuesto para Gastos del día a día').getByRole('button', { name: 'Guardar presupuesto' }).click()
    await guide('Presupuesto para Gastos del día a día').getByRole('button', { name: 'Siguiente' }).click()
    await expect(tab(page, 'Ahorro')).toHaveAttribute('aria-selected', 'true')
    await guide('Tu ahorro').getByRole('button', { name: 'Guardar ahorro' }).click()
    await guide('Tu ahorro').getByRole('button', { name: 'Crear mi primer mes' }).click()
    await expect(guide('Crea tu primer mes')).toBeVisible()
    await page.getByRole('button', { name: 'Crear', exact: true }).click()
    await guide('Así llevas tu mes').getByRole('button', { name: 'Entendido' }).click()
    await expect(tab(page, 'Día a día')).toBeVisible()
  } finally {
    await setTourDone(true)
  }
})

async function newDebt(name: string) {
  const { debt } = await post<{ debt: { id: number } }>(`/api/boards/${board}/debts`, {
    name, entity: 'Banco Ejemplo', originalAmount: 12_000_000, balance: 9_000_000, rate: 1.5, rateType: 'MV',
    payment: 300_000, insurance: 10_000, nextNumber: 5, totalCuotas: 48, dueDay: 5,
  })
  return `/tableros/${board}/deudas/${debt.id}`
}

test('a debt has one line per cuota, each with its parts behind a tap', async ({ page }) => {
  await page.goto(`/tableros/${board}/deudas`)
  await expectPhoneLayout(page)
  await page.getByRole('link', { name: 'Crédito de prueba' }).click()

  const cuotas = page.getByRole('region', { name: 'Tabla de amortización' })
  await expect(page.getByRole('table')).toHaveCount(0)
  await cuotas.getByRole('button', { name: /^Cuota 13 / }).click()
  await expect(cuotas.getByText('Saldo después')).toBeVisible()
  await expectPhoneLayout(page)
  await cuotas.getByRole('button', { name: /restantes$/ }).click()
  await expect(cuotas.getByRole('button', { name: /^Cuota 20 / })).toBeVisible()
  await expectPhoneLayout(page)

  await topBar(page).getByRole('link', { name: 'Volver a Deudas' }).click()
  await expect(page).toHaveURL(/\/deudas$/)
})

test('a payment is confirmed before it is recorded, and undone', async ({ page }) => {
  await page.goto(await newDebt(`Moto ${Date.now()}`))
  await page.getByRole('button', { name: 'Registrar pago' }).click()
  await sheet(page, 'Registrar pago').getByRole('button', { name: /^Confirmar pago/ }).click()
  const history = page.getByRole('region', { name: 'Historial' })
  await expect(history).toContainText('Cuota 5')

  await page.getByRole('button', { name: 'Deshacer', exact: true }).click()
  await expect(history).toHaveCount(0)
})

test('a debt cuota is in the fixed expenses, and paying it there pays the debt', async ({ page }) => {
  const name = `Cuota ${Date.now()}`
  const debtPage = await newDebt(name)
  await page.goto(`/tableros/${board}/meses/${monthId}`)
  await tab(page, 'Fijos').click()
  await row(page, name).click()
  await sheet(page, name).getByRole('button', { name: /^Marcar como pagado/ }).click()
  await expect(row(page, name)).toContainText('Pagado')

  await page.goto(debtPage)
  await expect(page.getByRole('region', { name: 'Historial' })).toContainText('Cuota 5')
})

test('an abono is recorded and undone from the history', async ({ page }) => {
  await page.goto(await newDebt(`Nevera ${Date.now()}`))
  await page.getByRole('button', { name: 'Abono extraordinario' }).click()
  const form = sheet(page, 'Abono extraordinario')
  await form.getByLabel('Valor del abono').fill('500000')
  await form.getByRole('button', { name: 'Guardar' }).click()
  const history = page.getByRole('region', { name: 'Historial' })
  await expect(history).toContainText('Abono extraordinario')

  await history.getByRole('button', { name: 'Deshacer último' }).click()
  await page.getByRole('dialog', { name: 'Deshacer el último movimiento' }).getByRole('button', { name: 'Deshacer' }).click()
  await expect(history).toHaveCount(0)
})

test('a debt is added, edited and deleted', async ({ page }) => {
  const name = `Sofá ${Date.now()}`
  await page.goto(`/tableros/${board}/deudas`)
  await page.getByRole('button', { name: 'Agregar deuda' }).click()
  const add = sheet(page, 'Nueva deuda')
  await add.getByLabel('Nombre').fill(name)
  await add.getByLabel('Monto original').fill('2000000')
  await add.getByLabel('Saldo actual').fill('2000000')
  await add.getByLabel('Tasa de interés (%)').fill('0')
  await add.getByLabel('Valor de la cuota').fill('200000')
  await add.getByRole('button', { name: 'Guardar' }).click()

  await page.getByRole('link', { name }).click()
  await page.getByRole('button', { name: 'Editar deuda' }).click()
  await sheet(page, 'Editar deuda').getByLabel('Nombre').fill(`${name} nuevo`)
  await sheet(page, 'Editar deuda').getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${name} nuevo`)
  await expectPhoneLayout(page)

  await page.getByRole('button', { name: 'Eliminar deuda' }).click()
  await page.getByRole('dialog', { name: 'Confirmar eliminación' }).getByRole('button', { name: 'Eliminar' }).click()
  await expect(page).toHaveURL(/\/deudas$/)
  await expect(page.getByRole('link', { name: `${name} nuevo` })).toHaveCount(0)
})

test('the inbox opens from the bottom bar and closes again', async ({ page }) => {
  await page.goto(`/tableros/${board}`)
  await bar(page).getByRole('button', { name: /^Avisos/ }).click()
  const panel = page.getByRole('dialog', { name: 'Avisos' })
  await expect(panel).toBeVisible()
  await panel.getByRole('button', { name: 'Cerrar' }).click()
  await expect(panel).toBeHidden()
})

test('turning the phone sideways keeps what was being typed', async ({ page }) => {
  await page.goto(`/tableros/${board}/deudas`)
  await page.getByRole('button', { name: 'Agregar deuda' }).click()
  const name = page.getByRole('dialog', { name: 'Nueva deuda' }).getByLabel('Nombre')
  await name.fill('Lavadora')

  await page.setViewportSize({ width: PHONE.viewport.height, height: PHONE.viewport.width })
  await expect(page.locator('aside')).toBeAttached()
  await expect(name).toHaveValue('Lavadora')
  await page.setViewportSize(PHONE.viewport)
  await expect(name).toHaveValue('Lavadora')
})

test('turning the phone sideways keeps an add sheet and the chosen tab', async ({ page }) => {
  await page.goto(`/tableros/${board}/meses/${monthId}`)
  await tab(page, 'Ingresos').click()
  await page.getByRole('button', { name: 'Agregar ingreso' }).click()
  const source = sheet(page, 'Nuevo ingreso').getByLabel('Fuente')
  await source.fill('Venta')

  await page.setViewportSize({ width: PHONE.viewport.height, height: PHONE.viewport.width })
  await expect(page.locator('aside')).toBeAttached()
  await expect(source).toHaveValue('Venta')

  await sheet(page, 'Nuevo ingreso').getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByRole('tab')).toHaveCount(0)
  await page.setViewportSize(PHONE.viewport)
  await expect(tab(page, 'Ingresos')).toHaveAttribute('aria-selected', 'true')
})

test('the board selector switches boards from the top bar', async ({ page }) => {
  await page.goto(`/tableros/${board}/deudas`)
  await topBar(page).getByRole('button', { name: /^Tablero:/ }).click()
  await page.getByRole('list', { name: 'Tableros' }).getByRole('link', { name: 'Personal' }).click()

  await expect(page).not.toHaveURL(new RegExp(`/tableros/${board}/`))
  await expect(page).toHaveURL(/\/tableros\/\d+\/deudas$/)
})

// Its own sign-in: signing out revokes the session, which the other specs share through the saved state.
test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('signs in, and out again from the account button', async ({ page }) => {
    await page.goto('/')
    await page.getByLabel('Usuario').fill(bob.username)
    await page.getByLabel('Contraseña').fill(bob.next)
    await page.getByRole('button', { name: 'Entrar' }).click()

    await topBar(page).getByRole('button', { name: 'Cuenta' }).click()
    await expect(topBar(page).getByText(bob.username, { exact: true })).toBeVisible()
    await expect(page.getByText(owner.username)).toHaveCount(0)
    await page.getByRole('button', { name: 'Cerrar sesión' }).click()
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible()
  })
})

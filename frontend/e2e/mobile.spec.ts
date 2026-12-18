import { type APIRequestContext, expect, type Page, request, test } from '@playwright/test'
import { APP_URL, bob, owner, stateFile } from './accounts'

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }

test.use({ ...PHONE, storageState: stateFile('owner') })

const NOW = new Date()
let api: APIRequestContext
let board: number

async function post<T>(url: string, data: unknown): Promise<T> {
  const res = await api.post(url, { data })
  expect(res.ok(), `${url}: ${res.status()}`).toBeTruthy()
  return (await res.json()) as T
}

test.beforeAll(async () => {
  api = await request.newContext({ baseURL: APP_URL, storageState: stateFile('owner') })
  board = (await post<{ id: number }>('/api/boards', { name: `Móvil ${Date.now()}`, icon: 'home' })).id
  const base = `/api/boards/${board}`
  const { month } = await post<{ month: { id: number } }>(`${base}/months`, {
    year: NOW.getFullYear(), month: NOW.getMonth() + 1, copyPrevious: false,
    frequency: 'Mensual', aporte1: 1_200_000, aporte2: 0, savingsBase: 0,
  })
  const day = `${NOW.getFullYear()}-${String(NOW.getMonth() + 1).padStart(2, '0')}-15`
  await post(`${base}/incomes`, { monthId: month.id, source: 'Salario de prueba', amount: 5_200_000, status: 'Pendiente' })
  await post(`${base}/fixed-expenses`, { monthId: month.id, category: 'Vivienda', concept: 'Arriendo de prueba', dueDate: day, amount: 1_500_000, status: 'Pendiente' })
  await post(`${base}/variable-expenses`, { monthId: month.id, date: day, concept: 'Mercado de prueba', category: 'Comida', amount: 312_000 })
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

// The page as a whole never scrolls sideways, and the bar stays at the bottom of the screen.
async function expectPhoneLayout(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, 'sideways overflow in px').toBeLessThanOrEqual(0)
  await expect(bar(page)).toBeInViewport({ ratio: 1 })
  const box = await bar(page).boundingBox()
  expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(PHONE.viewport.height)
}

test('the list of months opens a month', async ({ page }) => {
  await page.goto(`/tableros/${board}`)
  await expect(page.getByRole('heading', { name: 'Meses' })).toBeVisible()
  await expect(bar(page).getByRole('link', { name: 'Meses' })).toHaveAttribute('aria-current', 'page')
  await expectPhoneLayout(page)

  await page.getByRole('main').getByRole('listitem').getByRole('link').click()
  await expect(page).toHaveURL(/\/meses\/\d+/)
})

test('the month page shows its money and the way back', async ({ page }) => {
  await page.goto(`/tableros/${board}`)
  await page.getByRole('main').getByRole('listitem').getByRole('link').click()

  for (const name of ['Ingresos', 'Gastos fijos y personales', 'Otros gastos']) {
    await expect(page.getByRole('region', { name, exact: true })).toBeVisible()
  }
  await expect(page.getByRole('cell', { name: 'Mercado de prueba' })).toBeVisible()
  await expectPhoneLayout(page)

  await topBar(page).getByRole('link', { name: 'Volver a Meses' }).click()
  await expect(page).toHaveURL(new RegExp(`/tableros/${board}$`))
})

test('the bottom bar reaches Recurrentes, Deudas and back', async ({ page }) => {
  await page.goto(`/tableros/${board}`)

  await bar(page).getByRole('link', { name: 'Recurrentes' }).click()
  await expect(page.getByRole('heading', { name: 'Gastos e ingresos recurrentes' })).toBeVisible()
  await expectPhoneLayout(page)

  await bar(page).getByRole('link', { name: 'Deudas' }).click()
  await expect(page.getByRole('link', { name: 'Crédito de prueba' })).toBeVisible()
  await expectPhoneLayout(page)

  await bar(page).getByRole('link', { name: 'Meses' }).click()
  await expect(page.getByRole('heading', { name: 'Meses' })).toBeVisible()
})

test('a debt shows its amortization table and the way back', async ({ page }) => {
  await page.goto(`/tableros/${board}/deudas`)
  await page.getByRole('link', { name: 'Crédito de prueba' }).click()

  await expect(page.getByRole('heading', { level: 1 })).toContainText('Crédito de prueba')
  await expect(page.getByRole('region', { name: 'Tabla de amortización' })).toBeVisible()
  await expectPhoneLayout(page)

  await topBar(page).getByRole('link', { name: 'Volver a Deudas' }).click()
  await expect(page).toHaveURL(/\/deudas$/)
})

test('the inbox opens from the bottom bar and closes again', async ({ page }) => {
  await page.goto(`/tableros/${board}`)
  await bar(page).getByRole('button', { name: /^Avisos/ }).click()
  const panel = page.getByRole('dialog', { name: 'Avisos' })
  await expect(panel).toBeVisible()
  await panel.getByRole('button', { name: 'Cerrar' }).click()
  await expect(panel).toBeHidden()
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

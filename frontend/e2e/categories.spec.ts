import { type APIRequestContext, expect, request, test } from '@playwright/test'
import { APP_URL, stateFile } from './accounts'
import { newBoard, post } from './helpers'

test.use({ storageState: stateFile('owner') })

let api: APIRequestContext
let board = 0

test.beforeAll(async () => {
  api = await request.newContext({ baseURL: APP_URL, storageState: stateFile('owner') })
  board = await newBoard(api, 'Categorías e2e')
  await post(api, `/api/boards/${board}/templates/fixed`, { category: 'Vivienda', concept: 'Mercado del mes', dueDay: 5, defaultAmount: 800_000, active: true })
})

// The account holds a limited number of boards, shared with the other specs.
test.afterAll(async () => {
  await api.delete(`/api/boards/${board}`, { headers: { 'Content-Type': 'application/json' } })
  await api.dispose()
})

test('the category of a plantilla is picked from the list, Mercado included, and kept after a reload', async ({ page }) => {
  await page.goto(`/tableros/${board}/plantillas`)
  const row = page.getByRole('region', { name: 'Gastos fijos' }).getByRole('row').filter({ has: page.getByLabel('Concepto') })
  const category = row.getByLabel('Categoría')
  await expect(category).toHaveValue('Vivienda')
  await expect(category.getByRole('option')).toContainText(['Sin categoría', 'Vivienda', 'Comida', 'Mercado', 'Otra…'])

  await category.selectOption('Mercado')
  await row.getByRole('button', { name: 'Guardar' }).click()
  await page.reload()
  await expect(row.getByLabel('Categoría')).toHaveValue('Mercado')
})

test('a category outside the list is typed after choosing Otra…', async ({ page }) => {
  await page.goto(`/tableros/${board}/plantillas`)
  const row = page.getByRole('region', { name: 'Gastos fijos' }).getByRole('row').filter({ has: page.getByLabel('Concepto') })
  await row.getByLabel('Categoría').selectOption('Otra…')
  await row.getByLabel('Otra categoría').fill('Mascotas')
  await row.getByRole('button', { name: 'Guardar' }).click()
  await page.reload()
  await expect(row.getByLabel('Categoría')).toHaveValue('Mascotas')
})

test('the add dialog offers Mercado too', async ({ page }) => {
  await page.goto(`/tableros/${board}/plantillas`)
  await page.getByRole('button', { name: 'Agregar gasto fijo' }).click()
  await expect(page.getByRole('dialog').getByLabel('Categoría').getByRole('option', { name: 'Mercado' })).toHaveCount(1)
})

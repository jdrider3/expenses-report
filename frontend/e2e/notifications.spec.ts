import { type APIRequestContext, expect, type Page, request, test } from '@playwright/test'
import { APP_URL, bob, stateFile } from './accounts'

test.use({ storageState: stateFile('bob') })

let ownerApi: APIRequestContext
test.beforeAll(async () => {
  ownerApi = await request.newContext({ baseURL: APP_URL, storageState: stateFile('owner') })
})
test.afterAll(async () => {
  await ownerApi.dispose()
})

let counter = 0
async function shareNewBoard(mode: 'view' | 'edit') {
  const name = `Casa e2e ${Date.now()}-${++counter}`
  const board = await ownerApi.post('/api/boards', { data: { name, icon: 'home' } })
  expect(board.ok()).toBeTruthy()
  const { id } = (await board.json()) as { id: number }
  const share = await ownerApi.put(`/api/boards/${id}/shares`, { data: { email: bob.username, mode } })
  expect(share.ok()).toBeTruthy()
  return { id, name, title: `Compartieron el tablero «${name}» contigo` }
}

const bell = (page: Page) => page.getByRole('button', { name: /^Avisos/ })

async function openInbox(page: Page, title: string) {
  await page.goto('/')
  await expect(async () => {
    await page.reload()
    await expect(bell(page)).toHaveAccessibleName(/sin leer/, { timeout: 2000 })
  }).toPass({ timeout: 20_000 })
  await bell(page).click()
  const panel = page.getByRole('dialog', { name: 'Avisos' })
  await expect(panel.getByRole('link', { name: new RegExp(title) })).toBeVisible()
  return panel
}

test('a shared board reaches the bell, opens the board and is marked read', async ({ page }) => {
  const shared = await shareNewBoard('edit')
  const panel = await openInbox(page, shared.title)
  const link = panel.getByRole('link', { name: new RegExp(shared.title) })
  await expect(link.getByRole('img', { name: 'Sin leer' })).toBeVisible()
  await expect(link).toContainText('puedes editarlo')

  await link.click()
  await expect(page).toHaveURL(new RegExp(`/tableros/${shared.id}`))

  await bell(page).click()
  const again = page.getByRole('dialog', { name: 'Avisos' }).getByRole('link', { name: new RegExp(shared.title) })
  await expect(again).toBeVisible()
  await expect(again.getByRole('img', { name: 'Sin leer' })).toHaveCount(0)
})

test('a view-only share says so and lives under the Tableros tab only', async ({ page }) => {
  const shared = await shareNewBoard('view')
  const panel = await openInbox(page, shared.title)
  await expect(panel.getByRole('link', { name: new RegExp(shared.title) })).toContainText('solo puedes verlo')

  await panel.getByRole('tab', { name: 'Pagos' }).click()
  await expect(panel.getByRole('link', { name: new RegExp(shared.title) })).toHaveCount(0)
  await panel.getByRole('tab', { name: 'Tableros' }).click()
  await expect(panel.getByRole('link', { name: new RegExp(shared.title) })).toBeVisible()
})

test('a dismissed notice stays gone after a reload', async ({ page }) => {
  const shared = await shareNewBoard('edit')
  const panel = await openInbox(page, shared.title)
  await panel.getByRole('button', { name: `Descartar: ${shared.title}` }).click()
  await expect(panel.getByRole('link', { name: new RegExp(shared.title) })).toHaveCount(0)

  await page.reload()
  await bell(page).click()
  await expect(page.getByRole('dialog', { name: 'Avisos' })).toBeVisible()
  await expect(page.getByRole('link', { name: new RegExp(shared.title) })).toHaveCount(0)
})

test('the owner gets no notice for a board they shared themselves', async ({ page, browser }) => {
  const shared = await shareNewBoard('edit')
  await openInbox(page, shared.title)

  const ownerCtx = await browser.newContext({ storageState: stateFile('owner') })
  const ownerPage = await ownerCtx.newPage()
  await ownerPage.goto('/')
  await ownerPage.getByRole('button', { name: /^Avisos/ }).click()
  await expect(ownerPage.getByRole('dialog', { name: 'Avisos' })).toBeVisible()
  await expect(ownerPage.getByRole('link', { name: new RegExp(shared.title) })).toHaveCount(0)
  await ownerCtx.close()
})

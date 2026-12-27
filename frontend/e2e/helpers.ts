import { type APIRequestContext, expect } from '@playwright/test'

// The browser runs on Bogotá time, so "the current month" has to be Bogotá's too.
export const NOW = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Bogota' }))

export async function post<T>(api: APIRequestContext, url: string, data: unknown): Promise<T> {
  const res = await api.post(url, { data })
  expect(res.ok(), `${url}: ${res.status()}`).toBeTruthy()
  return (await res.json()) as T
}

/** A month counted from the current one. */
export function monthFromNow(ahead: number) {
  const d = new Date(NOW.getFullYear(), NOW.getMonth() + ahead, 1)
  return { year: d.getFullYear(), month: d.getMonth() + 1 }
}

export async function newMonth(api: APIRequestContext, board: number, ahead = 0) {
  const { month } = await post<{ month: { id: number } }>(api, `/api/boards/${board}/months`, {
    ...monthFromNow(ahead), copyPrevious: false, frequency: 'Mensual', aporte1: 1_200_000, aporte2: 0, savingsBase: 0,
  })
  return month.id
}

export async function newBoard(api: APIRequestContext, name: string) {
  const { id } = await post<{ id: number }>(api, '/api/boards', { name: `${name} ${Date.now()}`, icon: 'home' })
  return id
}

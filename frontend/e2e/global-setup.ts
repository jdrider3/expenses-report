import { mkdirSync } from 'node:fs'
import { type APIRequestContext, expect, request } from '@playwright/test'
import { admin, APP_URL, bob, owner, stateFile } from './accounts'

async function signIn(username: string, password: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: APP_URL })
  const res = await ctx.post('/api/auth/login', { data: { username, password } })
  expect(res.ok(), `login ${username}: ${res.status()}`).toBeTruthy()
  return ctx
}

// Every account starts with a password it must change before the API lets it do anything else.
async function firstLogin(who: 'admin' | 'owner' | 'bob', username: string, from: string, to: string) {
  const first = await signIn(username, from)
  const change = await first.post('/api/auth/password', { data: { current: from, new: to } })
  expect(change.ok(), `password change ${username}: ${change.status()}`).toBeTruthy()
  await first.dispose()
  const ctx = await signIn(username, to)
  if (who !== 'admin') {
    // Otherwise the first-run guide covers the page and swallows every click.
    const tour = await ctx.put('/api/auth/tour', { data: { done: true } })
    expect(tour.ok(), `tour ${username}: ${tour.status()}`).toBeTruthy()
  }
  await ctx.storageState({ path: stateFile(who) })
  return ctx
}

export default async function globalSetup() {
  mkdirSync('e2e/.auth', { recursive: true })
  const adminApi = await firstLogin('admin', admin.username, admin.password, admin.next)
  const created = await adminApi.post('/api/admin/users', { data: { username: bob.username, email: '', role: 'user', passwordless: false } })
  expect(created.ok(), `create ${bob.username}: ${created.status()}`).toBeTruthy()
  const { temporaryPassword } = (await created.json()) as { temporaryPassword: string }
  await adminApi.dispose()

  await (await firstLogin('owner', owner.username, owner.password, owner.next)).dispose()
  await (await firstLogin('bob', bob.username, temporaryPassword, bob.next)).dispose()
}

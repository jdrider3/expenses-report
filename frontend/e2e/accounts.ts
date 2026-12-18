export const APP_URL = 'http://127.0.0.1:4173'
export const API_URL = 'http://127.0.0.1:8090'
export const DB_FILE = 'data/e2e.db'

// Throwaway test values for a database that is deleted on every run; nothing here is a real credential.
export const admin = { username: 'e2e-admin', password: 'E2e-admin-start-1', next: 'E2e-admin-final-1' }
export const owner = { username: 'e2e-owner', password: 'E2e-owner-start-1', next: 'E2e-owner-final-1' }
export const bob = { username: 'bob', next: 'E2e-bob-final-1' }

export const stateFile = (who: 'admin' | 'owner' | 'bob') => `e2e/.auth/${who}.json`

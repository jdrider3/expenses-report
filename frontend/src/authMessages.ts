import { ApiError } from './api'

// Texts shared by the sign-in and change-password forms.
export const TOO_MANY_ATTEMPTS = 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.'
export const SERVER_BUSY = 'El servidor está ocupado. Inténtalo de nuevo en unos segundos.'

// Mirrors auth.MinPasswordLength in backend/internal/auth/auth.go. The server stays the authority; checking here
// only saves a round trip (and an attempt against the rate limit), so keep the two numbers in step.
export const MIN_PASSWORD_LENGTH = 12

// The answer to a throttled or overloaded request, or null for any other failure.
export function throttleMessage(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null
  if (err.status === 429) return TOO_MANY_ATTEMPTS
  if (err.status === 503) return SERVER_BUSY
  return null
}

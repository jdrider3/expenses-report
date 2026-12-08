import { useEffect, useState, type ReactNode } from 'react'

interface Props {
  provider: 'Google' | 'Microsoft'
  logo: ReactNode
  /** The colours the provider's branding guidelines ask for. */
  className: string
}

// "Iniciar sesión con …". It is a link, not a fetch: the provider's sign-in page has to take over the browser window,
// and the server answers /api/auth/<provider>/start with a redirect.
export default function ProviderButton({ provider, logo, className }: Props) {
  const [redirecting, setRedirecting] = useState(false)

  // Coming back with the browser's back button can restore this page as it was left, spinner and all.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) setRedirecting(false) }
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [])

  return (
    <a href={`/api/auth/${provider.toLowerCase()}/start`} onClick={() => setRedirecting(true)} aria-busy={redirecting}
      className={`flex h-12 items-center justify-center gap-3 rounded-xl border px-4 text-sm font-medium ${className}`}>
      {redirecting
        ? <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" aria-hidden="true" />
        : logo}
      {redirecting ? `Redirigiendo a ${provider}…` : `Iniciar sesión con ${provider}`}
    </a>
  )
}

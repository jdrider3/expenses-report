import { type ReactNode, useEffect, useState } from 'react'
import closedPhone from '../assets/landing/closed-phone.webp'
import closed from '../assets/landing/closed.webp'
import debtPhone from '../assets/landing/debt-phone.webp'
import debt from '../assets/landing/debt.webp'
import debtsPhone from '../assets/landing/debts-phone.webp'
import debts from '../assets/landing/debts.webp'
import dialogPhone from '../assets/landing/dialog-phone.webp'
import dialog from '../assets/landing/dialog.webp'
import monthPhone from '../assets/landing/month-phone.webp'
import month from '../assets/landing/month.webp'
import otrosPhone from '../assets/landing/otros-phone.webp'
import otros from '../assets/landing/otros.webp'
import templatesPhone from '../assets/landing/templates-phone.webp'
import templates from '../assets/landing/templates.webp'
import Logo from '../ui/Logo'
import { btn } from '../ui/styles'

// The screenshots show invented data and lenders: never replace them with captures of a real account.
// phone: one part of the same screen, because the whole of it is unreadable on a narrow display.
const FEATURES = [
  { title: 'Tu saldo del mes, de un vistazo', text: 'Ingresos, gastos fijos, gastos del día a día y ahorro en una sola pantalla.', wide: month, phone: monthPhone },
  { title: 'Lo que se repite se registra solo', text: 'Define una sola vez tus gastos fijos, ingresos y meta de ahorro. Cada mes nuevo ya los incluye.', wide: templates, phone: templatesPhone },
  { title: 'Un presupuesto que te avisa', text: 'Quincenal o mensual. Si estás gastando muy rápido, te enteras a tiempo.', wide: otros, phone: otrosPhone },
  { title: 'Registra un gasto en segundos', text: 'Solo necesitas el concepto, la categoría, la fecha y el monto.', wide: dialog, phone: dialogPhone },
  { title: 'Cierra el mes y ahorra', text: 'Obtén un reporte final y envía el saldo a tu ahorro o al mes siguiente.', wide: closed, phone: closedPhone },
  { title: 'Todas tus deudas, organizadas por entidad', text: 'Cada deuda con su saldo, cuota, próximo pago y la fecha en que terminas de pagarla.', wide: debts, phone: debtsPhone },
  { title: 'La amortización, cuota por cuota', text: 'Consulta el interés, el capital y el saldo de cada pago. Si abonas a capital, puedes reducir el plazo o la cuota.', wide: debt, phone: debtPhone },
]
const NAMES = ['Inicio', ...FEATURES.map((f) => f.title)]

// The signed-out page. The screen stays still and scrolling swaps one full-screen panel for the next: an invisible
// track, one screen tall per panel, provides the scroll distance and the panels are pinned over it.
export default function Landing({ signIn }: { signIn: ReactNode }) {
  const [active, setActive] = useState(0)

  useEffect(() => {
    // Always start at the sign-in: the page before (or a reload) may have left the window scrolled down.
    window.scrollTo({ top: 0 })
    const onScroll = () => setActive(Math.min(NAMES.length - 1, Math.max(0, Math.round(window.scrollY / window.innerHeight))))
    window.addEventListener('scroll', onScroll, { passive: true })
    // Snap so a scroll never rests between two panels.
    const root = document.documentElement
    root.style.scrollSnapType = 'y mandatory'
    return () => {
      window.removeEventListener('scroll', onScroll)
      root.style.scrollSnapType = ''
    }
  }, [])

  const goTo = (i: number) => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: i * window.innerHeight, behavior: still ? 'auto' : 'smooth' })
  }

  const panel = (i: number) => {
    const hidden = i < active ? '-translate-y-8 scale-95' : 'translate-y-16'
    return `absolute inset-0 overflow-auto transition duration-700 ease-out motion-reduce:transition-none ${
      i === active ? 'opacity-100' : `pointer-events-none opacity-0 ${hidden}`}`
  }

  return (
    <main>
      <div aria-hidden="true">
        {NAMES.map((name) => <div key={name} className="h-dvh snap-start snap-always" />)}
      </div>
      <div className="fixed inset-0">
        {/* inert keeps the panels that are not showing out of reach of the keyboard and screen readers. */}
        <section aria-label="Inicio" className={panel(0)} inert={active !== 0}>
          <div className="mx-auto grid min-h-full max-w-6xl content-center items-center gap-10 px-8 py-10 lg:grid-cols-[1fr_24rem]">
            <div className="space-y-5">
              <Logo size="lg" />
              <h1 className="text-4xl font-bold text-primary-dark lg:text-6xl">Deja el Excel. Conoce cuánto te queda cada mes.</h1>
              <p className="max-w-xl text-lg text-muted">Controla tus ingresos, gastos, ahorros y deudas en pesos colombianos. Tu información es privada: cada cuenta ve únicamente sus propios datos.</p>
              <button type="button" className="font-medium text-primary hover:underline" onClick={() => goTo(1)}>Descubre cómo funciona ↓</button>
            </div>
            {signIn}
          </div>
        </section>
        {FEATURES.map((f, i) => (
          <section key={f.title} aria-label={f.title} className={`${panel(i + 1)} ${i % 2 ? 'bg-primary-dark text-white' : 'bg-page'}`} inert={active !== i + 1}>
            <div className="flex h-full flex-col items-center justify-center gap-6 px-8 pt-16 pb-8 text-center">
              <div>
                <h2 className="mb-2 text-3xl font-bold lg:text-5xl">{f.title}</h2>
                <p className="text-lg opacity-80">{f.text}</p>
              </div>
              <picture className="flex min-h-0 justify-center">
                <source media="(max-width: 640px)" srcSet={f.phone} />
                <img src={f.wide} alt={`Captura de la aplicación: ${f.title}`} className="max-h-full min-h-0 max-w-full rounded-2xl object-contain shadow-2xl lg:max-w-5xl" />
              </picture>
            </div>
          </section>
        ))}
        {active > 0 && (
          <button type="button" className={`${btn.filled} absolute top-4 right-8`} onClick={() => goTo(0)}>Iniciar sesión</button>
        )}
        {/* Not a <nav>: these move within the page, and the app's navigation only exists once signed in. */}
        <div className="absolute top-1/2 right-1 flex -translate-y-1/2 flex-col">
          {NAMES.map((name, i) => (
            <button key={name} type="button" aria-label={name} aria-current={i === active ? 'step' : undefined} onClick={() => goTo(i)}
              className="group p-1.5">
              <span className={`block size-2.5 rounded-full ${i === active ? 'bg-primary ring-2 ring-white' : 'bg-zinc-400 group-hover:bg-zinc-500'}`} />
            </button>
          ))}
        </div>
      </div>
    </main>
  )
}

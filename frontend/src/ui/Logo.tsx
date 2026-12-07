export const APP_NAME = 'Mis Finanzas App'

type Props = { size?: 'sm' | 'lg' }

// The app's logo: the wallet icon (public/icon.svg, also the favicon) beside the name. Small sits on one line for the
// app bar; large stacks "App" under the name, as on the sign-in pages. Assistive technology reads it as the name alone.
export default function Logo({ size = 'sm' }: Props) {
  const large = size === 'lg'
  return (
    <span role="img" aria-label={APP_NAME} className={`flex items-center ${large ? 'gap-3' : 'gap-2'}`}>
      <img src="/icon.svg" alt="" className={large ? 'size-12' : 'size-8'} />
      <span className={`flex leading-tight ${large ? 'flex-col' : 'items-baseline gap-1.5'}`}>
        <span className={`font-bold text-primary-dark ${large ? 'text-2xl' : 'text-lg'}`}>Mis Finanzas</span>
        <span className={`text-muted ${large ? 'text-lg' : 'text-base'}`}>App</span>
      </span>
    </span>
  )
}

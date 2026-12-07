import ProviderButton from './ProviderButton'

// Microsoft's four-square logo, from their sign-in branding guidelines. Never recolour or distort it.
function MicrosoftLogo() {
  return (
    <svg width={20} height={20} viewBox="0 0 21 21" aria-hidden="true" focusable="false">
      <path fill="#F25022" d="M1 1h9v9H1z" />
      <path fill="#7FBA00" d="M11 1h9v9h-9z" />
      <path fill="#00A4EF" d="M1 11h9v9H1z" />
      <path fill="#FFB900" d="M11 11h9v9h-9z" />
    </svg>
  )
}

// Microsoft's dark sign-in button.
export default function MicrosoftSignInButton() {
  return <ProviderButton provider="Microsoft" logo={<MicrosoftLogo />}
    className="border-microsoft-dark bg-microsoft-dark text-white hover:bg-microsoft-dark-hover" />
}

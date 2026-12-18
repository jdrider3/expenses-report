export function AddButton({ label, short, onClick }: { label: string; short: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick}
      className="fixed right-4 bottom-[5.5rem] z-10 min-h-14 rounded-2xl bg-primary-dark px-5 font-medium text-white shadow-lg">
      + {short}
    </button>
  )
}

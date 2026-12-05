// How much of an original amount is already paid, as a bar with its percentage.
export function ProgressBar({ original, balance, label }: { original: number; balance: number; label: string }) {
  const percent = original > 0 ? Math.round(Math.min(1, Math.max(0, 1 - balance / original)) * 100) : 0
  return (
    <div className="flex items-center gap-3">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-3 flex-1 overflow-hidden rounded-full bg-primary-container"
      >
        <div className="h-full rounded-full bg-ok" style={{ width: `${percent}%` }} />
      </div>
      <span className="text-sm font-medium text-ok">Pagado {percent} %</span>
    </div>
  )
}

interface Props {
  value: number
  onChange: (day: number) => void
  'aria-label': string
  /** One line for table cells: slider and number side by side, no caption or limits. */
  compact?: boolean
  locked?: boolean
  /** Visible caption of the dialog form, e.g. "Día del mes". */
  caption?: string
}

// Day of the month (1-31) picked with a slider, with the chosen number always in view.
export function DaySlider({ value, onChange, 'aria-label': label, compact = false, locked = false, caption }: Props) {
  const slider = (
    <input
      type="range" min={1} max={31} step={1} aria-label={label} className="accent-primary" disabled={locked}
      value={value} onChange={(e) => onChange(Number(e.target.value))}
    />
  )
  if (compact) {
    return (
      <span className="flex items-center gap-2">
        <span className="w-28">{slider}</span>
        <output className="w-6 text-right font-semibold text-primary">{value}</output>
      </span>
    )
  }
  return (
    <label className="flex flex-col gap-1 text-sm font-medium text-zinc-600">
      <span>{caption}: <output className="font-semibold text-primary">{value}</output></span>
      {slider}
      <span aria-hidden="true" className="flex justify-between text-xs font-normal text-zinc-400"><span>1</span><span>31</span></span>
    </label>
  )
}

const TONE = {
  Pendiente: 'bg-warn-container text-amber-800',
  Pagado: 'bg-ok-container text-ok',
  Recibido: 'bg-ok-container text-ok',
  'N/A': 'bg-muted-container text-muted',
}

// A label, never a control: statuses change from the entry's sheet.
export function StatusChip({ status }: { status: keyof typeof TONE }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${TONE[status]}`}>{status}</span>
}

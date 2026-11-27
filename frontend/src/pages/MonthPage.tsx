import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, type MonthDetail } from '../api'
// PROTOTYPE: three Material styles for this page, switched with ?variant=A|B|C (read-only renderings).
import { PrototypeSwitcher, useVariant } from '../prototype/shared'
import { VariantA, VariantB, VariantC } from '../prototype/Variants'

export default function MonthPage() {
  const id = Number(useParams().id)
  const variant = useVariant()
  const [d, setD] = useState<MonthDetail | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(
    () => api.getMonth(id).then(setD).catch((e) => setError(e.message)),
    [id],
  )
  useEffect(() => { load() }, [load])

  if (error) return <main><p role="alert">Error: {error}</p><Link to="/">Volver</Link></main>
  if (!d) return <main>Cargando…</main>

  return (
    <>
      {variant === 'A' && <VariantA d={d} />}
      {variant === 'B' && <VariantB d={d} />}
      {variant === 'C' && <VariantC d={d} />}
      <PrototypeSwitcher />
    </>
  )
}

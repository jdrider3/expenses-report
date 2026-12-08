import { createContext, useContext, useEffect } from 'react'

// The last step of the breadcrumb (a month, a debt) is only known by the page that loads it. The app shell provides
// the setter; outside it, as in a page's own tests, naming the page does nothing.
export const CrumbContext = createContext<(label: string) => void>(() => {})

export function useCrumb(label: string) {
  const set = useContext(CrumbContext)
  useEffect(() => {
    set(label)
    return () => set('')
  }, [set, label])
}

import { createContext, useContext } from 'react'

// True inside a board shared for viewing only: pages then show values as text and offer no changes. The server refuses
// them anyway; BoardLayout provides this.
export const ReadOnlyContext = createContext(false)
export const useReadOnly = () => useContext(ReadOnlyContext)

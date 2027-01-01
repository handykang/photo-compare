import { useEffect, useRef, useState } from 'react'

export interface OpenPair {
  readonly openKey: string | null
  readonly openPair: (key: string) => void
  readonly closePair: () => void
}

export function useOpenPair(): OpenPair {
  const [openKey, setOpenKey] = useState<string | null>(null)
  const opener = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const close = () => setOpenKey(null)
    window.addEventListener('popstate', close)
    return () => window.removeEventListener('popstate', close)
  }, [])

  useEffect(() => {
    if (openKey !== null) return
    opener.current?.focus()
    opener.current = null
  }, [openKey])

  return {
    openKey,
    openPair: (key: string) => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      history.pushState({ isComparing: true }, '')
      setOpenKey(key)
    },
    closePair: () => history.back(),
  }
}

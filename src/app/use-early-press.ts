import { useEffect } from 'react'

declare global {
  interface Window {
    earlyPress?: HTMLElement | null
    keepEarlyPress?: (event: MouseEvent) => void
  }
}

export function useEarlyPress() {
  useEffect(() => {
    const { earlyPress, keepEarlyPress } = window
    if (!keepEarlyPress) return
    removeEventListener('click', keepEarlyPress)
    delete window.keepEarlyPress
    delete window.earlyPress
    earlyPress?.click()
  }, [])
}

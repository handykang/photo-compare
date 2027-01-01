import { useSyncExternalStore } from 'react'

type Theme = 'light' | 'dark'

const THEME_KEY = 'photo-compare:theme'
const listeners = new Set<() => void>()
let chosen: Theme | null | undefined

export function useTheme(): { theme: Theme; toggleTheme: () => void } {
  const theme = useSyncExternalStore(listen, currentTheme, (): Theme => 'light')
  return { theme, toggleTheme }
}

function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark'
  chosen = next === systemTheme() ? null : next
  writeChosen(chosen)
  for (const listener of listeners) listener()
}

function listen(onChange: () => void): () => void {
  const show = () => {
    document.documentElement.classList.toggle('dark', currentTheme() === 'dark')
    onChange()
  }
  const system = systemDark()
  listeners.add(show)
  system.addEventListener('change', show)
  return () => {
    listeners.delete(show)
    system.removeEventListener('change', show)
  }
}

function currentTheme(): Theme {
  if (chosen === undefined) chosen = readChosen()
  return chosen ?? systemTheme()
}

function systemDark(): MediaQueryList {
  return matchMedia('(prefers-color-scheme: dark)')
}

function systemTheme(): Theme {
  return systemDark().matches ? 'dark' : 'light'
}

function readChosen(): Theme | null {
  try {
    const stored = localStorage.getItem(THEME_KEY)
    return stored === 'light' || stored === 'dark' ? stored : null
  } catch {
    return null
  }
}

function writeChosen(theme: Theme | null) {
  try {
    if (theme) localStorage.setItem(THEME_KEY, theme)
    else localStorage.removeItem(THEME_KEY)
  } catch {
    return
  }
}

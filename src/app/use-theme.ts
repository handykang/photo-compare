import { useEffect, useState } from 'react'

type Theme = 'light' | 'dark'

const THEME_KEY = 'photo-compare:theme'
const systemDark = matchMedia('(prefers-color-scheme: dark)')

export function useTheme(): { theme: Theme; toggleTheme: () => void } {
  const [chosen, setChosen] = useState(readChosen)
  const [system, setSystem] = useState(systemTheme)
  const theme = chosen ?? system

  useEffect(() => {
    const follow = () => setSystem(systemTheme())
    systemDark.addEventListener('change', follow)
    return () => systemDark.removeEventListener('change', follow)
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    const override = next === system ? null : next
    writeChosen(override)
    setChosen(override)
  }

  return { theme, toggleTheme }
}

function systemTheme(): Theme {
  return systemDark.matches ? 'dark' : 'light'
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

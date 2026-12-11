import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

export type ThemeMode = 'light' | 'dark' | 'system'
interface ThemeContextValue { mode: ThemeMode; setMode: (mode: ThemeMode) => void }
const ThemeContext = createContext<ThemeContextValue | null>(null)

function readTheme(): ThemeMode {
  try {
    const stored = localStorage.getItem('lodestar:theme')
    return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system'
  } catch { return 'system' }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>(readTheme)
  useEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => document.documentElement.classList.toggle('dark', mode === 'dark' || (mode === 'system' && system.matches))
    apply()
    system.addEventListener('change', apply)
    try { localStorage.setItem('lodestar:theme', mode) } catch { /* Theme remains active for this session. */ }
    return () => system.removeEventListener('change', apply)
  }, [mode])
  const value = useMemo(() => ({ mode, setMode }), [mode])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext)
  if (!value) throw new Error('useTheme must be used inside ThemeProvider.')
  return value
}

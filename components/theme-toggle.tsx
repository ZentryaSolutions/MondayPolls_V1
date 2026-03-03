'use client'

import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { cn } from '@/lib/utils'
import { getMondayTheme, listenToThemeChanges } from '@/lib/monday-sdk'

export function ThemeToggle() {
  const [theme, setTheme] = useState<'light' | 'dark'>('dark')
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    
    // App default is dark; only explicit stored preference overrides (ignore Monday theme for default)
    getMondayTheme().then(() => {
      const stored = localStorage.getItem('theme') as 'light' | 'dark' | null
      const initial = (stored === 'light' || stored === 'dark') ? stored : 'dark'
      setTheme(initial)
      document.documentElement.classList.toggle('dark', initial === 'dark')
    })
    
    // Listen for monday.com theme changes
    listenToThemeChanges((newTheme) => {
      setTheme(newTheme)
      localStorage.setItem('theme', newTheme)
      document.documentElement.classList.toggle('dark', newTheme === 'dark')
    })
  }, [])

  const toggleTheme = () => {
    const newTheme = theme === 'light' ? 'dark' : 'light'
    setTheme(newTheme)
    localStorage.setItem('theme', newTheme)
    document.documentElement.classList.toggle('dark', newTheme === 'dark')
  }

  if (!mounted) return null

  return (
    <button
      onClick={toggleTheme}
      className={cn(
        'relative flex items-center justify-center w-9 h-9 rounded-lg transition-all duration-300',
        'bg-secondary hover:bg-accent border border-border',
        'hover:scale-105 active:scale-95'
      )}
      aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
    >
      <Sun 
        className={cn(
          'w-4 h-4 absolute transition-all duration-300',
          theme === 'light' 
            ? 'opacity-100 rotate-0 scale-100 text-amber-500' 
            : 'opacity-0 -rotate-90 scale-0'
        )} 
      />
      <Moon 
        className={cn(
          'w-4 h-4 absolute transition-all duration-300',
          theme === 'dark' 
            ? 'opacity-100 rotate-0 scale-100 text-primary' 
            : 'opacity-0 rotate-90 scale-0'
        )} 
      />
    </button>
  )
}

import type { Theme } from '../types'

export const THEME_KEY = 'reviewagent.theme'

function store(): Storage | null {
  try {
    return window.localStorage
  } catch {
    // Private mode or blocked storage: the app still works, just without persistence.
    return null
  }
}

export function readTheme(): Theme | null {
  const value = store()?.getItem(THEME_KEY)
  return value === 'light' || value === 'dark' ? value : null
}

export function writeTheme(theme: Theme): void {
  try {
    store()?.setItem(THEME_KEY, theme)
  } catch {
    // Ignore: the in-memory theme still applies for this session.
  }
}

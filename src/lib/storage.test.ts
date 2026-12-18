import { describe, expect, it } from 'vitest'
import { THEME_KEY, readTheme, writeTheme } from './storage'

describe('theme storage', () => {
  it('round-trips a valid theme', () => {
    writeTheme('dark')
    expect(readTheme()).toBe('dark')
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')
  })

  it('ignores unknown stored values', () => {
    localStorage.setItem(THEME_KEY, 'sepia')
    expect(readTheme()).toBeNull()
  })
})

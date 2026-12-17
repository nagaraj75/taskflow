import { describe, expect, it } from 'vitest'
import { TASKS_KEY, THEME_KEY, loadTasks, readTheme, saveTasks, writeTheme } from './storage'
import type { Task } from '../types'

const task: Task = {
  id: 'a',
  title: 'Ship it',
  notes: '',
  status: 'todo',
  priority: 'medium',
  dueDate: null,
  createdAt: 1,
}

describe('task storage', () => {
  it('round-trips tasks through localStorage', () => {
    saveTasks([task])
    expect(loadTasks()).toEqual([task])
  })

  it('returns null when nothing has been saved yet', () => {
    expect(loadTasks()).toBeNull()
  })

  it('returns null for unparseable JSON so the board reseeds', () => {
    localStorage.setItem(TASKS_KEY, '{not json')
    expect(loadTasks()).toBeNull()
  })

  it('returns null when the payload is not an array', () => {
    localStorage.setItem(TASKS_KEY, '{"tasks":[]}')
    expect(loadTasks()).toBeNull()
  })

  it('keeps valid records and drops malformed ones', () => {
    localStorage.setItem(
      TASKS_KEY,
      JSON.stringify([task, { id: 'b', title: 'No status' }, null, 'nope']),
    )

    expect(loadTasks()).toEqual([task])
  })

  it('repairs missing optional fields instead of discarding the task', () => {
    localStorage.setItem(
      TASKS_KEY,
      JSON.stringify([{ id: 'b', title: 'Bare minimum', status: 'doing' }]),
    )

    expect(loadTasks()).toEqual([
      {
        id: 'b',
        title: 'Bare minimum',
        status: 'doing',
        notes: '',
        priority: 'medium',
        dueDate: null,
        createdAt: expect.any(Number),
      },
    ])
  })

  it('persists an empty board instead of reseeding it', () => {
    saveTasks([])
    expect(loadTasks()).toEqual([])
  })
})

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

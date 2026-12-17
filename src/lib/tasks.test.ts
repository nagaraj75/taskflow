import { describe, expect, it } from 'vitest'
import {
  addDays,
  createTask,
  daysUntil,
  dueLabel,
  filterTasks,
  formatDue,
  moveTask,
  progress,
  seedTasks,
  taskReducer,
  toISODate,
} from './tasks'
import { STATUSES, type Task } from '../types'

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'a',
    title: 'Ship the thing',
    notes: '',
    status: 'todo',
    priority: 'medium',
    dueDate: null,
    createdAt: 0,
    ...overrides,
  }
}

describe('createTask', () => {
  it('trims the title and fills sensible defaults', () => {
    const task = createTask({ title: '  Write the brief  ' })

    expect(task.title).toBe('Write the brief')
    expect(task.status).toBe('todo')
    expect(task.priority).toBe('medium')
    expect(task.notes).toBe('')
    expect(task.dueDate).toBeNull()
    expect(task.id).toBeTruthy()
  })

  it('keeps the values it is given', () => {
    const task = createTask({
      title: 'Review copy',
      notes: ' enterprise tier ',
      status: 'doing',
      priority: 'high',
      dueDate: '2026-03-04',
    })

    expect(task).toMatchObject({
      title: 'Review copy',
      notes: 'enterprise tier',
      status: 'doing',
      priority: 'high',
      dueDate: '2026-03-04',
    })
  })
})

describe('moveTask', () => {
  const tasks = [
    makeTask({ id: 'a', status: 'todo' }),
    makeTask({ id: 'b', status: 'todo' }),
    makeTask({ id: 'c', status: 'doing' }),
  ]

  it('appends to the target column when no anchor is given', () => {
    const result = moveTask(tasks, 'a', 'doing', null)

    expect(result.filter((task) => task.status === 'doing').map((task) => task.id)).toEqual([
      'c',
      'a',
    ])
    expect(result.filter((task) => task.status === 'todo').map((task) => task.id)).toEqual(['b'])
  })

  it('inserts before the anchor task', () => {
    const result = moveTask(tasks, 'a', 'doing', 'c')

    expect(result.filter((task) => task.status === 'doing').map((task) => task.id)).toEqual([
      'a',
      'c',
    ])
  })

  it('reorders inside the same column', () => {
    const result = moveTask(tasks, 'b', 'todo', 'a')

    expect(result.filter((task) => task.status === 'todo').map((task) => task.id)).toEqual([
      'b',
      'a',
    ])
  })

  it('does not drop tasks or change other columns', () => {
    const result = moveTask(tasks, 'a', 'done', null)

    expect(result).toHaveLength(3)
    expect(result.find((task) => task.id === 'b')?.status).toBe('todo')
    expect(result.find((task) => task.id === 'a')?.status).toBe('done')
  })

  it('returns the original array for an unknown id', () => {
    expect(moveTask(tasks, 'missing', 'done', null)).toBe(tasks)
  })
})

describe('filterTasks', () => {
  const tasks = [
    makeTask({ id: 'a', title: 'Fix Safari layout shift', notes: 'charts jump' }),
    makeTask({ id: 'b', title: 'Write release notes', notes: 'Safari section is last' }),
    makeTask({ id: 'c', title: 'Archive design files', notes: '' }),
  ]

  it('returns everything for an empty query', () => {
    expect(filterTasks(tasks, '   ')).toHaveLength(3)
  })

  it('matches titles case-insensitively', () => {
    expect(filterTasks(tasks, 'safari').map((task) => task.id)).toEqual(['a', 'b'])
  })

  it('matches notes too', () => {
    expect(filterTasks(tasks, 'charts').map((task) => task.id)).toEqual(['a'])
  })

  it('returns nothing when there is no match', () => {
    expect(filterTasks(tasks, 'zzz')).toEqual([])
  })
})

describe('progress', () => {
  it('reports completed, total, and a rounded percentage', () => {
    const tasks = [
      makeTask({ id: 'a', status: 'done' }),
      makeTask({ id: 'b', status: 'done' }),
      makeTask({ id: 'c', status: 'todo' }),
    ]

    expect(progress(tasks)).toEqual({ done: 2, total: 3, percent: 67 })
  })

  it('handles an empty board without dividing by zero', () => {
    expect(progress([])).toEqual({ done: 0, total: 0, percent: 0 })
  })
})

describe('due dates', () => {
  const today = new Date(2026, 2, 10)

  it('measures whole days from today', () => {
    expect(daysUntil('2026-03-10', today)).toBe(0)
    expect(daysUntil('2026-03-13', today)).toBe(3)
    expect(daysUntil('2026-03-08', today)).toBe(-2)
  })

  it('labels near dates in words and far dates by calendar day', () => {
    expect(formatDue('2026-03-10', today)).toBe('Today')
    expect(formatDue('2026-03-11', today)).toBe('Tomorrow')
    expect(formatDue('2026-03-09', today)).toBe('Yesterday')
    expect(formatDue('2026-03-07', today)).toBe('3d overdue')
    expect(formatDue('2026-03-13', today)).toBe('In 3d')
    expect(formatDue('2026-03-28', today)).toMatch(/28/)
  })

  it('round-trips a date through the ISO helper', () => {
    expect(toISODate(addDays(today, 5))).toBe('2026-03-15')
  })

  it('shows a plain date for finished work instead of "n days overdue"', () => {
    const late: Task = makeTask({ dueDate: '2026-03-07' })
    const label = dueLabel({ ...late, status: 'done' }, today)

    expect(label).not.toContain('overdue')
    expect(label).toContain('7')
    expect(dueLabel(late, today)).toBe('3d overdue')
  })
})

describe('taskReducer', () => {
  it('appends new tasks', () => {
    const task = makeTask({ id: 'new' })
    expect(taskReducer([], { type: 'add', task })).toEqual([task])
  })

  it('patches a task and trims the title', () => {
    const tasks = [makeTask({ id: 'a' })]
    const result = taskReducer(tasks, {
      type: 'update',
      id: 'a',
      patch: {
        title: '  Renamed  ',
        notes: '',
        status: 'doing',
        priority: 'low',
        dueDate: null,
      },
    })

    expect(result[0]).toMatchObject({ title: 'Renamed', status: 'doing', priority: 'low' })
  })

  it('removes a task by id', () => {
    const tasks = [makeTask({ id: 'a' }), makeTask({ id: 'b' })]
    expect(taskReducer(tasks, { type: 'delete', id: 'a' }).map((task) => task.id)).toEqual(['b'])
  })

  it('replaces the whole board for undo', () => {
    const tasks = [makeTask({ id: 'a' })]
    expect(taskReducer([], { type: 'replace', tasks })).toBe(tasks)
  })
})

describe('seedTasks', () => {
  it('fills every column with realistic content', () => {
    const tasks = seedTasks()

    for (const status of STATUSES) {
      expect(tasks.some((task) => task.status === status)).toBe(true)
    }
    expect(tasks.length).toBeGreaterThanOrEqual(6)
    expect(tasks.every((task) => task.title.length > 0)).toBe(true)
    expect(tasks.every((task) => task.dueDate === null || /^\d{4}-\d{2}-\d{2}$/.test(task.dueDate))).toBe(
      true,
    )
  })
})

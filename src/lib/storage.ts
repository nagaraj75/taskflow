import { STATUSES, type Task, type Theme } from '../types'

export const TASKS_KEY = 'taskflow.tasks.v1'
export const THEME_KEY = 'taskflow.theme'

const STATUS_SET = new Set<string>(STATUSES)

function store(): Storage | null {
  try {
    return window.localStorage
  } catch {
    // Private mode or blocked storage: the app still works, just without persistence.
    return null
  }
}

function isTask(value: unknown): value is Task {
  if (!value || typeof value !== 'object') return false
  const task = value as Record<string, unknown>
  return (
    typeof task.id === 'string' &&
    typeof task.title === 'string' &&
    typeof task.status === 'string' &&
    STATUS_SET.has(task.status)
  )
}

/**
 * Returns the stored tasks, or null when there is nothing usable to restore.
 * Individual malformed records are dropped instead of discarding the whole board.
 */
export function loadTasks(): Task[] | null {
  const storage = store()
  if (!storage) return null

  const raw = storage.getItem(TASKS_KEY)
  if (raw === null) return null

  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return null
    return parsed.filter(isTask).map((task) => ({
      ...task,
      notes: typeof task.notes === 'string' ? task.notes : '',
      priority: task.priority === 'high' || task.priority === 'low' ? task.priority : 'medium',
      dueDate: typeof task.dueDate === 'string' ? task.dueDate : null,
      createdAt: typeof task.createdAt === 'number' ? task.createdAt : Date.now(),
    }))
  } catch {
    return null
  }
}

export function saveTasks(tasks: Task[]): void {
  try {
    store()?.setItem(TASKS_KEY, JSON.stringify(tasks))
  } catch {
    // Quota exceeded or storage disabled: keep the session usable.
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

import type { Priority, Status, Task } from '../types'

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export interface TaskDraft {
  title: string
  notes: string
  status: Status
  priority: Priority
  dueDate: string | null
}

export function createTask(draft: Partial<TaskDraft> & { title: string }): Task {
  return {
    id: newId(),
    title: draft.title.trim(),
    notes: draft.notes?.trim() ?? '',
    status: draft.status ?? 'todo',
    priority: draft.priority ?? 'medium',
    dueDate: draft.dueDate ?? null,
    createdAt: Date.now(),
  }
}

export function tasksByStatus(tasks: Task[], status: Status): Task[] {
  return tasks.filter((task) => task.status === status)
}

/**
 * Moves a task into `toStatus`, inserting it directly before `beforeId`.
 * Passing a null `beforeId` appends it to the end of the target column.
 */
export function moveTask(
  tasks: Task[],
  id: string,
  toStatus: Status,
  beforeId: string | null,
): Task[] {
  const moving = tasks.find((task) => task.id === id)
  if (!moving) return tasks

  const rest = tasks.filter((task) => task.id !== id)
  const moved: Task = moving.status === toStatus ? moving : { ...moving, status: toStatus }

  if (!beforeId || beforeId === id) return [...rest, moved]

  const index = rest.findIndex((task) => task.id === beforeId)
  if (index === -1) return [...rest, moved]

  return [...rest.slice(0, index), moved, ...rest.slice(index)]
}

export function filterTasks(tasks: Task[], query: string): Task[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return tasks
  return tasks.filter(
    (task) =>
      task.title.toLowerCase().includes(needle) || task.notes.toLowerCase().includes(needle),
  )
}

export function progress(tasks: Task[]): { done: number; total: number; percent: number } {
  const total = tasks.length
  const done = tasks.filter((task) => task.status === 'done').length
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) }
}

export function overdueCount(tasks: Task[], today = new Date()): number {
  return tasks.filter(
    (task) => task.status !== 'done' && task.dueDate !== null && daysUntil(task.dueDate, today) < 0,
  ).length
}

/* ------------------------------- due dates -------------------------------- */

export function toISODate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function addDays(date: Date, days: number): Date {
  const copy = new Date(date)
  copy.setDate(copy.getDate() + days)
  return copy
}

/** Parses YYYY-MM-DD as local midnight (not UTC, which would shift the day). */
export function parseISODate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, (month ?? 1) - 1, day ?? 1)
}

export function daysUntil(dueDate: string, today = new Date()): number {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  const end = parseISODate(dueDate).getTime()
  return Math.round((end - start) / 86_400_000)
}

function formatDay(dueDate: string): string {
  return parseISODate(dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function formatDue(dueDate: string, today = new Date()): string {
  const days = daysUntil(dueDate, today)
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days === -1) return 'Yesterday'
  if (days < 0) return `${Math.abs(days)}d overdue`
  if (days <= 6) return `In ${days}d`
  return formatDay(dueDate)
}

/** Badge text for a card. Finished work shows the plain date, never "3d overdue". */
export function dueLabel(task: Task, today = new Date()): string {
  if (!task.dueDate) return ''
  return task.status === 'done' ? formatDay(task.dueDate) : formatDue(task.dueDate, today)
}

export type DueTone = 'overdue' | 'today' | 'soon' | 'normal'

export function dueTone(task: Task, today = new Date()): DueTone {
  if (!task.dueDate || task.status === 'done') return 'normal'
  const days = daysUntil(task.dueDate, today)
  if (days < 0) return 'overdue'
  if (days === 0) return 'today'
  if (days === 1) return 'soon'
  return 'normal'
}

/* ------------------------------ sample tasks ------------------------------ */

export function seedTasks(now = Date.now()): Task[] {
  const base = new Date(now)
  const due = (offset: number) => toISODate(addDays(base, offset))
  const createdAt = now - 9 * 3_600_000

  return [
    {
      id: newId(),
      title: 'Finalize Q1 onboarding flow',
      notes: 'Get sign-off from design and support before the sprint ends.',
      status: 'doing',
      priority: 'high',
      dueDate: due(2),
      createdAt,
    },
    {
      id: newId(),
      title: 'Review pricing page copy with marketing',
      notes: 'Focus on the enterprise tier and the annual discount framing.',
      status: 'todo',
      priority: 'medium',
      dueDate: due(4),
      createdAt,
    },
    {
      id: newId(),
      title: 'Fix Safari layout shift on dashboard',
      notes: 'Charts jump 40px after fonts load. Reproduced on 17.4 only.',
      status: 'doing',
      priority: 'high',
      dueDate: due(-1),
      createdAt,
    },
    {
      id: newId(),
      title: 'Write release notes for v2.4',
      notes: 'Lead with the new board view, then the API deprecations.',
      status: 'todo',
      priority: 'medium',
      dueDate: due(1),
      createdAt,
    },
    {
      id: newId(),
      title: 'Set up weekly customer interview loop',
      notes: 'Three interviews per week, rotating across segments.',
      status: 'todo',
      priority: 'high',
      dueDate: due(3),
      createdAt,
    },
    {
      id: newId(),
      title: 'Audit keyboard focus states',
      notes: 'Every interactive element needs a visible focus ring at 3:1.',
      status: 'doing',
      priority: 'low',
      dueDate: due(6),
      createdAt,
    },
    {
      id: newId(),
      title: 'Migrate local analytics to self-hosted',
      notes: 'Removes the third-party tracker and the cookie banner dependency.',
      status: 'todo',
      priority: 'low',
      dueDate: due(9),
      createdAt,
    },
    {
      id: newId(),
      title: 'Ship dark mode tokens',
      notes: 'Contrast checked against WCAG AA for text and borders.',
      status: 'done',
      priority: 'medium',
      dueDate: due(-2),
      createdAt,
    },
    {
      id: newId(),
      title: 'Archive legacy design files',
      notes: 'Moved the 2022 explorations into the shared archive drive.',
      status: 'done',
      priority: 'low',
      dueDate: due(-4),
      createdAt,
    },
  ]
}

/* -------------------------------- reducer --------------------------------- */

export type TaskAction =
  | { type: 'add'; task: Task }
  | { type: 'update'; id: string; patch: TaskDraft }
  | { type: 'delete'; id: string }
  | { type: 'move'; id: string; status: Status; beforeId: string | null }
  | { type: 'replace'; tasks: Task[] }

export function taskReducer(tasks: Task[], action: TaskAction): Task[] {
  switch (action.type) {
    case 'add':
      return [...tasks, action.task]

    case 'update':
      return tasks.map((task) =>
        task.id === action.id ? { ...task, ...action.patch, title: action.patch.title.trim() } : task,
      )

    case 'delete':
      return tasks.filter((task) => task.id !== action.id)

    case 'move':
      return moveTask(tasks, action.id, action.status, action.beforeId)

    case 'replace':
      return action.tasks

    default:
      return tasks
  }
}

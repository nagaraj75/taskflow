export type Status = 'todo' | 'doing' | 'done'
export type Priority = 'low' | 'medium' | 'high'
export type Theme = 'light' | 'dark'

export interface Task {
  id: string
  title: string
  notes: string
  status: Status
  priority: Priority
  /** Local calendar date in YYYY-MM-DD form, or null when the task has no deadline. */
  dueDate: string | null
  createdAt: number
}

export const STATUSES = ['todo', 'doing', 'done'] as const satisfies readonly Status[]

export const STATUS_LABEL: Record<Status, string> = {
  todo: 'To do',
  doing: 'In progress',
  done: 'Done',
}

export const PRIORITIES = ['high', 'medium', 'low'] as const satisfies readonly Priority[]

export const PRIORITY_LABEL: Record<Priority, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}

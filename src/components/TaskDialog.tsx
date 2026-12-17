import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import {
  PRIORITIES,
  PRIORITY_LABEL,
  STATUSES,
  STATUS_LABEL,
  type Priority,
  type Status,
  type Task,
} from '../types'
import type { TaskDraft } from '../lib/tasks'

interface TaskDialogProps {
  /** null creates a new task. */
  task: Task | null
  onSubmit: (draft: TaskDraft) => void
  onCancel: () => void
  onDelete: (task: Task) => void
}

export function TaskDialog({ task, onSubmit, onCancel, onDelete }: TaskDialogProps) {
  const titleId = useId()
  const [title, setTitle] = useState(task?.title ?? '')
  const [notes, setNotes] = useState(task?.notes ?? '')
  const [status, setStatus] = useState<Status>(task?.status ?? 'todo')
  const [priority, setPriority] = useState<Priority>(task?.priority ?? 'medium')
  const [dueDate, setDueDate] = useState(task?.dueDate ?? '')
  const titleRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    titleRef.current?.focus()
  }, [])

  // Stop the page behind the modal from scrolling on small screens.
  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [])

  const trimmed = title.trim()

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!trimmed) return
    onSubmit({
      title: trimmed,
      notes: notes.trim(),
      status,
      priority,
      dueDate: dueDate || null,
    })
  }

  return (
    <div
      className="backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel()
      }}
    >
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <form onSubmit={handleSubmit}>
          <header className="dialog-head">
            <h2 id={titleId}>{task ? 'Edit task' : 'New task'}</h2>
            <p>{task ? 'Update the details and save.' : 'Capture what needs doing.'}</p>
          </header>

          <label className="field">
            <span>Title</span>
            <input
              ref={titleRef}
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. Review pricing page copy"
              maxLength={120}
              required
            />
          </label>

          <label className="field">
            <span>Notes</span>
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Optional context, links, or acceptance criteria"
              rows={3}
              maxLength={600}
            />
          </label>

          <fieldset className="field">
            <legend>Status</legend>
            <div className="segmented">
              {STATUSES.map((value) => (
                <label key={value} className="segment">
                  <input
                    type="radio"
                    name="status"
                    value={value}
                    checked={status === value}
                    onChange={() => setStatus(value)}
                  />
                  <span>{STATUS_LABEL[value]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="field">
            <legend>Priority</legend>
            <div className="segmented">
              {PRIORITIES.map((value) => (
                <label key={value} className={`segment segment-${value}`}>
                  <input
                    type="radio"
                    name="priority"
                    value={value}
                    checked={priority === value}
                    onChange={() => setPriority(value)}
                  />
                  <span>{PRIORITY_LABEL[value]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <label className="field">
            <span>Due date</span>
            <input
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </label>

          <footer className="dialog-foot">
            {task && (
              <button
                type="button"
                className="button button-ghost button-danger"
                onClick={() => onDelete(task)}
              >
                Delete
              </button>
            )}
            <div className="dialog-foot-right">
              <button type="button" className="button button-ghost" onClick={onCancel}>
                Cancel
              </button>
              <button type="submit" className="button button-primary" disabled={!trimmed}>
                {task ? 'Save changes' : 'Create task'}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  )
}

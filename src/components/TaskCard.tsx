import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { CSSProperties, PointerEvent, KeyboardEvent } from 'react'
import { PRIORITY_LABEL, type Task } from '../types'
import { dueLabel, dueTone } from '../lib/tasks'
import { IconCalendar, IconPencil, IconTrash } from './icons'

interface TaskCardProps {
  task: Task
  onEdit?: (task: Task) => void
  onDelete?: (task: Task) => void
  /** Rendered inside the drag overlay: no sortable wiring, no actions. */
  overlay?: boolean
}

export function TaskCard({ task, onEdit, onDelete, overlay = false }: TaskCardProps) {
  const tone = dueTone(task)

  return (
    <article className={overlay ? 'card card-overlay' : 'card'}>
      <div className="card-top">
        <span className={`priority priority-${task.priority}`}>
          {PRIORITY_LABEL[task.priority]}
        </span>
        {!overlay && (
          <div
            className="card-actions"
            // Keep clicks and key presses on the buttons from starting a drag.
            onPointerDown={stop}
            onKeyDown={stop}
          >
            <button
              type="button"
              className="icon-button"
              onClick={() => onEdit?.(task)}
              aria-label={`Edit ${task.title}`}
            >
              <IconPencil />
            </button>
            <button
              type="button"
              className="icon-button icon-button-danger"
              onClick={() => onDelete?.(task)}
              aria-label={`Delete ${task.title}`}
            >
              <IconTrash />
            </button>
          </div>
        )}
      </div>

      <h3 className="card-title">{task.title}</h3>
      {task.notes && <p className="card-notes">{task.notes}</p>}

      {task.dueDate && (
        <div className="card-foot">
          <span className={`due due-${tone}`}>
            <IconCalendar />
            {dueLabel(task)}
          </span>
        </div>
      )}
    </article>
  )
}

interface SortableTaskCardProps {
  task: Task
  onEdit: (task: Task) => void
  onDelete: (task: Task) => void
}

export function SortableTaskCard({ task, onEdit, onDelete }: SortableTaskCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    // role="group" rather than dnd-kit's default role="button": the card
    // contains its own buttons, and nested interactive roles are invalid.
    attributes: { role: 'group', roleDescription: 'draggable task' },
  })

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`sortable${isDragging ? ' is-dragging' : ''}`}
      aria-label={task.title}
      {...attributes}
      {...listeners}
    >
      <TaskCard task={task} onEdit={onEdit} onDelete={onDelete} />
    </div>
  )
}

function stop(event: PointerEvent | KeyboardEvent) {
  event.stopPropagation()
}

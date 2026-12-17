import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { STATUS_LABEL, type Status, type Task } from '../types'
import { SortableTaskCard } from './TaskCard'

interface ColumnProps {
  status: Status
  tasks: Task[]
  onEdit: (task: Task) => void
  onDelete: (task: Task) => void
}

export function Column({ status, tasks, onEdit, onDelete }: ColumnProps) {
  // The column itself is a drop target so an empty column (or the space below
  // the last card) still accepts a task.
  const { setNodeRef, isOver } = useDroppable({ id: `column:${status}` })

  return (
    <section className={`column${isOver ? ' is-over' : ''}`} aria-label={STATUS_LABEL[status]}>
      <header className="column-head">
        <span className={`column-dot column-dot-${status}`} aria-hidden="true" />
        <h2>{STATUS_LABEL[status]}</h2>
        <span className="column-count">{tasks.length}</span>
      </header>

      <div ref={setNodeRef} className="column-body">
        <SortableContext items={tasks.map((task) => task.id)} strategy={verticalListSortingStrategy}>
          {tasks.map((task) => (
            <SortableTaskCard key={task.id} task={task} onEdit={onEdit} onDelete={onDelete} />
          ))}
        </SortableContext>

        {tasks.length === 0 && <p className="column-empty">Drop a task here</p>}
      </div>
    </section>
  )
}

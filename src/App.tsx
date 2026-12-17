import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { STATUSES, type Status, type Task } from './types'
import {
  createTask,
  filterTasks,
  overdueCount,
  progress,
  seedTasks,
  taskReducer,
  type TaskDraft,
} from './lib/tasks'
import { loadTasks, saveTasks } from './lib/storage'
import { useTheme } from './hooks/useTheme'
import { Column } from './components/Column'
import { DemoPage } from './components/DemoPage'
import { TaskCard } from './components/TaskCard'
import { TaskDialog } from './components/TaskDialog'
import { IconClose, IconMoon, IconPlus, IconSearch, IconSun } from './components/icons'

const COLUMN_PREFIX = 'column:'
type ViewMode = 'board' | 'demo'

function viewFromPath(pathname: string): ViewMode {
  return pathname.replace(/\/+$/, '') === '/demo' ? 'demo' : 'board'
}

export default function App() {
  const [view, setView] = useState<ViewMode>(() => viewFromPath(window.location.pathname))
  const [tasks, dispatch] = useReducer(taskReducer, null, () => loadTasks() ?? seedTasks())
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Task | 'new' | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [undo, setUndo] = useState<Task[] | null>(null)
  const { theme, toggle: toggleTheme } = useTheme()

  const sensors = useSensors(
    // Mouse drags start after a small movement; touch drags need a long press so
    // that swiping still scrolls the board.
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  useEffect(() => {
    saveTasks(tasks)
  }, [tasks])

  useEffect(() => {
    const onPopState = () => setView(viewFromPath(window.location.pathname))
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  function navigate(next: ViewMode) {
    setView(next)
    const targetPath = next === 'demo' ? '/demo' : '/'
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath)
    }
  }

  function handleAddDemoTasks(drafts: TaskDraft[]) {
    for (const draft of drafts) {
      dispatch({ type: 'add', task: createTask(draft) })
    }
  }

  useEffect(() => {
    if (!undo) return
    const timer = setTimeout(() => setUndo(null), 7000)
    return () => clearTimeout(timer)
  }, [undo])

  const visible = useMemo(() => filterTasks(tasks, query), [tasks, query])
  const stats = useMemo(() => progress(tasks), [tasks])
  const overdue = useMemo(() => overdueCount(tasks), [tasks])
  const activeTask = tasks.find((task) => task.id === activeId) ?? null

  const handleDelete = useCallback(
    (task: Task) => {
      setUndo(tasks)
      setEditing(null)
      dispatch({ type: 'delete', id: task.id })
    },
    [tasks],
  )

  function handleUndo() {
    if (undo) dispatch({ type: 'replace', tasks: undo })
    setUndo(null)
  }

  function handleSubmit(draft: TaskDraft) {
    if (editing && editing !== 'new') {
      dispatch({ type: 'update', id: editing.id, patch: draft })
    } else {
      dispatch({ type: 'add', task: createTask(draft) })
    }
    setEditing(null)
  }

  function handleDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id))
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveId(null)
    const { active, over } = event
    if (!over) return

    const id = String(active.id)
    const overId = String(over.id)

    if (overId.startsWith(COLUMN_PREFIX)) {
      const status = overId.slice(COLUMN_PREFIX.length) as Status
      if (STATUSES.includes(status)) dispatch({ type: 'move', id, status, beforeId: null })
      return
    }

    const target = tasks.find((task) => task.id === overId)
    if (target) dispatch({ type: 'move', id, status: target.status, beforeId: target.id })
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-left">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-name">TaskFlow</span>
          </div>

          <nav className="app-nav" aria-label="Primary">
            <button
              type="button"
              className={`nav-link ${view === 'board' ? 'is-active' : ''}`}
              aria-current={view === 'board' ? 'page' : undefined}
              onClick={() => navigate('board')}
            >
              Board
            </button>
            <button
              type="button"
              className={`nav-link ${view === 'demo' ? 'is-active' : ''}`}
              aria-current={view === 'demo' ? 'page' : undefined}
              onClick={() => navigate('demo')}
            >
              Demo
            </button>
          </nav>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="icon-button icon-button-lg"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            aria-pressed={theme === 'dark'}
          >
            {theme === 'dark' ? <IconSun /> : <IconMoon />}
          </button>
          {view === 'board' && (
            <button type="button" className="button button-primary" onClick={() => setEditing('new')}>
              <IconPlus />
              New task
            </button>
          )}
        </div>
      </header>

      <main className="app-main">
        {view === 'demo' ? (
          <DemoPage
            onOpenBoard={() => navigate('board')}
            onAddDemoTasks={handleAddDemoTasks}
          />
        ) : (
          <>
            <section className="summary" aria-label="Progress">
          <div className="summary-copy">
            <h1>Your board</h1>
            <p>
              <strong>{stats.done}</strong> of {stats.total} tasks complete
              {overdue > 0 && <span className="summary-alert"> · {overdue} overdue</span>}
            </p>
          </div>

          <div className="summary-progress">
            <div
              className="progress"
              role="progressbar"
              aria-label="Overall progress"
              aria-valuenow={stats.percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="progress-fill" style={{ width: `${stats.percent}%` }} />
            </div>
            <span className="progress-value">{stats.percent}%</span>
          </div>
        </section>

        <div className="toolbar">
          <div className="search">
            <IconSearch className="search-icon" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search tasks and notes…"
              aria-label="Search tasks"
            />
            {query && (
              <button
                type="button"
                className="search-clear"
                onClick={() => setQuery('')}
                aria-label="Clear search"
              >
                <IconClose />
              </button>
            )}
          </div>

          <p className="toolbar-count" aria-live="polite">
            {visible.length} of {tasks.length} tasks
          </p>
        </div>

        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveId(null)}
        >
          <div className="board">
            {STATUSES.map((status) => (
              <Column
                key={status}
                status={status}
                tasks={visible.filter((task) => task.status === status)}
                onEdit={setEditing}
                onDelete={handleDelete}
              />
            ))}
          </div>

          <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(.22,.61,.36,1)' }}>
            {activeTask ? <TaskCard task={activeTask} overlay /> : null}
          </DragOverlay>
        </DndContext>
          </>
        )}
      </main>

      {editing !== null && (
        <TaskDialog
          task={editing === 'new' ? null : editing}
          onSubmit={handleSubmit}
          onCancel={() => setEditing(null)}
          onDelete={handleDelete}
        />
      )}

      {undo && (
        <div className="toast" role="status">
          <span>Task deleted</span>
          <button type="button" className="toast-action" onClick={handleUndo}>
            Undo
          </button>
          <button
            type="button"
            className="toast-close"
            onClick={() => setUndo(null)}
            aria-label="Dismiss"
          >
            <IconClose />
          </button>
        </div>
      )}
    </div>
  )
}

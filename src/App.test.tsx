import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { TASKS_KEY, THEME_KEY } from './lib/storage'
import { seedTasks } from './lib/tasks'

const storedTasks = () => JSON.parse(localStorage.getItem(TASKS_KEY) ?? 'null')

describe('TaskFlow', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/board')
  })

  it('seeds a sample board on first run and persists it', () => {
    render(<App />)

    expect(screen.getByRole('heading', { name: 'To do' })).toBeInTheDocument()
    expect(storedTasks()).toHaveLength(seedTasks().length)
    expect(screen.getByText('Fix Safari layout shift on dashboard')).toBeInTheDocument()
  })

  it('restores saved tasks instead of reseeding', () => {
    localStorage.setItem(
      TASKS_KEY,
      JSON.stringify([
        {
          id: 'saved',
          title: 'Only saved task',
          notes: '',
          status: 'todo',
          priority: 'low',
          dueDate: null,
          createdAt: 1,
        },
      ]),
    )

    render(<App />)

    expect(screen.getByText('Only saved task')).toBeInTheDocument()
    expect(screen.queryByText('Fix Safari layout shift on dashboard')).not.toBeInTheDocument()
  })

  it('creates a task from the dialog', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'New task' }))
    await user.type(screen.getByLabelText('Title'), 'Draft the launch checklist')
    await user.type(screen.getByLabelText('Notes'), 'Owners and dates for each step')
    await user.click(screen.getByRole('radio', { name: 'High' }))
    await user.click(screen.getByRole('button', { name: 'Create task' }))

    expect(screen.getByText('Draft the launch checklist')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    const created = storedTasks().find(
      (task: { title: string }) => task.title === 'Draft the launch checklist',
    )
    expect(created).toMatchObject({ priority: 'high', status: 'todo' })
  })

  it('refuses to create a task without a title', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'New task' }))
    await user.type(screen.getByLabelText('Title'), '   ')

    expect(screen.getByRole('button', { name: 'Create task' })).toBeDisabled()
  })

  it('edits an existing task', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Edit Write release notes for v2.4' }))
    const title = screen.getByLabelText('Title')
    await user.clear(title)
    await user.type(title, 'Write release notes for v2.5')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(screen.getByText('Write release notes for v2.5')).toBeInTheDocument()
    expect(screen.queryByText('Write release notes for v2.4')).not.toBeInTheDocument()
  })

  it('closes the dialog on Escape without saving', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'New task' }))
    await user.type(screen.getByLabelText('Title'), 'Discarded task')
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText('Discarded task')).not.toBeInTheDocument()
  })

  it('deletes a task and restores it with undo', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Delete Archive legacy design files' }))

    expect(screen.queryByText('Archive legacy design files')).not.toBeInTheDocument()
    // dnd-kit also renders a role="status" live region, so match the toast by text.
    expect(screen.getByText('Task deleted')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Undo' }))

    expect(screen.getByText('Archive legacy design files')).toBeInTheDocument()
    expect(screen.queryByText('Task deleted')).not.toBeInTheDocument()
  })

  it('filters the board with search and clears it again', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByRole('searchbox', { name: 'Search tasks' }), 'Safari')

    expect(screen.getByText('Fix Safari layout shift on dashboard')).toBeInTheDocument()
    expect(screen.queryByText('Finalize Q1 onboarding flow')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear search' }))

    expect(screen.getByText('Finalize Q1 onboarding flow')).toBeInTheDocument()
  })

  it('tracks progress as tasks are completed', async () => {
    const user = userEvent.setup()
    render(<App />)

    const before = Number(
      screen.getByRole('progressbar', { name: 'Overall progress' }).getAttribute('aria-valuenow'),
    )

    await user.click(screen.getByRole('button', { name: 'Edit Finalize Q1 onboarding flow' }))
    await user.click(screen.getByRole('radio', { name: 'Done' }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    const after = Number(
      screen.getByRole('progressbar', { name: 'Overall progress' }).getAttribute('aria-valuenow'),
    )

    expect(after).toBeGreaterThan(before)
  })

  it('moves a task between columns through the status field', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Edit Set up weekly customer interview loop' }))
    await user.click(screen.getByRole('radio', { name: 'In progress' }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    const doing = screen.getByRole('region', { name: 'In progress' })
    expect(within(doing).getByText('Set up weekly customer interview loop')).toBeInTheDocument()
  })

  it('toggles between light and dark mode and remembers the choice', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(document.documentElement.dataset.theme).toBe('light')

    await user.click(screen.getByRole('button', { name: 'Switch to dark mode' }))

    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')

    await user.click(screen.getByRole('button', { name: 'Switch to light mode' }))
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('renders the Demo page by default at / and simulates agent risk scoring with video proof', async () => {
    window.history.replaceState(null, '', '/')
    const user = userEvent.setup()
    render(<App />)

    expect(screen.getByRole('heading', { name: 'Goal of the App' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Agent Features & Functions' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Where It Can Be Used' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Strategy' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'How It Can Be Deployed' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Simulate: style: adjust button hover contrast' }))

    expect(screen.getByText('Risk 8/100')).toBeInTheDocument()
    expect(screen.getByText('REC ● VERIFYING')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Open Task Board' }))
    expect(screen.getByRole('heading', { name: 'To do' })).toBeInTheDocument()
  })
})

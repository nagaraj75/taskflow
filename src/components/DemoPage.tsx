import { useState } from 'react'
import type { TaskDraft } from '../lib/tasks'
import { IconPlus } from './icons'

interface DemoPageProps {
  onOpenBoard: () => void
  onAddDemoTasks: (drafts: TaskDraft[]) => void
}

interface AgentPreset {
  id: string
  label: string
  goal: string
  tasks: TaskDraft[]
}

const AGENT_PRESETS: AgentPreset[] = [
  {
    id: 'launch',
    label: 'Product Launch',
    goal: 'Prepare TaskFlow v2.5 for public release on Vercel',
    tasks: [
      {
        title: 'Audit production build and bundle size',
        notes: 'Verify tsc --noEmit and vite build output in dist/',
        status: 'done',
        priority: 'medium',
        dueDate: null,
      },
      {
        title: 'Run end-to-end smoke test on Vercel preview',
        notes: 'Check drag-and-drop, theme persistence, and /demo route',
        status: 'doing',
        priority: 'high',
        dueDate: null,
      },
      {
        title: 'Publish release announcement and changelog',
        notes: 'Share live URL and key workflow highlights',
        status: 'todo',
        priority: 'low',
        dueDate: null,
      },
    ],
  },
  {
    id: 'sprint',
    label: 'Bug Triage Sprint',
    goal: 'Stabilize mobile layout and keyboard navigation',
    tasks: [
      {
        title: 'Verify touch drag activation delay on mobile',
        notes: 'Ensure scrolling the board does not accidentally drag cards',
        status: 'doing',
        priority: 'high',
        dueDate: null,
      },
      {
        title: 'Test keyboard sorting across all three columns',
        notes: 'Confirm screen reader announcements and focus rings',
        status: 'todo',
        priority: 'medium',
        dueDate: null,
      },
    ],
  },
]

const FEATURES = [
  {
    title: 'Goal-to-Task Decomposition',
    description:
      'Breaks high-level objectives into concrete, prioritized tasks ready for execution on the board.',
  },
  {
    title: 'Smart Prioritization & Triage',
    description:
      'Assigns high, medium, and low priority levels with due dates and overdue alerts to keep focus sharp.',
  },
  {
    title: 'Drag-and-Drop & Keyboard Control',
    description:
      'Smooth pointer, touch, and keyboard-accessible card movement across To do, In progress, and Done.',
  },
  {
    title: 'Local-First Persistence & Undo',
    description:
      'Saves every change instantly to browser storage with search filtering, theme memory, and delete undo.',
  },
]

const USE_CASES = [
  {
    title: 'Engineering & Product Sprints',
    description: 'Track feature delivery, bug triage, and release checklists without heavy project-tool overhead.',
  },
  {
    title: 'Personal Daily Planning',
    description: 'Organize deep work, errands, and deadlines in a fast, distraction-free workspace.',
  },
  {
    title: 'Launch & Content Workflows',
    description: 'Coordinate drafts, reviews, and publish dates from initial idea to shipped milestone.',
  },
  {
    title: 'Demos & Stakeholder Reviews',
    description: 'Showcase an interactive, zero-login workflow immediately from a single Vercel URL.',
  },
]

const STRATEGY_STEPS = [
  {
    step: '01',
    title: 'Local-First Speed',
    description: 'Zero backend latency or sign-up friction — the app loads and persists state immediately.',
  },
  {
    step: '02',
    title: 'Human-in-the-Loop Agent',
    description: 'The agent structures goals into actionable drafts while you stay in full control of priorities.',
  },
  {
    step: '03',
    title: 'Composable Architecture',
    description: 'Clean React + TypeScript state reducers make it straightforward to plug in APIs or AI endpoints later.',
  },
]

const DEPLOY_STEPS = [
  {
    step: '1. Configure',
    detail: 'Set framework to Vite, build command to npm run build, and output directory to dist in vercel.json.',
  },
  {
    step: '2. SPA Routing',
    detail: 'Include a rewrite rule from /(.*) to /index.html so direct visits to /demo resolve cleanly.',
  },
  {
    step: '3. Ship',
    detail: 'Push to GitHub (or run vercel --prod) to trigger an automated Node 22.x build and global edge deploy.',
  },
]

export function DemoPage({ onOpenBoard, onAddDemoTasks }: DemoPageProps) {
  const [selectedId, setSelectedId] = useState<string>(AGENT_PRESETS[0].id)
  const [addedNotice, setAddedNotice] = useState<string | null>(null)

  const preset = AGENT_PRESETS.find((item) => item.id === selectedId) ?? AGENT_PRESETS[0]

  function handleApplyPreset() {
    onAddDemoTasks(preset.tasks)
    setAddedNotice(`Added ${preset.tasks.length} tasks to your board`)
  }

  return (
    <div className="demo-page">
      <section className="demo-hero" aria-labelledby="demo-hero-title">
        <span className="demo-badge">Introduction &amp; Product Demo</span>
        <h1 id="demo-hero-title">From high-level goals to structured execution</h1>
        <p className="demo-lead">
          TaskFlow combines a fast, local-first Kanban board with an agentic workflow model. Its goal
          is simple: help individuals and teams turn raw objectives into prioritized, trackable work
          with zero setup friction.
        </p>
        <div className="demo-hero-actions">
          <button type="button" className="button button-primary" onClick={onOpenBoard}>
            Open Live Board
          </button>
          <a href="#demo-deploy" className="button button-secondary">
            Deployment Guide
          </a>
        </div>
      </section>

      <section className="demo-section" aria-labelledby="demo-goal-title">
        <div className="demo-section-head">
          <h2 id="demo-goal-title">Goal of the App</h2>
          <p>Why TaskFlow exists and what problem it solves.</p>
        </div>
        <div className="demo-callout">
          <p>
            Most task managers force you through accounts, workspaces, and slow sync before you can
            capture a single idea. TaskFlow&apos;s goal is to deliver an instant, calm execution
            surface where agent-assisted planning and manual drag-and-drop control work side by side.
          </p>
        </div>
      </section>

      <section className="demo-section" aria-labelledby="demo-features-title">
        <div className="demo-section-head">
          <h2 id="demo-features-title">Agent Features &amp; Functions</h2>
          <p>Core capabilities powering planning, prioritization, and execution.</p>
        </div>
        <div className="demo-grid">
          {FEATURES.map((feature) => (
            <article key={feature.title} className="demo-card">
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="demo-section" aria-labelledby="demo-interactive-title">
        <div className="demo-section-head">
          <h2 id="demo-interactive-title">Interactive Agent Breakdown</h2>
          <p>Select a goal to preview how the agent structures tasks, then send them to your board.</p>
        </div>
        <div className="demo-sandbox">
          <div className="demo-preset-tabs" role="tablist" aria-label="Agent goal presets">
            {AGENT_PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={item.id === preset.id}
                className={`demo-tab ${item.id === preset.id ? 'is-active' : ''}`}
                onClick={() => {
                  setSelectedId(item.id)
                  setAddedNotice(null)
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          <p className="demo-preset-goal">
            <strong>Goal:</strong> {preset.goal}
          </p>

          <ul className="demo-task-list">
            {preset.tasks.map((task) => (
              <li key={task.title} className="demo-task-item">
                <div>
                  <span className="demo-task-title">{task.title}</span>
                  <span className="demo-task-notes">{task.notes}</span>
                </div>
                <span className={`badge badge-${task.priority}`}>{task.priority}</span>
              </li>
            ))}
          </ul>

          <div className="demo-sandbox-footer">
            <button type="button" className="button button-primary" onClick={handleApplyPreset}>
              <IconPlus />
              Add Tasks to Board
            </button>
            {addedNotice && (
              <span className="demo-notice" role="status">
                {addedNotice}
              </span>
            )}
          </div>
        </div>
      </section>

      <section className="demo-section" aria-labelledby="demo-usecases-title">
        <div className="demo-section-head">
          <h2 id="demo-usecases-title">Where It Can Be Used</h2>
          <p>Practical environments where TaskFlow fits naturally.</p>
        </div>
        <div className="demo-grid">
          {USE_CASES.map((item) => (
            <article key={item.title} className="demo-card">
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="demo-section" aria-labelledby="demo-strategy-title">
        <div className="demo-section-head">
          <h2 id="demo-strategy-title">Strategy</h2>
          <p>Design principles behind the product and architecture.</p>
        </div>
        <div className="demo-grid demo-grid-3">
          {STRATEGY_STEPS.map((item) => (
            <article key={item.step} className="demo-card">
              <span className="demo-step">{item.step}</span>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="demo-deploy" className="demo-section" aria-labelledby="demo-deploy-title">
        <div className="demo-section-head">
          <h2 id="demo-deploy-title">How It Can Be Deployed</h2>
          <p>Built as a static Vite SPA ready for Vercel edge hosting.</p>
        </div>
        <div className="demo-grid demo-grid-3">
          {DEPLOY_STEPS.map((item) => (
            <article key={item.step} className="demo-card">
              <h3>{item.step}</h3>
              <p>{item.detail}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}

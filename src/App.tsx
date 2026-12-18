import { useEffect, useState } from 'react'
import {
  createAuditEvent,
  loadAgentChanges,
  loadAuditEvents,
  saveAgentChanges,
  saveAuditEvents,
  seedAgentChanges,
  seedInitialAuditEvents,
  seedStakeholderProject,
  type AgentChange,
  type AuditEvent,
} from './lib/agent'
import { useTheme } from './hooks/useTheme'
import { AgentConsole } from './components/AgentConsole'
import type { ResolutionMeta } from './components/AuditDetailPanel'
import { DemoPage } from './components/DemoPage'
import { IconMoon, IconSun } from './components/icons'

type ViewMode = 'agent' | 'demo'

function viewFromPath(pathname: string): ViewMode {
  return pathname.replace(/\/+$/, '') === '/demo' ? 'demo' : 'agent'
}

export default function App() {
  const [view, setView] = useState<ViewMode>(() => viewFromPath(window.location.pathname))
  const [changes, setChanges] = useState<AgentChange[]>(() => loadAgentChanges())
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>(() => loadAuditEvents(changes))
  const { theme, toggle: toggleTheme } = useTheme()

  useEffect(() => {
    saveAgentChanges(changes)
  }, [changes])

  useEffect(() => {
    saveAuditEvents(auditEvents)
  }, [auditEvents])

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

  function handleAddChange(change: AgentChange) {
    setChanges((prev) => [change, ...prev])
    setAuditEvents((prev) => [
      createAuditEvent({
        actor: change.isDemo ? 'ReviewAgent Evaluator' : 'GitHub Sync',
        action: 'change_evaluated',
        objectRef: `${change.repoLabel}#${change.prDisplayNumber ?? change.id}`,
        before: 'submitted',
        after: change.status,
        reason: `Risk ${change.review.score}/100 (Tier ${change.review.auditTier}): ${change.summary}`,
        correlationId: `SHA-${change.commitSha ?? change.id}`,
      }),
      ...prev,
    ])
  }

  async function handleResolveChange(
    id: string,
    nextStatus: 'auto-merged' | 'rejected',
    meta?: ResolutionMeta,
  ) {
    const change = changes.find((item) => item.id === id)
    if (!change) return

    if (nextStatus === 'auto-merged' && change.repo && change.prNumber && !change.isDemo) {
      const res = await fetch('/api/merge', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Idempotency-Key': `${change.repo}#${change.prNumber}@${change.commitSha ?? change.id}`,
        },
        body: JSON.stringify({
          repo: change.repo,
          prNumber: change.prNumber,
          commitTitle: `ReviewAgent merge PR #${change.prNumber}`,
          sha: change.commitSha,
        }),
      })
      const data = (await res.json().catch(() => null)) as { error?: string } | null
      if (!res.ok) {
        throw new Error(data?.error || `Merge failed (${res.status})`)
      }
    }

    const isCanaryRevert = nextStatus === 'rejected' && change.status === 'auto-merged'
    setChanges((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              status: nextStatus,
              canaryStatus: isCanaryRevert ? 'auto-reverted' : item.canaryStatus,
              mergedAt: nextStatus === 'auto-merged' ? new Date().toISOString() : null,
            }
          : item,
      ),
    )
    setAuditEvents((prev) => [
      createAuditEvent({
        actor: meta?.actor || (isCanaryRevert ? 'Canary Monitor' : 'Human Reviewer'),
        action: isCanaryRevert
          ? 'canary_auto_revert'
          : nextStatus === 'auto-merged'
            ? 'human_approve_merge'
            : 'human_reject',
        objectRef: `${change.repoLabel}#${change.prDisplayNumber ?? change.id}`,
        before: change.status,
        after: isCanaryRevert ? 'auto-reverted' : nextStatus,
        reason:
          meta?.reason ||
          (isCanaryRevert
            ? 'Simulated canary error spike triggered auto-revert'
            : 'Human resolution recorded'),
        correlationId: `SHA-${change.commitSha ?? change.id}`,
      }),
      ...prev,
    ])
  }

  function handleLoadStakeholderProject() {
    const next = seedStakeholderProject()
    setChanges(next)
    setAuditEvents(seedInitialAuditEvents(next))
    navigate('agent')
  }

  function handleResetDemoPack() {
    const next = seedAgentChanges()
    setChanges(next)
    setAuditEvents(seedInitialAuditEvents(next))
    navigate('agent')
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-left">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-name">ReviewAgent</span>
          </div>

          <nav className="app-nav" aria-label="Primary">
            <button
              type="button"
              className={`nav-link ${view === 'agent' ? 'is-active' : ''}`}
              aria-current={view === 'agent' ? 'page' : undefined}
              onClick={() => navigate('agent')}
            >
              Agent Console
            </button>
            <button
              type="button"
              className={`nav-link ${view === 'demo' ? 'is-active' : ''}`}
              aria-current={view === 'demo' ? 'page' : undefined}
              onClick={() => navigate('demo')}
            >
              Intro &amp; Strategy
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
        </div>
      </header>

      <main className="app-main">
        {view === 'demo' ? (
          <DemoPage
            onOpenBoard={() => navigate('agent')}
            onLaunchShowcase={handleLoadStakeholderProject}
          />
        ) : (
          <AgentConsole
            changes={changes}
            auditEvents={auditEvents}
            onAddChange={handleAddChange}
            onResolveChange={handleResolveChange}
            onLoadShowcase={handleLoadStakeholderProject}
            onResetDemoPack={handleResetDemoPack}
          />
        )}
      </main>

      <footer className="app-footer">
        <p>Built by Nagaraj Yekkala · Powered by Autonomous Review Agents</p>
      </footer>
    </div>
  )
}

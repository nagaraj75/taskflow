import { useEffect, useState } from 'react'
import {
  completePendingChecks,
  createAuditEvent,
  loadAgentChanges,
  loadAuditEvents,
  reverifyChange,
  saveAgentChanges,
  saveAuditEvents,
  seedAgentChanges,
  seedInitialAuditEvents,
  seedStakeholderProject,
  type AgentChange,
  type AuditEvent,
  type AuditTier,
} from './lib/agent'
import { useTheme } from './hooks/useTheme'
import { AgentConsole, type StatusFilter } from './components/AgentConsole'
import type { ResolutionMeta } from './components/AuditDetailPanel'
import { DemoPage } from './components/DemoPage'
import { ExecutiveDashboard } from './components/ExecutiveDashboard'
import { GovernancePanel } from './components/GovernancePanel'
import { ReportsAuditCenter } from './components/ReportsAuditCenter'
import { WorkflowMonitor } from './components/WorkflowMonitor'
import { CodeGuardMark, IconMoon, IconSun } from './components/icons'

type ViewMode = 'queue' | 'dashboard' | 'workflow' | 'reports' | 'governance' | 'demo'

const VIEW_PATHS: Record<ViewMode, string> = {
  queue: '/',
  dashboard: '/dashboard',
  workflow: '/workflow',
  reports: '/reports',
  governance: '/governance',
  demo: '/demo',
}

const VIEW_TITLES: Record<ViewMode, string> = {
  queue: 'Review Queue',
  dashboard: 'Executive Dashboard',
  workflow: 'Workflow Monitor',
  reports: 'Reports & Audit',
  governance: 'Governance & Policy',
  demo: 'Intro & Strategy',
}

function viewFromPath(pathname: string): ViewMode {
  const normalized = pathname.replace(/\/+$/, '') || '/'
  if (normalized === '/demo') return 'demo'
  if (normalized === '/dashboard') return 'dashboard'
  if (normalized === '/workflow') return 'workflow'
  if (normalized === '/reports') return 'reports'
  if (normalized === '/governance') return 'governance'
  return 'queue'
}

export default function App() {
  const [view, setView] = useState<ViewMode>(() => viewFromPath(window.location.pathname))
  const [changes, setChanges] = useState<AgentChange[]>(() => loadAgentChanges())
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>(() => loadAuditEvents(changes))
  const [shadowRepos, setShadowRepos] = useState<string[]>([])
  const [rolloutPhase, setRolloutPhase] = useState<number>(1)
  const [selectedId, setSelectedId] = useState<string>(() => changes[0]?.id ?? '')
  const [queueFilter, setQueueFilter] = useState<StatusFilter>('all')
  const [queueRepoFilter, setQueueRepoFilter] = useState<string>('all')
  const [queueTierFilter, setQueueTierFilter] = useState<'all' | AuditTier>('all')
  const [queueQuery, setQueueQuery] = useState<string>('')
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
    const targetPath = VIEW_PATHS[next]
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath)
    }
  }

  function openQueueWithChange(id: string) {
    setSelectedId(id)
    setQueueFilter('all')
    setQueueRepoFilter('all')
    setQueueTierFilter('all')
    navigate('queue')
  }

  function handleAddChange(change: AgentChange) {
    const isShadow = shadowRepos.includes(change.repoLabel)
    const effectiveChange: AgentChange =
      isShadow && change.status === 'auto-merged'
        ? {
            ...change,
            status: 'awaiting-human',
            canaryStatus: 'none',
            mergedAt: null,
            summary: `${change.summary} [Shadow-only repo: held for human sign-off]`,
          }
        : change

    setChanges((prev) => [effectiveChange, ...prev])
    setAuditEvents((prev) => [
      createAuditEvent({
        actor: effectiveChange.isDemo ? 'ReviewAgent Evaluator' : 'GitHub Sync',
        action: 'change_evaluated',
        objectRef: `${effectiveChange.repoLabel}#${effectiveChange.prDisplayNumber ?? effectiveChange.id}`,
        before: 'submitted',
        after: effectiveChange.status,
        reason: `Risk ${effectiveChange.review.score}/100 (Tier ${effectiveChange.review.auditTier}): ${effectiveChange.summary}`,
        correlationId: `SHA-${effectiveChange.commitSha ?? effectiveChange.id}`,
      }),
      ...prev,
    ])
  }

  function handleReverifyChange(id: string) {
    const target = changes.find((item) => item.id === id)
    if (!target) return
    const updated = reverifyChange(target)
    setChanges((prev) => prev.map((item) => (item.id === id ? updated : item)))
    setAuditEvents((prev) => [
      createAuditEvent({
        actor: 'Validation Agent',
        action: 'reverified_sha',
        objectRef: `${updated.repoLabel}#${updated.prDisplayNumber ?? updated.id}`,
        before: target.status,
        after: updated.status,
        reason: `Re-verified evidence against head SHA ${updated.commitSha} (attempt #${updated.retryCount}).`,
        correlationId: `SHA-${updated.commitSha ?? updated.id}`,
      }),
      ...prev,
    ])
  }

  function handleCompleteChecks(id: string, passed: boolean) {
    const target = changes.find((item) => item.id === id)
    if (!target) return
    const updated = completePendingChecks(target, passed)
    setChanges((prev) => prev.map((item) => (item.id === id ? updated : item)))
    setAuditEvents((prev) => [
      createAuditEvent({
        actor: 'Validation Runner',
        action: 'checks_completed',
        objectRef: `${updated.repoLabel}#${updated.prDisplayNumber ?? updated.id}`,
        before: target.status,
        after: updated.status,
        reason: passed
          ? `Pending CI checks and Playwright proof completed cleanly on SHA ${updated.commitSha}.`
          : `Pending CI checks failed on SHA ${updated.commitSha}; blocked fail-closed.`,
        correlationId: `SHA-${updated.commitSha ?? updated.id}`,
      }),
      ...prev,
    ])
  }

  function handleToggleShadowRepo(repo: string) {
    const willBeShadow = !shadowRepos.includes(repo)
    setShadowRepos((prev) =>
      willBeShadow ? [...prev, repo] : prev.filter((item) => item !== repo),
    )
    setAuditEvents((prev) => [
      createAuditEvent({
        actor: 'Nagaraj Y. (Platform Admin)',
        action: 'repo_allowlist_toggled',
        objectRef: repo,
        before: willBeShadow ? 'allowlisted' : 'shadow_only',
        after: willBeShadow ? 'shadow_only' : 'allowlisted',
        reason: willBeShadow
          ? `Switched ${repo} to Shadow Only; autonomous merges paused.`
          : `Re-enabled ${repo} in repository allowlist.`,
        correlationId: `GOV-${repo}`,
      }),
      ...prev,
    ])
  }

  function handleChangeRolloutPhase(phase: number) {
    const prevPhase = rolloutPhase
    setRolloutPhase(phase)
    setAuditEvents((prev) => [
      createAuditEvent({
        actor: 'Nagaraj Y. (Platform Admin)',
        action: 'rollout_phase_changed',
        objectRef: 'governance/rollout',
        before: `phase_${prevPhase}`,
        after: `phase_${phase}`,
        reason: `Switched active rollout stage from Phase ${prevPhase} to Phase ${phase}.`,
        correlationId: `GOV-PHASE-${phase}`,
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
    setSelectedId(next[0]?.id ?? '')
    navigate('queue')
  }

  function handleResetDemoPack() {
    const next = seedAgentChanges()
    setChanges(next)
    setAuditEvents(seedInitialAuditEvents(next))
    setSelectedId(next[0]?.id ?? '')
    navigate('queue')
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-left">
          <button
            type="button"
            className="brand brand-button"
            onClick={() => navigate('queue')}
            aria-label="CodeGuard AI Home"
          >
            <CodeGuardMark className="brand-svg" />
            <span className="brand-name">
              CodeGuard <span className="brand-ai">AI</span>
            </span>
          </button>
          <span className="header-breadcrumb" aria-label="Current workspace">
            {VIEW_TITLES[view]}
          </span>
        </div>

        <div className="header-actions">
          <span className="demo-data-badge">Phase {rolloutPhase}</span>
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

      <div className="app-shell">
        <aside className="app-sidebar" aria-label="Primary navigation">
          <div className="sidebar-section">
            <span className="sidebar-label">Control Plane</span>
            <div className="sidebar-nav" role="tablist" aria-label="Console Views">
              {(
                [
                  ['queue', `Review Queue (${changes.length})`],
                  ['dashboard', 'Executive Dashboard'],
                  ['workflow', 'Workflow Monitor'],
                  ['reports', 'Reports & Audit'],
                  ['governance', 'Governance & Policy'],
                ] as const
              ).map(([tabKey, tabLabel]) => (
                <button
                  key={tabKey}
                  type="button"
                  role="tab"
                  aria-selected={view === tabKey}
                  className={`sidebar-link ${view === tabKey ? 'is-active' : ''}`}
                  onClick={() => navigate(tabKey)}
                >
                  {tabLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="sidebar-section sidebar-section-bottom">
            <span className="sidebar-label">Product &amp; Simulators</span>
            <button
              type="button"
              className={`sidebar-link ${view === 'demo' ? 'is-active' : ''}`}
              aria-current={view === 'demo' ? 'page' : undefined}
              onClick={() => navigate('demo')}
            >
              Intro &amp; Strategy
            </button>
            <div className="sidebar-status-card">
              <strong>Autonomous Gate</strong>
              <span>Safe · Verified · Auditable</span>
            </div>
          </div>
        </aside>

        <main className="app-main">
          {view === 'demo' && (
            <DemoPage
              onOpenBoard={() => navigate('queue')}
              onLaunchShowcase={handleLoadStakeholderProject}
            />
          )}

          {view === 'dashboard' && (
            <ExecutiveDashboard
              changes={changes}
              onInspectChange={openQueueWithChange}
              onOpenFilteredQueue={({ status, tier }) => {
                setQueueFilter(status ?? 'all')
                setQueueTierFilter(tier ?? 'all')
                setQueueRepoFilter('all')
                setQueueQuery('')
                navigate('queue')
              }}
              onReverifyChange={handleReverifyChange}
              onCompleteChecks={handleCompleteChecks}
            />
          )}

          {view === 'workflow' && (
            <WorkflowMonitor
              changes={changes}
              initialSelectedId={selectedId}
              onInspectChange={openQueueWithChange}
              onReverifyChange={handleReverifyChange}
              onCompleteChecks={handleCompleteChecks}
            />
          )}

          {view === 'reports' && (
            <ReportsAuditCenter
              changes={changes}
              auditEvents={auditEvents}
              initialSelectedId={selectedId}
              onInspectChange={openQueueWithChange}
            />
          )}

          {view === 'governance' && (
            <GovernancePanel
              changes={changes}
              shadowRepos={shadowRepos}
              onToggleShadowRepo={handleToggleShadowRepo}
              rolloutPhase={rolloutPhase}
              onChangeRolloutPhase={handleChangeRolloutPhase}
              onFilterQueueByRepo={(repo) => {
                setQueueRepoFilter(repo)
                setQueueFilter('all')
                setQueueTierFilter('all')
                setQueueQuery('')
                navigate('queue')
              }}
              onFilterQueueByQuery={(q) => {
                setQueueQuery(q)
                setQueueFilter('all')
                setQueueRepoFilter('all')
                setQueueTierFilter('all')
                navigate('queue')
              }}
            />
          )}

          {view === 'queue' && (
            <AgentConsole
              changes={changes}
              selectedId={selectedId}
              onSelectId={setSelectedId}
              filter={queueFilter}
              onFilterChange={setQueueFilter}
              repoFilter={queueRepoFilter}
              onRepoFilterChange={setQueueRepoFilter}
              tierFilter={queueTierFilter}
              onTierFilterChange={setQueueTierFilter}
              query={queueQuery}
              onQueryChange={setQueueQuery}
              onAddChange={handleAddChange}
              onResolveChange={handleResolveChange}
              onReverifyChange={handleReverifyChange}
              onCompleteChecks={handleCompleteChecks}
              onLoadShowcase={handleLoadStakeholderProject}
              onResetDemoPack={handleResetDemoPack}
            />
          )}
        </main>
      </div>

      <footer className="app-footer">
        <p>Built by Nagaraj Yekkala · Powered by Autonomous Review Agents</p>
      </footer>
    </div>
  )
}

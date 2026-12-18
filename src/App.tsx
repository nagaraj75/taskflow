import { useEffect, useState } from 'react'
import {
  loadAgentChanges,
  saveAgentChanges,
  seedStakeholderProject,
  type AgentChange,
} from './lib/agent'
import { useTheme } from './hooks/useTheme'
import { AgentConsole } from './components/AgentConsole'
import { DemoPage } from './components/DemoPage'
import { IconMoon, IconSun } from './components/icons'

type ViewMode = 'agent' | 'demo'

function viewFromPath(pathname: string): ViewMode {
  return pathname.replace(/\/+$/, '') === '/demo' ? 'demo' : 'agent'
}

export default function App() {
  const [view, setView] = useState<ViewMode>(() => viewFromPath(window.location.pathname))
  const [changes, setChanges] = useState<AgentChange[]>(() => loadAgentChanges())
  const { theme, toggle: toggleTheme } = useTheme()

  useEffect(() => {
    saveAgentChanges(changes)
  }, [changes])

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
  }

  function handleResolveChange(id: string, nextStatus: 'auto-merged' | 'rejected') {
    setChanges((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              status: nextStatus,
              canaryStatus: nextStatus === 'rejected' && item.status === 'auto-merged' ? 'auto-reverted' : item.canaryStatus,
              mergedAt: nextStatus === 'auto-merged' ? new Date().toISOString() : null,
            }
          : item,
      ),
    )
  }

  function handleLoadStakeholderProject() {
    setChanges(seedStakeholderProject())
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
            onAddChange={handleAddChange}
            onResolveChange={handleResolveChange}
            onLoadShowcase={handleLoadStakeholderProject}
          />
        )}
      </main>

      <footer className="app-footer">
        <p>Built by Nagaraj Yekkala · Powered by Autonomous Review Agents</p>
      </footer>
    </div>
  )
}

import { useMemo, useState } from 'react'
import {
  AGENT_STATUS_LABELS,
  type AgentChange,
  type AgentStatus,
  type WorkflowStageStatus,
} from '../lib/agent'

interface WorkflowMonitorProps {
  changes: AgentChange[]
  initialSelectedId?: string
  onInspectChange: (id: string) => void
  onReverifyChange?: (id: string) => void
  onCompleteChecks?: (id: string, passed: boolean) => void
}

const STAGE_STATUS_LABELS: Record<WorkflowStageStatus, string> = {
  completed: 'Completed',
  blocked: 'Blocked',
  hold: 'Hold',
  reverify: 'Re-verify',
  pending: 'Awaiting Human',
  skipped: 'Skipped',
}

export function WorkflowMonitor({
  changes,
  initialSelectedId,
  onInspectChange,
  onReverifyChange,
  onCompleteChecks,
}: WorkflowMonitorProps) {
  const [selectedId, setSelectedId] = useState<string>(initialSelectedId || changes[0]?.id || '')
  const [selectedStageId, setSelectedStageId] = useState<number>(5)
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | AgentStatus>('all')

  const active = changes.find((c) => c.id === selectedId) ?? changes[0]
  const activeStage =
    active?.workflowTrace.find((s) => s.id === selectedStageId) ?? active?.workflowTrace[0]

  const filteredQueue = useMemo(
    () =>
      outcomeFilter === 'all' ? changes : changes.filter((c) => c.status === outcomeFilter),
    [changes, outcomeFilter],
  )

  if (!active) {
    return (
      <div className="demo-callout">
        <p>No evaluated changes available for workflow inspection.</p>
      </div>
    )
  }

  return (
    <div className="workflow-monitor" aria-label="Agent Workflow Monitor">
      <div className="exec-banner">
        <div>
          <h2>Agent Workflow Monitor — 10-Stage Decision Lifecycle</h2>
          <p>
            Click any stage card to inspect its gate rule, SHA, and findings. Held or stale runs can
            be re-verified or resolved against the head SHA below.
          </p>
        </div>
        <div className="exec-banner-controls">
          <span className="demo-data-badge">
            {active.isDemo ? 'Seeded Execution Trace' : 'Live Synced Trace'}
          </span>
          <label className="exec-repo-select">
            <span>Inspect PR</span>
            <select value={active.id} onChange={(e) => setSelectedId(e.target.value)}>
              {changes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.prDisplayNumber ? `#${c.prDisplayNumber}` : c.id} · {c.title}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <section className="exec-panel">
        <div className="workflow-summary-bar">
          <div>
            <strong>
              {active.prDisplayNumber ? `#${active.prDisplayNumber}` : active.id} — {active.title}
            </strong>
            <p className="agent-branch">
              {active.repoLabel} · {active.branch} · SHA <code>{active.commitSha}</code> · Author{' '}
              {active.authorDisplay} · Elapsed {active.elapsedSec}s · Retries {active.retryCount}
            </p>
          </div>
          <div className="workflow-summary-right">
            <span className={`agent-status agent-status-${active.status}`}>
              {AGENT_STATUS_LABELS[active.status]}
            </span>
            {onReverifyChange && active.status === 'reverify' && (
              <button
                type="button"
                className="button button-primary button-xs"
                onClick={() => onReverifyChange(active.id)}
              >
                Re-run Validation on Head SHA
              </button>
            )}
            {onCompleteChecks && active.status === 'checks-pending' && (
              <>
                <button
                  type="button"
                  className="button button-primary button-xs"
                  onClick={() => onCompleteChecks(active.id, true)}
                >
                  Complete Checks (Pass)
                </button>
                <button
                  type="button"
                  className="button button-secondary button-xs"
                  onClick={() => onCompleteChecks(active.id, false)}
                >
                  Simulate Check Fail
                </button>
              </>
            )}
            <button
              type="button"
              className="button button-secondary button-xs"
              onClick={() => onInspectChange(active.id)}
            >
              Open Full Detail
            </button>
          </div>
        </div>

        <ol className="workflow-stages-grid" aria-label="10-stage execution pipeline">
          {active.workflowTrace.map((stage) => {
            const isSelected = stage.id === activeStage?.id
            return (
              <li key={stage.id}>
                <button
                  type="button"
                  className={`workflow-stage-card workflow-stage-${stage.status} workflow-stage-btn ${isSelected ? 'is-selected' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedStageId(stage.id)}
                >
                  <div className="workflow-stage-top">
                    <span className="workflow-stage-num">Stage {stage.id}</span>
                    <span className={`workflow-stage-badge workflow-badge-${stage.status}`}>
                      {STAGE_STATUS_LABELS[stage.status]}
                    </span>
                  </div>
                  <h4>{stage.name}</h4>
                  <p className="workflow-stage-output">{stage.output}</p>
                  <div className="workflow-stage-meta">
                    <span>Gate: {stage.gate}</span>
                    <span>
                      SHA <code>{stage.sha}</code> · {stage.durationSec}s
                    </span>
                  </div>
                </button>
              </li>
            )
          })}
        </ol>

        {activeStage && (
          <div className="stage-inspector-box" aria-label="Selected stage details">
            <div className="stage-inspector-head">
              <strong>
                Stage {activeStage.id} Inspector: {activeStage.name}
              </strong>
              <span className={`workflow-stage-badge workflow-badge-${activeStage.status}`}>
                {STAGE_STATUS_LABELS[activeStage.status]}
              </span>
            </div>
            <div className="stage-inspector-grid">
              <div>
                <span>Gate Rule</span>
                <strong>{activeStage.gate}</strong>
              </div>
              <div>
                <span>Commit SHA</span>
                <strong>
                  <code>{activeStage.sha}</code>
                </strong>
              </div>
              <div>
                <span>Duration</span>
                <strong>{activeStage.durationSec}s</strong>
              </div>
              <div>
                <span>Timestamp</span>
                <strong>{activeStage.timestamp.slice(0, 19).replace('T', ' ')} UTC</strong>
              </div>
            </div>
            <p className="stage-inspector-output">
              <strong>Emitted Output:</strong> {activeStage.output}
            </p>
          </div>
        )}
      </section>

      <section className="exec-panel" aria-label="All pipeline executions">
        <div className="exec-panel-head">
          <div>
            <h3>Pipeline Executions Across Queue ({filteredQueue.length})</h3>
            <span className="exec-panel-sub">Click a PR # to inspect its 10-stage trace</span>
          </div>
          <div className="agent-filters" role="group" aria-label="Filter workflow executions">
            {(
              [
                ['all', 'All'],
                ['auto-merged', 'Auto-merged'],
                ['awaiting-human', 'Needs human'],
                ['checks-pending', 'Checks pending'],
                ['reverify', 'Re-verify'],
                ['rejected', 'Blocked'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`demo-tab ${outcomeFilter === key ? 'is-active' : ''}`}
                onClick={() => setOutcomeFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="exec-table-wrap">
          <table className="exec-table">
            <thead>
              <tr>
                <th>PR</th>
                <th>Repository</th>
                <th>Current Stage</th>
                <th>SHA</th>
                <th>Retries</th>
                <th>Elapsed</th>
                <th>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {filteredQueue.map((c) => (
                <tr key={c.id} className={c.id === active.id ? 'is-selected-row' : undefined}>
                  <td>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => setSelectedId(c.id)}
                    >
                      {c.prDisplayNumber ? `#${c.prDisplayNumber}` : c.id}
                    </button>
                  </td>
                  <td>{c.repoLabel}</td>
                  <td>{c.currentStage}</td>
                  <td>
                    <code>{c.commitSha}</code>
                  </td>
                  <td>{c.retryCount}</td>
                  <td>{c.elapsedSec}s</td>
                  <td>
                    <span className={`agent-status agent-status-${c.status}`}>
                      {AGENT_STATUS_LABELS[c.status]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

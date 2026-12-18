import { useState } from 'react'
import { AGENT_STATUS_LABELS, type AgentChange, type WorkflowStageStatus } from '../lib/agent'

interface WorkflowMonitorProps {
  changes: AgentChange[]
  initialSelectedId?: string
  onInspectChange: (id: string) => void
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
}: WorkflowMonitorProps) {
  const [selectedId, setSelectedId] = useState<string>(initialSelectedId || changes[0]?.id || '')
  const active = changes.find((c) => c.id === selectedId) ?? changes[0]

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
            Event-backed, SHA-bound lifecycle trace from PR intake through policy gate, controlled
            merge, and audit archiving. No simulated progress bars are fabricated.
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
          {active.workflowTrace.map((stage) => (
            <li key={stage.id} className={`workflow-stage-card workflow-stage-${stage.status}`}>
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
            </li>
          ))}
        </ol>
      </section>

      <section className="exec-panel" aria-label="All pipeline executions">
        <div className="exec-panel-head">
          <h3>Pipeline Executions Across Queue ({changes.length})</h3>
          <span className="exec-panel-sub">Status, current stage, retries &amp; elapsed time</span>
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
              {changes.map((c) => (
                <tr
                  key={c.id}
                  className={c.id === active.id ? 'is-selected-row' : undefined}
                >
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

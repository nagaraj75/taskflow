import { useMemo, useState } from 'react'
import { AGENT_STATUS_LABELS, type AgentChange } from '../lib/agent'

interface ExecutiveDashboardProps {
  changes: AgentChange[]
  onInspectChange: (id: string) => void
}

export function ExecutiveDashboard({ changes, onInspectChange }: ExecutiveDashboardProps) {
  const [repoFilter, setRepoFilter] = useState<string>('all')

  const repos = useMemo(
    () => ['all', ...Array.from(new Set(changes.map((c) => c.repoLabel)))],
    [changes],
  )

  const scoped = useMemo(
    () => (repoFilter === 'all' ? changes : changes.filter((c) => c.repoLabel === repoFilter)),
    [changes, repoFilter],
  )

  const metrics = useMemo(() => {
    const total = scoped.length
    const autoMerged = scoped.filter((c) => c.status === 'auto-merged').length
    const awaitingHuman = scoped.filter((c) => c.status === 'awaiting-human').length
    const blocked = scoped.filter((c) => c.status === 'rejected').length
    const holds = scoped.filter(
      (c) => c.status === 'checks-pending' || c.status === 'reverify',
    ).length
    const hardFloors = scoped.filter((c) => c.review.floorsTriggered.length > 0).length
    const canaryReverts = scoped.filter((c) => c.canaryStatus === 'auto-reverted').length

    const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0)
    const avgSec =
      total > 0 ? Math.round(scoped.reduce((sum, c) => sum + c.elapsedSec, 0) / total) : 0
    const avgMinLabel = avgSec >= 60 ? `${(avgSec / 60).toFixed(1)} min` : `${avgSec} sec`

    // Estimated reviewer time saved (~15m per auto-merged PR, ~13m per Tier 2 skim)
    const tier2Count = scoped.filter(
      (c) => c.status === 'awaiting-human' && c.review.auditTier === 2,
    ).length
    const estHoursSaved = ((autoMerged * 15 + tier2Count * 13) / 60).toFixed(1)

    const tiers = [
      {
        label: 'Low (0–14 · Tier 0)',
        count: scoped.filter((c) => c.review.score < 15).length,
        tone: 'low',
      },
      {
        label: 'Canary (15–34 · Tier 1)',
        count: scoped.filter((c) => c.review.score >= 15 && c.review.score < 35).length,
        tone: 'info',
      },
      {
        label: 'Elevated (35–64 · Tier 2)',
        count: scoped.filter((c) => c.review.score >= 35 && c.review.score < 65).length,
        tone: 'medium',
      },
      {
        label: 'Critical (65–100 · Tier 3)',
        count: scoped.filter((c) => c.review.score >= 65).length,
        tone: 'high',
      },
    ]

    const hasLive = scoped.some((c) => !c.isDemo)
    const hasDemo = scoped.some((c) => c.isDemo)

    return {
      total,
      autoMerged,
      awaitingHuman,
      blocked,
      holds,
      hardFloors,
      canaryReverts,
      autoRate: pct(autoMerged),
      humanRate: pct(awaitingHuman),
      blockedRate: pct(blocked),
      holdRate: pct(holds),
      avgMinLabel,
      estHoursSaved,
      tiers,
      dataMode: hasLive && hasDemo ? 'Seeded + Live Sync' : hasLive ? 'Live GitHub Sync' : 'Demo / Seeded Dataset',
    }
  }, [scoped])

  return (
    <div className="exec-dashboard" aria-label="Executive Dashboard">
      <div className="exec-banner">
        <div>
          <h2>Executive Dashboard — Value, Autonomy &amp; Safety</h2>
          <p>
            All counts, percentages, and risk tiers below are computed directly from the active{' '}
            <strong>{scoped.length}</strong> PR record(s). Target benchmarks are displayed separately
            from observed dataset figures.
          </p>
        </div>
        <div className="exec-banner-controls">
          <span className="demo-data-badge">{metrics.dataMode}</span>
          <label className="exec-repo-select">
            <span>Repository</span>
            <select value={repoFilter} onChange={(e) => setRepoFilter(e.target.value)}>
              {repos.map((repo) => (
                <option key={repo} value={repo}>
                  {repo === 'all' ? 'All Repositories' : repo}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="exec-kpi-grid">
        <div className="exec-kpi-card">
          <span className="exec-kpi-label">Total PRs (Observed)</span>
          <strong className="exec-kpi-value">{metrics.total}</strong>
          <span className="exec-kpi-sub">Active dataset queue</span>
        </div>
        <div className="exec-kpi-card exec-kpi-ok">
          <span className="exec-kpi-label">Auto-Merged (Observed)</span>
          <strong className="exec-kpi-value">
            {metrics.autoMerged} <small>({metrics.autoRate}%)</small>
          </strong>
          <span className="exec-kpi-sub">All policy &amp; SHA gates passed</span>
        </div>
        <div className="exec-kpi-card exec-kpi-warn">
          <span className="exec-kpi-label">Human Review (Observed)</span>
          <strong className="exec-kpi-value">
            {metrics.awaitingHuman} <small>({metrics.humanRate}%)</small>
          </strong>
          <span className="exec-kpi-sub">Tier 2 skim / Tier 3 review</span>
        </div>
        <div className="exec-kpi-card exec-kpi-danger">
          <span className="exec-kpi-label">Blocked (Observed)</span>
          <strong className="exec-kpi-value">
            {metrics.blocked} <small>({metrics.blockedRate}%)</small>
          </strong>
          <span className="exec-kpi-sub">{metrics.hardFloors} PR(s) triggered hard floors</span>
        </div>
        <div className="exec-kpi-card exec-kpi-hold">
          <span className="exec-kpi-label">Hold / Re-verify (Observed)</span>
          <strong className="exec-kpi-value">
            {metrics.holds} <small>({metrics.holdRate}%)</small>
          </strong>
          <span className="exec-kpi-sub">Fail-closed until SHA verified</span>
        </div>
      </div>

      <div className="exec-two-col">
        <section className="exec-panel" aria-label="Risk Distribution">
          <div className="exec-panel-head">
            <h3>Risk Distribution ({metrics.total} PRs)</h3>
            <span className="demo-data-badge">Computed from dataset</span>
          </div>
          <div className="exec-bars">
            {metrics.tiers.map((bucket) => {
              const width = metrics.total > 0 ? Math.round((bucket.count / metrics.total) * 100) : 0
              return (
                <div key={bucket.label} className="exec-bar-row">
                  <div className="exec-bar-meta">
                    <span>{bucket.label}</span>
                    <strong>
                      {bucket.count} ({width}%)
                    </strong>
                  </div>
                  <div className="exec-bar-track">
                    <div
                      className={`exec-bar-fill exec-bar-${bucket.tone}`}
                      style={{ width: `${width}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
          <div className="exec-submetrics">
            <div>
              <span>Avg Verdict Time (Observed)</span>
              <strong>{metrics.avgMinLabel}</strong>
            </div>
            <div>
              <span>Reviewer Time Saved (Estimated)</span>
              <strong>{metrics.estHoursSaved} hrs</strong>
            </div>
            <div>
              <span>Canary Auto-Reverts (Observed)</span>
              <strong>{metrics.canaryReverts}</strong>
            </div>
          </div>
        </section>

        <section className="exec-panel" aria-label="Product Target Benchmarks">
          <div className="exec-panel-head">
            <h3>Rollout Targets vs. Observed Dataset</h3>
            <span className="demo-data-badge">KPI Caution (Targets != Telemetry)</span>
          </div>
          <p className="exec-caution-note">
            Target thresholds below guide controlled rollout; they are not claims of live
            production telemetry.
          </p>
          <div className="exec-benchmark-list">
            <div className="exec-benchmark-row">
              <span>Routine autonomous merges</span>
              <span>
                Target: <strong>&ge; 55%</strong> · Dataset: <strong>{metrics.autoRate}%</strong>
              </span>
            </div>
            <div className="exec-benchmark-row">
              <span>Human override rate</span>
              <span>
                Target: <strong>&lt; 6%</strong> · Dataset: <strong>Observed in Audit</strong>
              </span>
            </div>
            <div className="exec-benchmark-row">
              <span>Canary auto-revert rate</span>
              <span>
                Target: <strong>&lt; 1%</strong> · Dataset: <strong>{metrics.canaryReverts}</strong>
              </span>
            </div>
            <div className="exec-benchmark-row">
              <span>Honeypot defect recall</span>
              <span>
                Target: <strong>&ge; 98%</strong> · See Intro &amp; Strategy Scorecard
              </span>
            </div>
            <div className="exec-benchmark-row">
              <span>Routine verdict latency</span>
              <span>
                Target: <strong>&lt; 5 min</strong> · Dataset avg:{' '}
                <strong>{metrics.avgMinLabel}</strong>
              </span>
            </div>
          </div>
        </section>
      </div>

      <section className="exec-panel" aria-label="Recent Decisions">
        <div className="exec-panel-head">
          <h3>Recent Decisions</h3>
          <span className="exec-panel-sub">Click any row to inspect full evidence &amp; trace</span>
        </div>
        <div className="exec-table-wrap">
          <table className="exec-table">
            <thead>
              <tr>
                <th>PR</th>
                <th>Change Title</th>
                <th>Repository</th>
                <th>Risk Score</th>
                <th>Tier</th>
                <th>Stage</th>
                <th>Verdict</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {scoped.map((change) => (
                <tr key={change.id}>
                  <td>
                    <code>{change.prDisplayNumber ? `#${change.prDisplayNumber}` : change.id}</code>
                  </td>
                  <td className="exec-table-title">{change.title}</td>
                  <td>{change.repoLabel}</td>
                  <td>
                    <strong>{change.review.score}/100</strong>
                  </td>
                  <td>T{change.review.auditTier}</td>
                  <td>{change.currentStage}</td>
                  <td>
                    <span className={`agent-status agent-status-${change.status}`}>
                      {AGENT_STATUS_LABELS[change.status]}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="button button-secondary button-xs"
                      onClick={() => onInspectChange(change.id)}
                    >
                      Inspect
                    </button>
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

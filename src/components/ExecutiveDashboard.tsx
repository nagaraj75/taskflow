import { useMemo, useState } from 'react'
import {
  AGENT_STATUS_LABELS,
  type AgentChange,
  type AgentStatus,
  type AuditTier,
} from '../lib/agent'

interface ExecutiveDashboardProps {
  changes: AgentChange[]
  onInspectChange: (id: string) => void
  onOpenFilteredQueue?: (filter: { status?: 'all' | AgentStatus; tier?: 'all' | AuditTier }) => void
  onReverifyChange?: (id: string) => void
  onCompleteChecks?: (id: string, passed: boolean) => void
}

type StatusBucket = 'all' | 'auto-merged' | 'awaiting-human' | 'rejected' | 'holds'
type TableSort = 'default' | 'risk-desc' | 'risk-asc' | 'pr-desc'

export function ExecutiveDashboard({
  changes,
  onInspectChange,
  onOpenFilteredQueue,
  onReverifyChange,
  onCompleteChecks,
}: ExecutiveDashboardProps) {
  const [repoFilter, setRepoFilter] = useState<string>('all')
  const [statusBucket, setStatusBucket] = useState<StatusBucket>('all')
  const [tierBucket, setTierBucket] = useState<'all' | AuditTier>('all')
  const [tableSort, setTableSort] = useState<TableSort>('default')
  const [targetAutoPct, setTargetAutoPct] = useState<number>(55)
  const [targetVerdictMin, setTargetVerdictMin] = useState<number>(5)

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
    const avgMin = avgSec / 60
    const avgMinLabel = avgSec >= 60 ? `${avgMin.toFixed(1)} min` : `${avgSec} sec`

    const tier2Count = scoped.filter(
      (c) => c.status === 'awaiting-human' && c.review.auditTier === 2,
    ).length
    const estHoursSaved = ((autoMerged * 15 + tier2Count * 13) / 60).toFixed(1)

    const tiers: Array<{ tier: AuditTier; label: string; count: number; tone: string }> = [
      {
        tier: 0,
        label: 'Low (0–14 · Tier 0)',
        count: scoped.filter((c) => c.review.score < 15).length,
        tone: 'low',
      },
      {
        tier: 1,
        label: 'Canary (15–34 · Tier 1)',
        count: scoped.filter((c) => c.review.score >= 15 && c.review.score < 35).length,
        tone: 'info',
      },
      {
        tier: 2,
        label: 'Elevated (35–64 · Tier 2)',
        count: scoped.filter((c) => c.review.score >= 35 && c.review.score < 65).length,
        tone: 'medium',
      },
      {
        tier: 3,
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
      avgMin,
      avgMinLabel,
      estHoursSaved,
      tiers,
      dataMode:
        hasLive && hasDemo
          ? 'Seeded + Live Sync'
          : hasLive
            ? 'Live GitHub Sync'
            : 'Demo / Seeded Dataset',
    }
  }, [scoped])

  const filteredDecisions = useMemo(() => {
    const list = scoped.filter((c) => {
      if (statusBucket === 'holds') {
        if (c.status !== 'checks-pending' && c.status !== 'reverify') return false
      } else if (statusBucket !== 'all' && c.status !== statusBucket) {
        return false
      }
      if (tierBucket !== 'all' && c.review.auditTier !== tierBucket) return false
      return true
    })

    if (tableSort === 'risk-desc') {
      return [...list].sort((a, b) => b.review.score - a.review.score)
    }
    if (tableSort === 'risk-asc') {
      return [...list].sort((a, b) => a.review.score - b.review.score)
    }
    if (tableSort === 'pr-desc') {
      return [...list].sort((a, b) => (b.prDisplayNumber ?? 0) - (a.prDisplayNumber ?? 0))
    }
    return list
  }, [scoped, statusBucket, tierBucket, tableSort])

  function toggleStatusBucket(next: StatusBucket) {
    setStatusBucket((prev) => (prev === next ? 'all' : next))
  }

  function toggleTierBucket(next: AuditTier) {
    setTierBucket((prev) => (prev === next ? 'all' : next))
  }

  return (
    <div className="exec-dashboard" aria-label="Executive Dashboard">
      <div className="exec-banner">
        <div>
          <h2>Executive Dashboard — Value, Autonomy &amp; Safety</h2>
          <p>
            Click any KPI card or risk bucket to filter decisions below. All counts and tiers are
            computed live from the active <strong>{scoped.length}</strong> PR record(s).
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

      <div className="exec-kpi-grid" role="group" aria-label="Interactive KPI filters">
        <button
          type="button"
          className={`exec-kpi-card exec-kpi-interactive ${statusBucket === 'all' && tierBucket === 'all' ? 'is-selected' : ''}`}
          aria-pressed={statusBucket === 'all'}
          onClick={() => {
            setStatusBucket('all')
            setTierBucket('all')
          }}
        >
          <span className="exec-kpi-label">Total PRs (Observed)</span>
          <strong className="exec-kpi-value">{metrics.total}</strong>
          <span className="exec-kpi-sub">Show all decisions</span>
        </button>

        <button
          type="button"
          className={`exec-kpi-card exec-kpi-ok exec-kpi-interactive ${statusBucket === 'auto-merged' ? 'is-selected' : ''}`}
          aria-pressed={statusBucket === 'auto-merged'}
          onClick={() => toggleStatusBucket('auto-merged')}
        >
          <span className="exec-kpi-label">Auto-Merged (Observed)</span>
          <strong className="exec-kpi-value">
            {metrics.autoMerged} <small>({metrics.autoRate}%)</small>
          </strong>
          <span className="exec-kpi-sub">Click to filter table</span>
        </button>

        <button
          type="button"
          className={`exec-kpi-card exec-kpi-warn exec-kpi-interactive ${statusBucket === 'awaiting-human' ? 'is-selected' : ''}`}
          aria-pressed={statusBucket === 'awaiting-human'}
          onClick={() => toggleStatusBucket('awaiting-human')}
        >
          <span className="exec-kpi-label">Human Review (Observed)</span>
          <strong className="exec-kpi-value">
            {metrics.awaitingHuman} <small>({metrics.humanRate}%)</small>
          </strong>
          <span className="exec-kpi-sub">Click to filter table</span>
        </button>

        <button
          type="button"
          className={`exec-kpi-card exec-kpi-danger exec-kpi-interactive ${statusBucket === 'rejected' ? 'is-selected' : ''}`}
          aria-pressed={statusBucket === 'rejected'}
          onClick={() => toggleStatusBucket('rejected')}
        >
          <span className="exec-kpi-label">Blocked (Observed)</span>
          <strong className="exec-kpi-value">
            {metrics.blocked} <small>({metrics.blockedRate}%)</small>
          </strong>
          <span className="exec-kpi-sub">{metrics.hardFloors} PR(s) triggered hard floors</span>
        </button>

        <button
          type="button"
          className={`exec-kpi-card exec-kpi-hold exec-kpi-interactive ${statusBucket === 'holds' ? 'is-selected' : ''}`}
          aria-pressed={statusBucket === 'holds'}
          onClick={() => toggleStatusBucket('holds')}
        >
          <span className="exec-kpi-label">Hold / Re-verify (Observed)</span>
          <strong className="exec-kpi-value">
            {metrics.holds} <small>({metrics.holdRate}%)</small>
          </strong>
          <span className="exec-kpi-sub">Click to filter holds</span>
        </button>
      </div>

      <div className="exec-two-col">
        <section className="exec-panel" aria-label="Risk Distribution">
          <div className="exec-panel-head">
            <h3>Risk Distribution ({metrics.total} PRs)</h3>
            <span className="demo-data-badge">Click tier to filter</span>
          </div>
          <div className="exec-bars">
            {metrics.tiers.map((bucket) => {
              const width = metrics.total > 0 ? Math.round((bucket.count / metrics.total) * 100) : 0
              const isSelected = tierBucket === bucket.tier
              return (
                <button
                  key={bucket.label}
                  type="button"
                  className={`exec-bar-button ${isSelected ? 'is-selected' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => toggleTierBucket(bucket.tier)}
                >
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
                </button>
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
            Adjust rollout target thresholds below to compare against the active dataset. Targets
            are not live production telemetry.
          </p>
          <div className="exec-target-controls">
            <label className="slider-row">
              <span>Auto-merge target</span>
              <input
                type="range"
                min={25}
                max={85}
                value={targetAutoPct}
                onChange={(e) => setTargetAutoPct(Number(e.target.value))}
              />
              <strong>&ge; {targetAutoPct}%</strong>
            </label>
            <label className="slider-row">
              <span>Verdict latency target</span>
              <input
                type="range"
                min={1}
                max={15}
                value={targetVerdictMin}
                onChange={(e) => setTargetVerdictMin(Number(e.target.value))}
              />
              <strong>&lt; {targetVerdictMin} min</strong>
            </label>
          </div>
          <div className="exec-benchmark-list">
            <div className="exec-benchmark-row">
              <span>Routine autonomous merges</span>
              <span>
                Target: <strong>&ge; {targetAutoPct}%</strong> · Dataset:{' '}
                <strong className={metrics.autoRate >= targetAutoPct ? 'text-ok' : 'text-danger'}>
                  {metrics.autoRate}%
                </strong>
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
              <span>Routine verdict latency</span>
              <span>
                Target: <strong>&lt; {targetVerdictMin} min</strong> · Dataset avg:{' '}
                <strong className={metrics.avgMin <= targetVerdictMin ? 'text-ok' : 'text-danger'}>
                  {metrics.avgMinLabel}
                </strong>
              </span>
            </div>
          </div>
        </section>
      </div>

      <section className="exec-panel" aria-label="Recent Decisions">
        <div className="exec-panel-head">
          <div>
            <h3>Recent Decisions ({filteredDecisions.length})</h3>
            <span className="exec-panel-sub">
              {statusBucket !== 'all' || tierBucket !== 'all'
                ? 'Filtered by dashboard selection'
                : 'Click Inspect or resolve held items inline'}
            </span>
          </div>
          <div className="exec-banner-controls">
            <select
              aria-label="Sort decisions table"
              value={tableSort}
              onChange={(e) => setTableSort(e.target.value as TableSort)}
              className="exec-table-select"
            >
              <option value="default">Sort: Default Order</option>
              <option value="risk-desc">Sort: Risk High → Low</option>
              <option value="risk-asc">Sort: Risk Low → High</option>
              <option value="pr-desc">Sort: PR # Desc</option>
            </select>
            {onOpenFilteredQueue && (statusBucket !== 'all' || tierBucket !== 'all') && (
              <button
                type="button"
                className="button button-secondary button-xs"
                onClick={() =>
                  onOpenFilteredQueue({
                    status: statusBucket === 'holds' ? 'reverify' : statusBucket,
                    tier: tierBucket,
                  })
                }
              >
                Open in Review Queue
              </button>
            )}
            {(statusBucket !== 'all' || tierBucket !== 'all') && (
              <button
                type="button"
                className="button button-secondary button-xs"
                onClick={() => {
                  setStatusBucket('all')
                  setTierBucket('all')
                }}
              >
                Clear Filter
              </button>
            )}
          </div>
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
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredDecisions.map((change) => (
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
                    <div className="exec-row-actions">
                      {onReverifyChange && change.status === 'reverify' && (
                        <button
                          type="button"
                          className="button button-primary button-xs"
                          onClick={() => onReverifyChange(change.id)}
                        >
                          Re-verify
                        </button>
                      )}
                      {onCompleteChecks && change.status === 'checks-pending' && (
                        <button
                          type="button"
                          className="button button-primary button-xs"
                          onClick={() => onCompleteChecks(change.id, true)}
                        >
                          Pass Checks
                        </button>
                      )}
                      <button
                        type="button"
                        className="button button-secondary button-xs"
                        onClick={() => onInspectChange(change.id)}
                      >
                        Inspect
                      </button>
                    </div>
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

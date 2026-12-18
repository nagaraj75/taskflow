import { useMemo } from 'react'
import {
  HARD_PATH_FLOORS,
  LOW_RISK_THRESHOLD,
  MEDIUM_RISK_THRESHOLD,
  MODULE_BUDGET_24H_LIMIT,
  POLICY_VERSION,
  TRUST_TIER_CAP,
  type AgentChange,
} from '../lib/agent'

interface GovernancePanelProps {
  changes: AgentChange[]
}

const ROLLOUT_PHASES = [
  {
    phase: '1. Demo / Shadow mode',
    focus: 'Seeded scenarios and historical backtest; no merge writes',
    control: 'Clearly labeled sample data; simulated merge action',
    active: true,
  },
  {
    phase: '2. Live observation',
    focus: 'Real PR intake and agent reports, no autonomous merge',
    control: 'Human remains final decision-maker; measure false positives/negatives',
    active: false,
  },
  {
    phase: '3. Restricted autonomy',
    focus: 'Allowlisted repositories, narrow paths, low-risk policy only',
    control: 'Canary, strict floors, exact SHA, manual kill switch, audit',
    active: false,
  },
  {
    phase: '4. Progressive expansion',
    focus: 'Broaden eligible change types based on evidence',
    control: 'Threshold reviews, incident analysis, policy versioning, rollback tests',
    active: false,
  },
]

export function GovernancePanel({ changes }: GovernancePanelProps) {
  const repoRows = useMemo(() => {
    const grouped = new Map<string, AgentChange[]>()
    for (const c of changes) {
      const list = grouped.get(c.repoLabel) ?? []
      list.push(c)
      grouped.set(c.repoLabel, list)
    }
    return Array.from(grouped.entries()).map(([repo, list]) => {
      const auto = list.filter((c) => c.status === 'auto-merged').length
      const blocked = list.filter((c) => c.status === 'rejected').length
      const avgRisk = Math.round(list.reduce((s, c) => s + c.review.score, 0) / list.length)
      return {
        repo,
        total: list.length,
        autoRate: Math.round((auto / list.length) * 100),
        blocked,
        avgRisk,
        policy: POLICY_VERSION,
        status: 'Active (Allowlisted)',
      }
    })
  }, [changes])

  const moduleBudgets = useMemo(() => {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000
    const totals = new Map<string, { score: number; count: number }>()
    for (const c of changes) {
      if (c.createdAt < cutoff) continue
      const mods = new Set(
        c.files.map((f) => {
          const parts = f.split('/').filter(Boolean)
          return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : (parts[0] ?? 'root')
        }),
      )
      for (const mod of mods) {
        const prev = totals.get(mod) ?? { score: 0, count: 0 }
        totals.set(mod, { score: prev.score + c.review.score, count: prev.count + 1 })
      }
    }
    return Array.from(totals.entries())
      .map(([mod, data]) => ({
        mod,
        score: data.score,
        count: data.count,
        pct: Math.min(100, Math.round((data.score / MODULE_BUDGET_24H_LIMIT) * 100)),
        exceeded: data.score >= MODULE_BUDGET_24H_LIMIT,
      }))
      .sort((a, b) => b.score - a.score)
  }, [changes])

  return (
    <div className="governance-panel" aria-label="Governance and Policy Control">
      <div className="exec-banner">
        <div>
          <h2>Repository &amp; Policy Governance ({POLICY_VERSION})</h2>
          <p>
            Active repository allowlist metrics, deterministic hard-floor policy rules, 24h module
            risk budgets (salami-slicing defense), and rollout safety controls.
          </p>
        </div>
        <span className="demo-data-badge">Policy Engine Source: src/lib/agent.ts</span>
      </div>

      <section className="exec-panel" aria-label="Repository Governance">
        <div className="exec-panel-head">
          <h3>Connected Repositories ({repoRows.length})</h3>
          <span className="exec-panel-sub">Autonomy rates &amp; risk calculated from active queue</span>
        </div>
        <div className="exec-table-wrap">
          <table className="exec-table">
            <thead>
              <tr>
                <th>Repository</th>
                <th>PRs</th>
                <th>Autonomy Rate</th>
                <th>Blocked</th>
                <th>Avg Risk</th>
                <th>Policy</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {repoRows.map((row) => (
                <tr key={row.repo}>
                  <td>
                    <strong>{row.repo}</strong>
                  </td>
                  <td>{row.total}</td>
                  <td>{row.autoRate}%</td>
                  <td>{row.blocked}</td>
                  <td>{row.avgRisk}/100</td>
                  <td>
                    <code>{row.policy}</code>
                  </td>
                  <td>
                    <span className="agent-status agent-status-auto-merged">{row.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="exec-two-col">
        <section className="exec-panel" aria-label="Hard Path Floors and Thresholds">
          <div className="exec-panel-head">
            <h3>Deterministic Policy &amp; Hard Floors</h3>
            <span className="demo-data-badge">Non-overridable</span>
          </div>
          <div className="gov-thresholds">
            <span>
              Tier 0/1 Auto-Merge: <strong>&le; {LOW_RISK_THRESHOLD}</strong>
            </span>
            <span>
              Tier 2 Human Skim: <strong>35–{MEDIUM_RISK_THRESHOLD}</strong>
            </span>
            <span>
              Tier 3 Full Review: <strong>&ge; {MEDIUM_RISK_THRESHOLD + 1}</strong>
            </span>
            <span>
              24h Module Budget: <strong>{MODULE_BUDGET_24H_LIMIT}</strong>
            </span>
          </div>
          <ul className="gov-floor-list">
            {HARD_PATH_FLOORS.map((rule) => (
              <li key={rule.label}>
                <span>
                  <strong>{rule.label}</strong> (<code>{rule.pattern.source}</code>)
                </span>
                <span className="agent-factor-pts">Floor &ge;{rule.floor}</span>
              </li>
            ))}
          </ul>
          <div className="gov-trust-row">
            <strong>Trust Ladder Caps:</strong>
            {Object.entries(TRUST_TIER_CAP).map(([level, cap]) => (
              <span key={level} className="demo-data-badge">
                {level}: {cap < 0 ? 'Shadow (Tier 3)' : `Max Tier ${cap}`}
              </span>
            ))}
          </div>
        </section>

        <section className="exec-panel" aria-label="24h Module Risk Budgets">
          <div className="exec-panel-head">
            <h3>24h Module Risk Budget (Salami-Slicing Defense)</h3>
            <span className="demo-data-badge">Limit: {MODULE_BUDGET_24H_LIMIT} pts / 24h</span>
          </div>
          <div className="exec-bars">
            {moduleBudgets.slice(0, 8).map((item) => (
              <div key={item.mod} className="exec-bar-row">
                <div className="exec-bar-meta">
                  <span>
                    <code>{item.mod}</code> ({item.count} PR{item.count === 1 ? '' : 's'})
                  </span>
                  <strong>
                    {item.score}/{MODULE_BUDGET_24H_LIMIT} {item.exceeded ? '· BUMPED' : ''}
                  </strong>
                </div>
                <div className="exec-bar-track">
                  <div
                    className={`exec-bar-fill ${item.exceeded ? 'exec-bar-high' : 'exec-bar-low'}`}
                    style={{ width: `${item.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="exec-panel" aria-label="Rollout Safety Phases">
        <div className="exec-panel-head">
          <h3>Rollout &amp; Demo Safety Controls</h3>
          <span className="demo-data-badge">Phase 1 Active</span>
        </div>
        <div className="exec-table-wrap">
          <table className="exec-table">
            <thead>
              <tr>
                <th>Phase</th>
                <th>Focus</th>
                <th>Control</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {ROLLOUT_PHASES.map((p) => (
                <tr key={p.phase}>
                  <td>
                    <strong>{p.phase}</strong>
                  </td>
                  <td>{p.focus}</td>
                  <td>{p.control}</td>
                  <td>
                    <span
                      className={`agent-status ${p.active ? 'agent-status-auto-merged' : 'agent-status-checks-pending'}`}
                    >
                      {p.active ? 'Active' : 'Planned'}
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

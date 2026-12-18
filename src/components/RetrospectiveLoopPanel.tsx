import { useState } from 'react'

interface DefectScenario {
  id: string
  prRef: string
  title: string
  trigger: string
  causeChain: {
    immediate: string
    proximate: string
    root: string
    contributing: string
  }
  minimalFix: string
  regressionTest: string
  siblingMatches: Array<{ repo: string; file: string; status: string }>
  clusterOwner: string
  prospectiveRule: string
}

const DEFECT_SCENARIOS: DefectScenario[] = [
  {
    id: 'retro-1',
    prRef: 'taskflow#479 (Canary Auto-Revert)',
    title: 'Null user crash in profile helper',
    trigger: 'Tier 1 canary caught TypeError spike within 4 minutes of merge',
    causeChain: {
      immediate: 'Uncaught TypeError reading user.name on guest session',
      proximate: 'Helper assumed authenticated user object was always hydrated',
      root: 'Missing null-guard contract and missing guest-session fixture in test suite',
      contributing: 'Walkthrough claimed unit tests covered helper without negative-path case',
    },
    minimalFix: 'Guard `user?.name ?? "Guest"` in user-service.ts; zero unrelated files touched.',
    regressionTest: 'it("returns Guest when user is null") — deterministic, isolated from fixer reasoning',
    siblingMatches: [
      { repo: 'taskflow', file: 'src/lib/user-service.ts', status: 'Fixed & verified' },
      { repo: 'ui-portal', file: 'src/components/UserBadge.tsx', status: 'Sibling proposal opened' },
      { repo: 'api-platform', file: 'src/lib/session-user.ts', status: 'Clean (guarded)' },
    ],
    clusterOwner: 'Core Platform · Cluster #14 (Null-Session Guards)',
    prospectiveRule: 'Block auto-merge if auth/user helper diffs omit a null/guest assertion.',
  },
  {
    id: 'retro-2',
    prRef: 'api-platform#455 (Post-Incident Replay)',
    title: 'Authorization fallback allowed stale role cache',
    trigger: 'Nightly drift replay detected permission check bypass after cache TTL edit',
    causeChain: {
      immediate: 'Revoked admin token accepted for 90s window',
      proximate: 'Cache key omitted role-version epoch',
      root: 'Cache invalidation rule lived in runbook comments instead of an automated invariant test',
      contributing: 'Diff modified cache TTL without touching authz boundary tests',
    },
    minimalFix: 'Include `roleEpoch` in session cache key and enforce fail-closed on missing epoch.',
    regressionTest: 'it("rejects cached token immediately after role downgrade")',
    siblingMatches: [
      { repo: 'api-platform', file: 'api/authz.ts', status: 'Blocked by hard floor 70' },
      { repo: 'taskflow', file: 'api/session.ts', status: 'Sibling sweep passed' },
      { repo: 'ui-portal', file: 'src/lib/permissions.ts', status: 'Sibling proposal opened' },
    ],
    clusterOwner: 'Security · Cluster #03 (Authz Cache Epoch)',
    prospectiveRule: 'Require explicit role-revocation test whenever `auth` or `cache` paths change.',
  },
]

export function RetrospectiveLoopPanel() {
  const [selectedId, setSelectedId] = useState<string>(DEFECT_SCENARIOS[0].id)
  const [verifiedRuns, setVerifiedRuns] = useState<boolean>(false)
  const [fleetTab, setFleetTab] = useState<'sibling' | 'cluster' | 'prospective' | 'drift'>('sibling')

  const scenario = DEFECT_SCENARIOS.find((s) => s.id === selectedId) ?? DEFECT_SCENARIOS[0]

  return (
    <section className="demo-sandbox" aria-labelledby="retrospective-title">
      <div className="demo-section-head">
        <h3 id="retrospective-title">Post-Defect Retrospective &amp; Fleet Learning</h3>
        <span className="demo-data-badge">Illustrative closed-loop workflow</span>
        <p>
          When a Tier 1 canary auto-reverts or a replay catches a regression, agents diagnose the
          first wrong decision, prove a minimal fix on 5 repeat runs, and sweep sibling repos.
        </p>
      </div>

      <div className="demo-preset-tabs" role="group" aria-label="Select defect retrospective">
        {DEFECT_SCENARIOS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`demo-tab ${scenario.id === item.id ? 'is-active' : ''}`}
            onClick={() => {
              setSelectedId(item.id)
              setVerifiedRuns(false)
            }}
          >
            {item.prRef}: {item.title}
          </button>
        ))}
      </div>

      <div className="retro-two-col">
        <div className="retro-card">
          <h4>1. Cause Chain Diagnosis</h4>
          <p className="retro-trigger">{scenario.trigger}</p>
          <ol className="retro-cause-list">
            <li>
              <strong>Immediate cause:</strong> {scenario.causeChain.immediate}
            </li>
            <li>
              <strong>Proximate cause:</strong> {scenario.causeChain.proximate}
            </li>
            <li>
              <strong>Root cause:</strong> {scenario.causeChain.root}
            </li>
            <li>
              <strong>Contributing factor:</strong> {scenario.causeChain.contributing}
            </li>
          </ol>
        </div>

        <div className="retro-card">
          <div className="policy-eval-head">
            <h4>2. Independent Fix &amp; 5x Repeat Verification</h4>
            <button
              type="button"
              className="button button-primary button-xs"
              onClick={() => setVerifiedRuns((prev) => !prev)}
            >
              {verifiedRuns ? 'Reset Verification' : 'Run 5x Repeat Proof'}
            </button>
          </div>
          <p className="retro-fix-line">
            <strong>Minimal fix:</strong> {scenario.minimalFix}
          </p>
          <p className="retro-fix-line">
            <strong>Held-out regression test:</strong> <code>{scenario.regressionTest}</code>
          </p>
          <div className="retro-proof-boxes">
            <div className="retro-proof-box is-before">
              <span>Before Fix (Old Process)</span>
              <strong>FAILS — Reproduces defect deterministically</strong>
            </div>
            <div className={`retro-proof-box ${verifiedRuns ? 'is-after-pass' : 'is-after-wait'}`}>
              <span>After Fix (5 Repeat Runs)</span>
              <strong>
                {verifiedRuns
                  ? 'PASSED 5/5 RUNS — Ready for Tiered Gate'
                  : 'Pending — Click "Run 5x Repeat Proof"'}
              </strong>
            </div>
          </div>
        </div>
      </div>

      <div className="retro-card">
        <div className="policy-eval-head">
          <h4>3. Learn Across the Fleet</h4>
          <div className="detail-focus-tabs" role="group" aria-label="Fleet learning capabilities">
            {(
              [
                ['sibling', 'Sibling Sweep'],
                ['cluster', 'Failure Clustering'],
                ['prospective', 'Prospective Review'],
                ['drift', 'Drift Monitor'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`demo-tab ${fleetTab === key ? 'is-active' : ''}`}
                aria-pressed={fleetTab === key}
                onClick={() => setFleetTab(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {fleetTab === 'sibling' && (
          <div className="exec-table-wrap">
            <table className="exec-table">
              <thead>
                <tr>
                  <th>Repository</th>
                  <th>File Checked</th>
                  <th>Sweep Outcome</th>
                </tr>
              </thead>
              <tbody>
                {scenario.siblingMatches.map((m) => (
                  <tr key={`${m.repo}-${m.file}`}>
                    <td>
                      <strong>{m.repo}</strong>
                    </td>
                    <td>
                      <code>{m.file}</code>
                    </td>
                    <td>{m.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {fleetTab === 'cluster' && (
          <p className="retro-fleet-note">
            <strong>Assigned Failure Cluster:</strong> {scenario.clusterOwner} — tracks repeat
            incidents and promotes recurring patterns into deterministic Code Review rules.
          </p>
        )}

        {fleetTab === 'prospective' && (
          <p className="retro-fleet-note">
            <strong>Prospective Pre-Merge Rule:</strong> {scenario.prospectiveRule}
          </p>
        )}

        {fleetTab === 'drift' && (
          <p className="retro-fleet-note">
            <strong>Scheduled Drift Replay:</strong> Replays held-out regression cases nightly and
            after provider model/prompt updates; drops below 98% recall trip the advisory-only kill
            switch.
          </p>
        )}
      </div>
    </section>
  )
}

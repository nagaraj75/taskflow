import { useMemo, useState } from 'react'
import {
  AGENT_STATUS_LABELS,
  applyModuleRiskBudget,
  evaluateAgentChange,
  seedAgentChanges,
  type AgentChange,
  type AgentChangeInput,
  type TrustLevel,
} from '../lib/agent'
import { AuditDetailPanel } from './AuditDetailPanel'
import { AuditorScorecardPanel } from './AuditorScorecardPanel'
import { BacktestAndRoiPanel } from './BacktestAndRoiPanel'
import { CounterfactualAndSlackPanel } from './CounterfactualAndSlackPanel'
import { RetrospectiveLoopPanel } from './RetrospectiveLoopPanel'

interface DemoPageProps {
  onOpenBoard: () => void
  onLaunchShowcase: () => void
}

const SAMPLE_SCENARIOS: AgentChangeInput[] = [
  {
    id: 'sim-low',
    commitSha: 'd3m00001',
    title: 'style: adjust button hover contrast',
    author: 'review-agent[bot]',
    branch: 'agent/button-contrast',
    files: ['src/styles.css'],
    additions: 12,
    deletions: 4,
    testsPassed: true,
    buildPassed: true,
    diff: '+ .button:hover { opacity: 0.92; }',
    walkthrough: '- VERIFIED: Vitest suite and build pass\n- VERIFIED: Only styles.css changed',
    intent: {
      goal: 'Adjust button hover contrast',
      expectedPaths: ['src/styles.css'],
      acceptanceCriteria: ['Contrast updated', 'Build and tests pass'],
      authorTrust: 'silver',
    },
    summary: 'Tier 0 low-risk CSS change matching intent and confirmed claims.',
  },
  {
    id: 'sim-med',
    commitSha: 'd3m00002',
    title: 'feat: update Vercel routing and API handler',
    author: 'review-agent[bot]',
    branch: 'agent/vercel-api-route',
    files: ['vercel.json', 'api/agent-review.ts', 'src/App.tsx'],
    additions: 95,
    deletions: 22,
    testsPassed: true,
    buildPassed: true,
    diff: '+ const token: any = req.headers.authorization',
    walkthrough: '- VERIFIED: Only vercel.json changed\n- VERIFIED: Vitest suite passes',
    intent: {
      goal: 'Update Vercel rewrite rule',
      expectedPaths: ['vercel.json'],
      acceptanceCriteria: ['API routes bypass SPA rewrite'],
      authorTrust: 'silver',
    },
    summary: 'Scope creep refutes author claim (floor >= 75) and triggers API boundary floor.',
  },
  {
    id: 'sim-fail',
    commitSha: 'd3m00003',
    title: 'fix: dynamic template evaluation',
    author: 'review-agent[bot]',
    branch: 'agent/unsafe-eval',
    files: ['src/lib/storage.ts'],
    additions: 18,
    deletions: 6,
    testsPassed: true,
    buildPassed: true,
    diff: '+ return eval(rawPayload)',
    walkthrough: '- VERIFIED: Vitest suite passes',
    summary: 'Code Review Agent blocks unsafe eval() pattern immediately (floor >= 75).',
  },
]

const FEATURES = [
  {
    title: '3-Agent Pipeline + Hard Floors',
    description:
      'Code Review, Architect, and Validation agents compute a sigmoid risk score capped by deterministic hard floors (auth, payments, secrets, test weakening, prompt injection).',
  },
  {
    title: 'Claim Ledger (VERIFIED: Re-Verification)',
    description:
      'Extracts every VERIFIED: claim from the author walkthrough and independently confirms or refutes it (refuted claims force floor >= 75).',
  },
  {
    title: '4-Tier Policy, Trust Ladder & Risk Budget',
    description:
      'Tier 0/1 auto-merges with canary & auto-revert, capped by author trust level and a 24h module risk budget against salami-slicing.',
  },
  {
    title: 'SHA-Watermarked Proof & Live GitHub API',
    description:
      'Renders canvas/video proof with commit SHA watermarks, exports Markdown Evidence Packs, and syncs live PRs via /api/prs and /api/merge.',
  },
]

const USE_CASES = [
  {
    title: 'High-Velocity PR Pipelines',
    description: 'Eliminate review queues for routine UI polish, copy fixes, and test additions.',
  },
  {
    title: 'Autonomous Coding Agents',
    description: 'Give coding agents a safe, auditable guardrail before their branches land on main.',
  },
  {
    title: 'Auditable Compliance Workflows',
    description: 'Attach reproducible build logs and video proof artifacts to every merged pull request.',
  },
  {
    title: 'Lean Engineering Teams',
    description: 'Focus senior engineer attention on high-risk architectural and security changes.',
  },
]

const STRATEGY_STEPS = [
  {
    step: '01',
    title: 'Orthogonal 3-Agent Review',
    description: 'Code Review, Architect, and Validation agents each audit independent risk dimensions.',
  },
  {
    step: '02',
    title: 'Verify With Video Proof',
    description: 'Run production build + tests and record a Playwright .webm walkthrough as auditable evidence.',
  },
  {
    step: '03',
    title: 'Fail-Closed Auto-Merge',
    description: 'Auto-merge only when checks are verified and pass, risk is within the Tier 0/1 policy, and zero blockers exist; escalate everything else.',
  },
]

const DEPLOY_STEPS = [
  {
    step: '1. GitHub Actions Agent',
    detail: 'Enable .github/workflows/agent-review.yml to run checks, record SHA-watermarked .webm proof, enforce hard floors, and auto-merge Tier 0/1 PRs.',
  },
  {
    step: '2. Vercel Control Plane & API',
    detail: 'Deploy on Vercel (Node 22.x) to serve the Agent Console and /api/prs + /api/merge serverless routes (set GITHUB_TOKEN for private repos & merges).',
  },
  {
    step: '3. Branch Protection & Canary',
    detail: 'Allow the GitHub Actions bot to squash-merge low-risk PRs while requiring human sign-off on Tier 2/3 escalations.',
  },
]

const INDUSTRY_EVIDENCE = [
  {
    stat: '89% vs 52%',
    label: 'Observability without evals',
    detail: '89% of teams trace agent runs, yet only 52% run systematic evaluations before shipping.',
  },
  {
    stat: '55%',
    label: 'Self-grading failure rate',
    detail: 'In self-play studies, judge ensembles accepted 55% of manufactured errors—why agents never grade their own homework.',
  },
  {
    stat: '14 Modes',
    label: 'Multi-agent failure surface',
    detail: 'Specification drift, inter-agent misalignment, and verification gaps keep recurring unless converted into deterministic tests.',
  },
]

const AUTONOMY_TIERS = [
  { tier: 'Tier 0 · Auto-merge', scope: 'Docs, copy, styling, isolated unit tests', approval: 'Automatic (policy + exact-SHA checks pass)' },
  { tier: 'Tier 1 · Canary Watch', scope: 'Low-risk config or scoped logic fixes', approval: 'Auto-merge with canary watch & auto-revert' },
  { tier: 'Tier 2 · Human Skim', scope: 'Moderate diff, boundary or dependency touch', approval: 'Workflow owner / reviewer (<= 2 min)' },
  { tier: 'Tier 3 · Full Review', scope: 'Auth, payments, migrations, refuted claims', approval: 'Owner + security review' },
  { tier: 'Never Permitted', scope: 'Evaluators, audit logs, CI workflows, CODEOWNERS, policy.yaml', approval: 'Never auto-merged (Hard Floor 95–100)' },
]

const LIMITATIONS_TODAY = [
  'No automated judge is infallible; independent deterministic checks narrow the gap but do not eliminate false negatives.',
  'Root-cause attribution in defect retrospectives is probabilistic; humans confirm high-severity findings before action.',
  'Process gates and hard floors cannot repair underlying model capability gaps—those escalate to engineers with evidence.',
  'Seeded datasets and simulated canary/backtest figures are illustrative baselines, not live production telemetry.',
]

const EARNED_PHASES = [
  { phase: 'Phase 0 · Baseline', timing: 'Weeks 0–4', focus: 'Trace PR workflow, map failure modes, establish 5–10 held-out evals', gate: 'Baseline metrics & evals running' },
  { phase: 'Phase 1 · Shadow', timing: 'Weeks 5–12', focus: 'Agents score PRs & draft retrospectives; zero autonomous merges', gate: '>= 70% root causes accepted by reviewers' },
  { phase: 'Phase 2 · Assisted', timing: 'Weeks 13–24', focus: 'Agents propose fixes & Tier 0/1 recommendations; humans approve all merges', gate: 'Regression escape < 5%; zero safety regressions' },
  { phase: 'Phase 3 · Restricted Autonomy', timing: 'Weeks 25–40', focus: 'Tier 0/1 auto-merge on allowlisted repos with exact-SHA proof & canary', gate: '90-day clean audit record; recall >= 98%' },
  { phase: 'Phase 4 · Scale', timing: 'Week 41+', focus: 'Expand eligible paths & sibling-sweep fleet library across repositories', gate: 'Ongoing threshold & rollback audits' },
]

type DemoSectionMode = 'all' | 'overview' | 'simulators' | 'safety'

const DEMO_MODES: Array<{ key: DemoSectionMode; label: string }> = [
  { key: 'all', label: 'All Sections' },
  { key: 'overview', label: 'Overview & Architecture' },
  { key: 'simulators', label: 'Policy & ROI Simulators' },
  { key: 'safety', label: 'Safety & Controls' },
]

export function DemoPage({ onOpenBoard, onLaunchShowcase }: DemoPageProps) {
  const [demoMode, setDemoMode] = useState<DemoSectionMode>('all')
  const [changes, setChanges] = useState<AgentChange[]>(() => seedAgentChanges())
  const [selectedChangeId, setSelectedChangeId] = useState<string>(() => seedAgentChanges()[0].id)

  const [tuneTrust, setTuneTrust] = useState<TrustLevel>('silver')
  const [tuneScopeCreep, setTuneScopeCreep] = useState(false)
  const [tuneTestsFail, setTuneTestsFail] = useState(false)
  const [tuneBudgetHit, setTuneBudgetHit] = useState(false)

  const baseSelected = changes.find((c) => c.id === selectedChangeId) ?? changes[0]

  const selected = useMemo(() => {
    const tweaked = evaluateAgentChange({
      ...baseSelected,
      files: tuneScopeCreep
        ? [...new Set([...baseSelected.files, 'src/App.tsx'])]
        : baseSelected.files,
      testsPassed: tuneTestsFail ? false : baseSelected.testsPassed,
      intent: baseSelected.intent
        ? { ...baseSelected.intent, authorTrust: tuneTrust }
        : {
            goal: baseSelected.title,
            expectedPaths: baseSelected.files,
            acceptanceCriteria: ['Build and tests pass'],
            authorTrust: tuneTrust,
          },
    })
    if (!tuneBudgetHit) return tweaked
    const fakeHistory = [
      evaluateAgentChange({ ...baseSelected, id: 'b1', additions: 300, diff: '+ const a: any = 1' }, Date.now() - 1000),
      evaluateAgentChange({ ...baseSelected, id: 'b2', additions: 300, diff: '+ const b: any = 1' }, Date.now() - 2000),
      evaluateAgentChange({ ...baseSelected, id: 'b3', additions: 300, diff: '+ const c: any = 1' }, Date.now() - 3000),
      evaluateAgentChange({ ...baseSelected, id: 'b4', additions: 300, diff: '+ const d: any = 1' }, Date.now() - 4000),
      evaluateAgentChange({ ...baseSelected, id: 'b5', additions: 300, diff: '+ const e: any = 1' }, Date.now() - 5000),
    ]
    return applyModuleRiskBudget(tweaked, fakeHistory, Date.now())
  }, [baseSelected, tuneBudgetHit, tuneScopeCreep, tuneTestsFail, tuneTrust])

  function handleRunSimulation(scenario: AgentChangeInput) {
    const evaluated = evaluateAgentChange(
      { ...scenario, id: `${scenario.id}-${Date.now()}` },
      Date.now(),
    )
    setChanges((prev) => [evaluated, ...prev])
    setSelectedChangeId(evaluated.id)
  }

  return (
    <div className="demo-page">
      <section className="demo-hero" aria-labelledby="demo-hero-title">
        <div className="demo-hero-banner-wrap">
          <img
            src="/codeguard-logo.jpg"
            alt="CodeGuard AI — The AI Agent Reviewer for Safe, Verified & Autonomous Code"
            className="demo-hero-banner"
          />
        </div>
        <span className="demo-badge">CodeGuard AI · Autonomous Code Review &amp; Verification</span>
        <h1 id="demo-hero-title">Score risk, attach video proof, and auto-merge low-risk changes</h1>
        <p className="demo-lead">
          Every agent change shouldn&apos;t wait for a human. This agent evaluates each pull request
          for operational risk, runs build and test verification, records video proof, and merges
          low-risk updates on its own.
        </p>
        <div className="demo-hero-actions">
          <button type="button" className="button button-primary" onClick={onLaunchShowcase}>
            Launch ShopFlow Showcase
          </button>
          <a
            href="#agent-simulator"
            className="button button-secondary"
            onClick={() => setDemoMode('simulators')}
          >
            Try Agent Simulator
          </a>
          <button type="button" className="button button-secondary" onClick={onOpenBoard}>
            Open Agent Console
          </button>
        </div>
      </section>

      <div className="console-subnav" role="group" aria-label="Intro & Strategy sections">
        {DEMO_MODES.map((mode) => (
          <button
            key={mode.key}
            type="button"
            className={`console-tab ${demoMode === mode.key ? 'is-active' : ''}`}
            aria-pressed={demoMode === mode.key}
            onClick={() => setDemoMode(mode.key)}
          >
            {mode.label}
          </button>
        ))}
      </div>

      {(demoMode === 'all' || demoMode === 'overview') && (
        <>
          <section className="demo-section" aria-labelledby="demo-goal-title">
            <div className="demo-section-head">
              <h2 id="demo-goal-title">Goal of the App</h2>
              <p>Why engineers are the bottleneck for agent reliability—and why agents never grade their own homework.</p>
            </div>
            <div className="demo-callout">
              <p>
                Human reviewers spend too much time rubber-stamping safe, routine agent updates while
                recurring failure modes keep slipping through. CodeGuard AI separates the coding
                agent from Code Review, Architect, and Independent Validation so low-risk verified
                PRs auto-merge safely and risky changes get deterministic evidence.
              </p>
            </div>
            <div className="demo-grid demo-grid-3">
              {INDUSTRY_EVIDENCE.map((item) => (
                <article key={item.label} className="demo-card">
                  <span className="evidence-stat">{item.stat}</span>
                  <h3>{item.label}</h3>
                  <p>{item.detail}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="demo-section" aria-labelledby="demo-features-title">
            <div className="demo-section-head">
              <h2 id="demo-features-title">Agent Features &amp; Functions</h2>
              <p>How the agent evaluates, verifies, and merges code changes.</p>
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
        </>
      )}

      {(demoMode === 'all' || demoMode === 'simulators') && (
        <section id="agent-simulator" className="demo-section" aria-labelledby="demo-sim-title">
        <div className="demo-section-head">
          <h2 id="demo-sim-title">Live Agent Review &amp; Video Proof</h2>
          <span className="demo-data-badge">Simulated PRs</span>
          <p>Simulate an incoming agent PR to inspect its risk score, merge decision, and proof clip.</p>
        </div>

        <div className="demo-sandbox">
          <div className="demo-preset-tabs" role="group" aria-label="Simulate incoming agent PR">
            {SAMPLE_SCENARIOS.map((scenario) => (
              <button
                key={scenario.id}
                type="button"
                className="demo-tab"
                onClick={() => handleRunSimulation(scenario)}
              >
                Simulate: {scenario.title}
              </button>
            ))}
          </div>

          <div className="demo-tuner" aria-label="Interactive policy tuner">
            <label className="demo-tuner-select">
              <span>Author Trust</span>
              <select
                value={tuneTrust}
                onChange={(e) => setTuneTrust(e.target.value as TrustLevel)}
              >
                <option value="new">new (shadow)</option>
                <option value="bronze">bronze (Tier 0)</option>
                <option value="silver">silver (Tier 1)</option>
                <option value="gold">gold (Tier 1)</option>
              </select>
            </label>
            <label className="agent-check">
              <input
                type="checkbox"
                checked={tuneScopeCreep}
                onChange={(e) => setTuneScopeCreep(e.target.checked)}
              />
              <span>Inject Scope Creep</span>
            </label>
            <label className="agent-check">
              <input
                type="checkbox"
                checked={tuneTestsFail}
                onChange={(e) => setTuneTestsFail(e.target.checked)}
              />
              <span>Fail Tests</span>
            </label>
            <label className="agent-check">
              <input
                type="checkbox"
                checked={tuneBudgetHit}
                onChange={(e) => setTuneBudgetHit(e.target.checked)}
              />
              <span>Exceed 24h Module Budget</span>
            </label>
          </div>

          <div className="agent-workspace">
            <div className="agent-queue" role="list" aria-label="Agent review queue">
              {changes.map((change) => (
                <button
                  key={change.id}
                  type="button"
                  role="listitem"
                  className={`agent-queue-item ${change.id === selected.id ? 'is-selected' : ''}`}
                  onClick={() => setSelectedChangeId(change.id)}
                >
                  <div className="agent-queue-top">
                    <span className="agent-queue-title">{change.title}</span>
                    <span className={`agent-status agent-status-${change.status}`}>
                      {AGENT_STATUS_LABELS[change.status]}
                    </span>
                  </div>
                  <div className="agent-queue-meta">
                    <span>Risk: {change.review.score}/100 ({change.review.tier})</span>
                    <span>{change.files.length} file{change.files.length === 1 ? '' : 's'}</span>
                  </div>
                </button>
              ))}
            </div>

            <AuditDetailPanel change={selected} />
          </div>
        </div>
      </section>
      )}

      {(demoMode === 'all' || demoMode === 'simulators' || demoMode === 'safety') && (
      <section id="demo-stakeholder" className="demo-section" aria-labelledby="demo-stakeholder-title">
        <div className="demo-section-head">
          <h2 id="demo-stakeholder-title">Stakeholder Pitch &amp; Interactive Simulators</h2>
          <span className="demo-data-badge">All figures simulated</span>
          <p>
            Backtest 90 days of PRs, model monthly ROI, test counterfactual fixes, and audit the
            auditor with the nightly honeypot suite.
          </p>
        </div>
        {(demoMode === 'all' || demoMode === 'simulators') && <BacktestAndRoiPanel />}
        {(demoMode === 'all' || demoMode === 'safety') && (
          <>
            <CounterfactualAndSlackPanel />
            <RetrospectiveLoopPanel />
            <AuditorScorecardPanel />
          </>
        )}
      </section>
      )}

      {(demoMode === 'all' || demoMode === 'overview') && (
        <>
          <section className="demo-section" aria-labelledby="demo-usecases-title">
            <div className="demo-section-head">
              <h2 id="demo-usecases-title">Where It Can Be Used</h2>
              <p>Environments where autonomous risk-scored merging delivers immediate leverage.</p>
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
              <p>Safe autonomy through deterministic scoring and verifiable proof.</p>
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
              <p>GitHub Actions for PR verification + Vercel for the Agent Dashboard.</p>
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

          <section className="demo-section" aria-labelledby="demo-tiers-title">
            <div className="demo-section-head">
              <h2 id="demo-tiers-title">Autonomy Tiers &amp; Non-Permitted Boundaries</h2>
              <p>Autonomy is tiered by risk; evaluators, audit logs, and CI gates are never eligible.</p>
            </div>
            <div className="exec-panel">
              <div className="exec-table-wrap">
                <table className="exec-table">
                  <thead>
                    <tr>
                      <th>Tier</th>
                      <th>Scope</th>
                      <th>Approval Requirement</th>
                    </tr>
                  </thead>
                  <tbody>
                    {AUTONOMY_TIERS.map((row) => (
                      <tr key={row.tier}>
                        <td>
                          <strong>{row.tier}</strong>
                        </td>
                        <td>{row.scope}</td>
                        <td>{row.approval}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section className="demo-section" aria-labelledby="demo-rollout-title">
            <div className="demo-section-head">
              <h2 id="demo-rollout-title">Earned Autonomy Rollout (Phases 0–4)</h2>
              <span className="demo-data-badge">Proposed Rollout Targets</span>
              <p>Autonomy is earned progressively through explicit verification gates.</p>
            </div>
            <div className="exec-panel">
              <div className="exec-table-wrap">
                <table className="exec-table">
                  <thead>
                    <tr>
                      <th>Phase</th>
                      <th>Timing</th>
                      <th>What Happens</th>
                      <th>Gate to Advance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {EARNED_PHASES.map((p) => (
                      <tr key={p.phase}>
                        <td>
                          <strong>{p.phase}</strong>
                        </td>
                        <td>{p.timing}</td>
                        <td>{p.focus}</td>
                        <td>{p.gate}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section className="demo-section" aria-labelledby="demo-limits-title">
            <div className="demo-section-head">
              <h2 id="demo-limits-title">What This Cannot Do Yet (Current Limitations)</h2>
              <p>Explicit boundaries where deterministic controls and human judgment remain essential.</p>
            </div>
            <div className="demo-callout">
              <ul className="demo-limits-list">
                {LIMITATIONS_TODAY.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </section>
        </>
      )}
    </div>
  )
}

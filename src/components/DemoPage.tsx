import { useState } from 'react'
import {
  evaluateAgentChange,
  seedAgentChanges,
  type AgentChange,
  type AgentChangeInput,
} from '../lib/agent'

interface DemoPageProps {
  onOpenBoard: () => void
}

const SAMPLE_SCENARIOS: AgentChangeInput[] = [
  {
    id: 'sim-low',
    title: 'style: adjust button hover contrast',
    author: 'review-agent[bot]',
    branch: 'agent/button-contrast',
    files: ['src/styles.css'],
    additions: 12,
    deletions: 4,
    testsPassed: true,
    buildPassed: true,
    summary: 'Small CSS-only change with passing build and tests.',
  },
  {
    id: 'sim-med',
    title: 'feat: update Vercel routing and API handler',
    author: 'review-agent[bot]',
    branch: 'agent/vercel-api-route',
    files: ['vercel.json', 'api/agent-review.ts', 'src/App.tsx'],
    additions: 95,
    deletions: 22,
    testsPassed: true,
    buildPassed: true,
    summary: 'Touches deployment configuration and API routes.',
  },
  {
    id: 'sim-fail',
    title: 'fix: refactor storage serializer',
    author: 'review-agent[bot]',
    branch: 'agent/storage-refactor',
    files: ['src/lib/storage.ts', 'src/lib/storage.test.ts'],
    additions: 48,
    deletions: 30,
    testsPassed: false,
    buildPassed: true,
    summary: 'Unit test suite reported a regression in storage migration.',
  },
]

const FEATURES = [
  {
    title: 'Deterministic Risk Scoring',
    description:
      'Scores every agent change (0–100) using diff size, file blast radius, sensitive paths, and CI check outcomes.',
  },
  {
    title: 'Autonomous Low-Risk Merging',
    description:
      'Changes scoring <= 25 with passing build and tests are merged automatically without blocking a human.',
  },
  {
    title: 'Video Proof Attachment',
    description:
      'Every verified change records a browser walkthrough clip and verification timeline attached to the PR.',
  },
  {
    title: 'Fail-Closed Human Escalation',
    description:
      'Any failing check or sensitive path (auth, config, workflows) blocks auto-merge and flags a human reviewer.',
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
    title: 'Score Every Change',
    description: 'Compute transparent risk factors before any merge decision is made.',
  },
  {
    step: '02',
    title: 'Verify With Video Proof',
    description: 'Run production build + tests and capture a Playwright verification recording as evidence.',
  },
  {
    step: '03',
    title: 'Auto-Merge Low Risk Only',
    description: 'Merge low-risk passing updates autonomously; escalate medium/high risk or failures to humans.',
  },
]

const DEPLOY_STEPS = [
  {
    step: '1. GitHub Actions Agent',
    detail: 'Enable .github/workflows/agent-review.yml to run checks, record proof, score PRs, and auto-merge low-risk updates.',
  },
  {
    step: '2. Vercel Dashboard UI',
    detail: 'Deploy this Vite + React app on Vercel (Node 22.x) to inspect agent decisions, risk factors, and video proof.',
  },
  {
    step: '3. Branch Protection',
    detail: 'Allow the GitHub Actions bot to squash-merge low-risk PRs while requiring human approval for high-risk paths.',
  },
]

export function DemoPage({ onOpenBoard }: DemoPageProps) {
  const [changes, setChanges] = useState<AgentChange[]>(() => seedAgentChanges())
  const [selectedChangeId, setSelectedChangeId] = useState<string>(() => seedAgentChanges()[0].id)
  const [playingProof, setPlayingProof] = useState(false)

  const selected = changes.find((c) => c.id === selectedChangeId) ?? changes[0]

  function handleRunSimulation(scenario: AgentChangeInput) {
    const evaluated = evaluateAgentChange(
      { ...scenario, id: `${scenario.id}-${Date.now()}` },
      Date.now(),
    )
    setChanges((prev) => [evaluated, ...prev])
    setSelectedChangeId(evaluated.id)
    setPlayingProof(true)
  }

  return (
    <div className="demo-page">
      <section className="demo-hero" aria-labelledby="demo-hero-title">
        <span className="demo-badge">Autonomous Code Review &amp; Verification Agent</span>
        <h1 id="demo-hero-title">Score risk, attach video proof, and auto-merge low-risk changes</h1>
        <p className="demo-lead">
          Every agent change shouldn&apos;t wait for a human. This agent evaluates each pull request
          for operational risk, runs build and test verification, records video proof, and merges
          low-risk updates on its own.
        </p>
        <div className="demo-hero-actions">
          <a href="#agent-simulator" className="button button-primary">
            Try Agent Simulator
          </a>
          <button type="button" className="button button-secondary" onClick={onOpenBoard}>
            Open Task Board
          </button>
        </div>
      </section>

      <section className="demo-section" aria-labelledby="demo-goal-title">
        <div className="demo-section-head">
          <h2 id="demo-goal-title">Goal of the App</h2>
          <p>Why this agent exists and what bottleneck it removes.</p>
        </div>
        <div className="demo-callout">
          <p>
            Human reviewers spend too much time rubber-stamping safe, routine agent updates. The goal
            of this app is to automate trust: score every change for risk, merge low-risk passing
            updates autonomously, and attach video proof so reviewers only step in when risk is real.
          </p>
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

      <section id="agent-simulator" className="demo-section" aria-labelledby="demo-sim-title">
        <div className="demo-section-head">
          <h2 id="demo-sim-title">Live Agent Review &amp; Video Proof</h2>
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

          <div className="agent-workspace">
            <div className="agent-queue" role="list" aria-label="Agent review queue">
              {changes.map((change) => (
                <button
                  key={change.id}
                  type="button"
                  role="listitem"
                  className={`agent-queue-item ${change.id === selected.id ? 'is-selected' : ''}`}
                  onClick={() => {
                    setSelectedChangeId(change.id)
                    setPlayingProof(false)
                  }}
                >
                  <div className="agent-queue-top">
                    <span className="agent-queue-title">{change.title}</span>
                    <span className={`agent-status agent-status-${change.status}`}>
                      {change.status === 'auto-merged'
                        ? 'Auto-merged'
                        : change.status === 'awaiting-human'
                          ? 'Needs human'
                          : 'Blocked'}
                    </span>
                  </div>
                  <div className="agent-queue-meta">
                    <span>Risk: {change.review.score}/100 ({change.review.tier})</span>
                    <span>{change.files.length} file{change.files.length === 1 ? '' : 's'}</span>
                  </div>
                </button>
              ))}
            </div>

            <div className="agent-detail">
              <div className="agent-detail-head">
                <div>
                  <h3>{selected.title}</h3>
                  <p className="agent-branch">
                    {selected.branch} · +{selected.additions} / -{selected.deletions}
                  </p>
                </div>
                <span className={`agent-score agent-score-${selected.review.tier}`}>
                  Risk {selected.review.score}/100
                </span>
              </div>

              <p className="agent-summary">{selected.summary}</p>

              <div className="agent-factors">
                <h4>Risk Factors</h4>
                <ul>
                  {selected.review.factors.map((factor) => (
                    <li key={factor.label}>
                      <span>
                        <strong>{factor.label}</strong> — {factor.reason}
                      </span>
                      <span className="agent-factor-pts">+{factor.points}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="agent-video-box">
                <div className="agent-video-head">
                  <h4>Verification Video Proof ({selected.videoProofDuration})</h4>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setPlayingProof((prev) => !prev)}
                  >
                    {playingProof ? 'Pause Proof' : 'Play Video Proof'}
                  </button>
                </div>
                <div className={`agent-video-screen ${playingProof ? 'is-playing' : ''}`}>
                  <div className="agent-video-badge">
                    {playingProof ? 'REC ● VERIFYING' : 'PROOF READY'}
                  </div>
                  <ol className="agent-video-steps">
                    {selected.videoProofSteps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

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
    </div>
  )
}

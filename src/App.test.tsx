import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { AGENT_STORAGE_KEY } from './lib/agent'
import { THEME_KEY } from './lib/storage'

describe('ReviewAgent', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('renders the Agent Console by default with seeded review queue', () => {
    render(<App />)

    expect(
      screen.getByRole('heading', { name: /Autonomous Code Review & Verification/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', {
        name: /chore\(ui\): refine empty-state copy and button spacing/i,
      }),
    ).toBeInTheDocument()
    expect(localStorage.getItem(AGENT_STORAGE_KEY)).not.toBeNull()
  })

  it('scores and auto-merges a low-risk change submitted to the agent', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Run Agent on Change' }))
    await user.type(screen.getByLabelText('PR Title'), 'style: tighten modal border radius')
    await user.click(screen.getByRole('button', { name: 'Score Risk & Verify' }))

    expect(
      screen.getByRole('heading', { name: 'style: tighten modal border radius' }),
    ).toBeInTheDocument()
    expect(screen.getAllByText(/Tier 0 · Risk/i).length).toBeGreaterThan(0)
    expect(screen.getByText('Code Review Agent')).toBeInTheDocument()
    expect(screen.getByText('Architect Agent')).toBeInTheDocument()
    expect(screen.getByText('Validation Agent')).toBeInTheDocument()
  })

  it('blocks changes when the Code Review Agent detects unsafe code in the diff', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Run Agent on Change' }))
    await user.type(screen.getByLabelText('PR Title'), 'feat: dynamic expression')
    const diffInput = screen.getByLabelText('Code Diff / Patch')
    await user.clear(diffInput)
    await user.type(diffInput, '+ const x = eval("1+1")')
    await user.click(screen.getByRole('button', { name: 'Score Risk & Verify' }))

    expect(
      screen.getByText('Blocked due to critical security, test-integrity, or injection signal.'),
    ).toBeInTheDocument()
  })

  it('escalates sensitive changes to human review and supports Approve & Merge', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Run Agent on Change' }))
    await user.type(screen.getByLabelText('PR Title'), 'chore: update vercel headers')
    const filesInput = screen.getByLabelText('Changed Files (comma-separated)')
    await user.clear(filesInput)
    await user.type(filesInput, 'vercel.json')
    await user.click(screen.getByRole('button', { name: 'Score Risk & Verify' }))

    expect(screen.getByText('Escalated for human sign-off:')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Approve & Merge' }))
    expect(screen.queryByText('Escalated for human sign-off:')).not.toBeInTheDocument()
  })

  it('plays the verification video proof timeline', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Play Video Proof' }))
    expect(screen.getByText('REC ● PLAYING')).toBeInTheDocument()
    expect(
      screen.getByLabelText('Playwright verification walkthrough preview'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Export Evidence Pack' }))
    expect(screen.getByRole('button', { name: 'Copied Evidence Pack' })).toBeInTheDocument()
  })

  it('navigates to Intro & Strategy (/demo) and back to Agent Console', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Intro & Strategy' }))
    expect(screen.getByRole('heading', { name: 'Goal of the App' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Agent Features & Functions' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Strategy' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Open Agent Console' }))
    expect(
      screen.getByRole('heading', { name: /Autonomous Code Review & Verification/i }),
    ).toBeInTheDocument()
  })

  it('loads the ShopFlow Checkout stakeholder showcase from the console', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Load ShopFlow Sample' }))

    expect(
      screen.getByRole('heading', {
        name: 'style(checkout): align express pay button spacing on mobile',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('feat(payments): add Stripe webhook handler and client token cache'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('feat(promo): evaluate dynamic discount expression'),
    ).toBeInTheDocument()
  })

  it('runs 1-click Quick Run scenarios and interactive Demo policy tuner', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '+ Scope Creep (Refuted Claim)' }))
    expect(screen.getByText('REFUTED')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Intro & Strategy' }))
    await user.click(screen.getByLabelText('Fail Tests'))
    expect(screen.getByText(/BLOCKED · Tier 3/i)).toBeInTheDocument()

    // Backtest Simulator, ROI Calculator, Counterfactual Panel & Auditor Scorecard
    expect(screen.getByRole('heading', { name: 'Backtest Simulator' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'ROI Calculator' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Counterfactual Panel' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Apply all fixes' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Apply all fixes' }))
    expect(screen.getByText('All hard floors cleared')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Switch to advisory only' }))
    expect(screen.getByText('Advisory only: Auto-merge paused')).toBeInTheDocument()
  })

  it('toggles between light and dark mode and remembers the choice', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(document.documentElement.dataset.theme).toBe('light')
    await user.click(screen.getByRole('button', { name: 'Switch to dark mode' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')
  })

  it('switches across Executive Dashboard, Workflow Monitor, Reports & Audit, and Governance tabs', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('tab', { name: 'Executive Dashboard' }))
    expect(
      screen.getByRole('heading', { name: /Executive Dashboard — Value, Autonomy & Safety/i }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Rollout Targets vs\. Observed Dataset/i)).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Workflow Monitor' }))
    expect(
      screen.getByRole('heading', { name: /Agent Workflow Monitor — 10-Stage Decision Lifecycle/i }),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'PR intake' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Audit & reporting' })).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Reports & Audit' }))
    expect(screen.getByRole('heading', { name: 'Reports & Audit Center' })).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Preview' })[0])
    expect(screen.getByRole('heading', { name: /Preview: Agent Code Review Report/i })).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Governance & Policy' }))
    expect(
      screen.getByRole('heading', { name: /Repository & Policy Governance/i }),
    ).toBeInTheDocument()
    expect(screen.getByText('24h Module Risk Budget (Salami-Slicing Defense)')).toBeInTheDocument()
  })

  it('requires reviewer identity and reason for human sign-off and records it in the audit trail', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Needs human' }))
    expect(
      screen.getByRole('heading', { name: 'Refactor session middleware boundary' }),
    ).toBeInTheDocument()

    const reasonInput = screen.getByLabelText('Decision Reason (Audit Trail)')
    await user.clear(reasonInput)
    await user.click(screen.getByRole('button', { name: 'Approve & Merge' }))
    expect(
      screen.getByText(/Reviewer identity and decision reason are required for audit trail\./i),
    ).toBeInTheDocument()

    await user.type(reasonInput, 'Verified API boundary tests and evidence pack.')
    await user.click(screen.getByRole('button', { name: 'Approve & Merge' }))

    await user.click(screen.getByRole('tab', { name: 'Reports & Audit' }))
    expect(screen.getByText('Verified API boundary tests and evidence pack.')).toBeInTheDocument()
  })

  it('supports interactive KPI filters, stage drill-down, diff viewer, re-verify, and policy path tester', async () => {
    const user = userEvent.setup()
    render(<App />)

    // AuditDetailPanel: Diff & Walkthrough toggle + mini-trace pill click + Re-verify
    await user.click(screen.getByRole('button', { name: 'Show Diff & Walkthrough' }))
    expect(screen.getByText('Diff Excerpt')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '3. Code Review Agent' }))
    expect(screen.getByText(/Stage 3: Code Review Agent/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Re-verify' }))
    await user.click(screen.getByRole('button', { name: 'Re-verify Exact SHA' }))
    await user.click(screen.getByRole('button', { name: 'All' }))
    await user.click(screen.getByText('Change arrives after verification'))
    expect(screen.getByText(/Re-verified against head SHA/i)).toBeInTheDocument()

    // Executive Dashboard: click KPI card to filter Recent Decisions
    await user.click(screen.getByRole('tab', { name: 'Executive Dashboard' }))
    await user.click(screen.getByRole('button', { name: /Blocked \(Observed\)/i }))
    expect(screen.getByRole('heading', { name: /Recent Decisions \(3\)/i })).toBeInTheDocument()

    // Workflow Monitor: click a stage card to inspect stage details
    await user.click(screen.getByRole('tab', { name: 'Workflow Monitor' }))
    await user.click(screen.getByRole('button', { name: /Stage 7/i }))
    expect(screen.getByText(/Stage 7 Inspector: Policy Gate/i)).toBeInTheDocument()

    // Governance & Policy: test a path against hard floors & toggle repo to Shadow Only
    await user.click(screen.getByRole('tab', { name: 'Governance & Policy' }))
    const pathInput = screen.getByLabelText('Test File Path Against Hard Floors')
    await user.clear(pathInput)
    await user.type(pathInput, 'vercel.json')
    expect(screen.getByText(/Minimum Floor/i)).toHaveTextContent('45')

    await user.click(screen.getAllByRole('button', { name: 'Active (Allowlisted)' })[0])
    expect(screen.getByRole('button', { name: 'Shadow Only (Paused)' })).toBeInTheDocument()
  })

  it('routes top-level views via left sidebar rail without keeping queue chrome on other pages', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('tab', { name: 'Executive Dashboard' }))
    expect(window.location.pathname).toBe('/dashboard')
    expect(
      screen.queryByRole('heading', { name: /Autonomous Code Review & Verification/i }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Workflow Monitor' }))
    expect(window.location.pathname).toBe('/workflow')

    await user.click(screen.getByRole('tab', { name: 'Reports & Audit' }))
    expect(window.location.pathname).toBe('/reports')

    await user.click(screen.getByRole('tab', { name: 'Governance & Policy' }))
    expect(window.location.pathname).toBe('/governance')
  })

  it('toggles the GitHub Sync drawer on demand and resets queue filters cleanly', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(screen.queryByRole('button', { name: 'Fetch Live GitHub PRs' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'GitHub Sync' }))
    expect(screen.getByRole('button', { name: 'Fetch Live GitHub PRs' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close GitHub Sync' }))
    expect(screen.queryByRole('button', { name: 'Fetch Live GitHub PRs' })).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Filter by repository'), 'ui-portal')
    expect(screen.getByRole('button', { name: 'Reset Filters' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reset Filters' }))
    expect(screen.queryByRole('button', { name: 'Reset Filters' })).not.toBeInTheDocument()
  })

  it('focuses AuditDetailPanel sections using the segmented detail tabs', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Policy & Receipt' }))
    expect(screen.getByText('Merge / Decision Receipt')).toBeInTheDocument()
    expect(screen.queryByText('Code Review Agent')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Video Proof' }))
    expect(screen.getByRole('button', { name: 'Play Video Proof' })).toBeInTheDocument()
    expect(screen.queryByText('Merge / Decision Receipt')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'All Sections' }))
    expect(screen.getByText('Code Review Agent')).toBeInTheDocument()
    expect(screen.getByText('Merge / Decision Receipt')).toBeInTheDocument()
  })

  it('segments Intro & Strategy into Overview, Simulators, and Safety & Controls modes', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Intro & Strategy' }))

    await user.click(screen.getByRole('button', { name: 'Overview & Architecture' }))
    expect(screen.getByRole('heading', { name: 'Goal of the App' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Backtest Simulator' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Policy & ROI Simulators' }))
    expect(screen.getByRole('heading', { name: 'Backtest Simulator' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Goal of the App' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Safety & Controls' }))
    expect(screen.getByRole('heading', { name: 'Counterfactual Panel' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Backtest Simulator' })).not.toBeInTheDocument()
  })

  it('renders the CodeGuard AI logo in the header and hero banner on /demo', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(screen.getByRole('button', { name: 'CodeGuard AI Home' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Intro & Strategy' }))
    const banner = screen.getByRole('img', {
      name: /CodeGuard AI — The AI Agent Reviewer/i,
    })
    expect(banner).toHaveAttribute('src', '/codeguard-logo.jpg')
  })

  it('renders industry evidence, earned autonomy phases, limitations, and interactive retrospective loop on /demo', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Intro & Strategy' }))

    await user.click(screen.getByRole('button', { name: 'Overview & Architecture' }))
    expect(screen.getByText('89% vs 52%')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Autonomy Tiers & Non-Permitted Boundaries/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Earned Autonomy Rollout/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /What This Cannot Do Yet/i })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Safety & Controls' }))
    expect(
      screen.getByRole('heading', { name: /Post-Defect Retrospective & Fleet Learning/i }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Run 5x Repeat Proof' }))
    expect(screen.getByText(/PASSED 5\/5 RUNS/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Prospective Review' }))
    expect(screen.getByText(/Prospective Pre-Merge Rule:/i)).toBeInTheDocument()
  })
})

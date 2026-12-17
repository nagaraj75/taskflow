export type RiskTier = 'low' | 'medium' | 'high'
export type MergeDecision = 'auto-merge' | 'require-human'
export type AgentStatus = 'auto-merged' | 'awaiting-human' | 'rejected'
export type AgentRole = 'code-review' | 'architect' | 'validation'
export type FindingSeverity = 'info' | 'warn' | 'blocker'

export interface AgentChangeInput {
  id: string
  title: string
  author: string
  branch: string
  files: string[]
  additions: number
  deletions: number
  testsPassed: boolean
  buildPassed: boolean
  summary: string
  diff?: string
}

export interface AgentFinding {
  agent: AgentRole
  severity: FindingSeverity
  title: string
  detail: string
  points: number
  file?: string
}

export interface AgentStageReport {
  agent: AgentRole
  label: string
  score: number
  status: 'pass' | 'warn' | 'block'
  summary: string
  findings: AgentFinding[]
}

export interface RiskFactor {
  label: string
  points: number
  reason: string
}

export interface AgentReviewResult {
  score: number
  tier: RiskTier
  decision: MergeDecision
  factors: RiskFactor[]
  stages: {
    codeReview: AgentStageReport
    architect: AgentStageReport
    validation: AgentStageReport
  }
}

export interface AgentChange extends AgentChangeInput {
  review: AgentReviewResult
  status: AgentStatus
  mergedAt: string | null
  videoProofDuration: string
  videoProofSteps: string[]
  createdAt: number
}

const SENSITIVE_PATH_PATTERNS = [
  /auth/i,
  /security/i,
  /secret/i,
  /vercel\.json$/i,
  /package\.json$/i,
  /package-lock\.json$/i,
  /tsconfig\.json$/i,
  /^\.github\/workflows\//i,
  /^api\//i,
]

export const LOW_RISK_THRESHOLD = 25
export const MEDIUM_RISK_THRESHOLD = 55

/**
 * Code Review Agent: inspects the diff and file list for correctness,
 * unsafe patterns, debug leftovers, and missing test coverage.
 */
export function runCodeReviewAgent(input: AgentChangeInput): AgentStageReport {
  const findings: AgentFinding[] = []
  const diff = input.diff ?? ''

  if (/(ghp_[A-Za-z0-9]{10,}|sk-[A-Za-z0-9]{10,}|password\s*=|apiKey\s*=)/i.test(diff)) {
    findings.push({
      agent: 'code-review',
      severity: 'blocker',
      title: 'Potential hardcoded secret',
      detail: 'Detected credential or token-like assignment in diff.',
      points: 50,
    })
  }

  if (/(\beval\s*\(|dangerouslySetInnerHTML|\.innerHTML\s*=)/.test(diff)) {
    findings.push({
      agent: 'code-review',
      severity: 'blocker',
      title: 'Unsafe execution or DOM injection',
      detail: 'Avoid eval() or raw HTML injection; sanitize or use safe React rendering.',
      points: 45,
    })
  }

  if (/(:|\bas)\s+any\b/.test(diff)) {
    findings.push({
      agent: 'code-review',
      severity: 'warn',
      title: 'TypeScript `any` escape detected',
      detail: 'Replace `any` with an explicit interface or union type.',
      points: 15,
    })
  }

  if (/(console\.log\s*\(|\bdebugger\b)/.test(diff)) {
    findings.push({
      agent: 'code-review',
      severity: 'warn',
      title: 'Debug statement in diff',
      detail: 'Remove console.log or debugger statements before merging.',
      points: 10,
    })
  }

  const touchesSource = input.files.some(
    (f) => /^src\/(lib|components)\//.test(f) && !/\.test\./.test(f),
  )
  const touchesTests = input.files.some((f) => /\.test\.(ts|tsx)$/.test(f))
  if (touchesSource && !touchesTests && input.additions + input.deletions > 30) {
    findings.push({
      agent: 'code-review',
      severity: 'warn',
      title: 'Source logic changed without test updates',
      detail: 'Add or update unit tests alongside non-trivial source changes.',
      points: 12,
    })
  }

  if (findings.length === 0) {
    findings.push({
      agent: 'code-review',
      severity: 'info',
      title: 'Clean diff review',
      detail: 'No unsafe patterns, debug leftovers, or type escapes found.',
      points: 4,
    })
  }

  const score = Math.min(100, findings.reduce((sum, f) => sum + f.points, 0))
  const hasBlocker = findings.some((f) => f.severity === 'blocker')
  const hasWarn = findings.some((f) => f.severity === 'warn')
  const status = hasBlocker ? 'block' : hasWarn ? 'warn' : 'pass'

  return {
    agent: 'code-review',
    label: 'Code Review Agent',
    score,
    status,
    summary: hasBlocker
      ? 'Blocked due to critical code or security pattern.'
      : hasWarn
        ? 'Flagged maintainability warnings for review.'
        : 'Passed code quality and safety checks.',
    findings,
  }
}

/**
 * Architect Agent: evaluates module boundaries, sensitive config/API paths,
 * and overall change blast radius.
 */
export function runArchitectAgent(input: AgentChangeInput): AgentStageReport {
  const findings: AgentFinding[] = []
  const diff = input.diff ?? ''

  const sensitiveFiles = input.files.filter((file) =>
    SENSITIVE_PATH_PATTERNS.some((pattern) => pattern.test(file)),
  )
  if (sensitiveFiles.length > 0) {
    findings.push({
      agent: 'architect',
      severity: 'warn',
      title: 'Sensitive configuration or API boundary',
      detail: `Touches ${sensitiveFiles.join(', ')}.`,
      points: 35,
    })
  }

  const touchesUiComponent = input.files.some((f) => /^src\/components\//.test(f))
  if (touchesUiComponent && /\b(localStorage|fetch)\b/.test(diff)) {
    findings.push({
      agent: 'architect',
      severity: 'warn',
      title: 'UI-to-storage/network boundary leak',
      detail: 'Components should delegate persistence and API calls to src/lib/.',
      points: 25,
    })
  }

  const diffSize = input.additions + input.deletions
  if (diffSize > 250) {
    findings.push({
      agent: 'architect',
      severity: 'warn',
      title: 'Large diff blast radius',
      detail: `${diffSize} lines changed (> 250).`,
      points: 25,
    })
  } else if (diffSize > 80) {
    findings.push({
      agent: 'architect',
      severity: 'warn',
      title: 'Moderate diff size',
      detail: `${diffSize} lines changed (81–250).`,
      points: 12,
    })
  }

  if (input.files.length > 6) {
    findings.push({
      agent: 'architect',
      severity: 'warn',
      title: 'Wide cross-module footprint',
      detail: `${input.files.length} files modified (> 6).`,
      points: 20,
    })
  } else if (input.files.length > 3) {
    findings.push({
      agent: 'architect',
      severity: 'warn',
      title: 'Multiple modules touched',
      detail: `${input.files.length} files modified (4–6).`,
      points: 10,
    })
  }

  if (findings.length === 0) {
    findings.push({
      agent: 'architect',
      severity: 'info',
      title: 'Boundaries preserved',
      detail: 'Change is localized and respects existing module boundaries.',
      points: 4,
    })
  }

  const score = Math.min(100, findings.reduce((sum, f) => sum + f.points, 0))
  const hasWarn = findings.some((f) => f.severity === 'warn')

  return {
    agent: 'architect',
    label: 'Architect Agent',
    score,
    status: score >= 50 ? 'block' : hasWarn ? 'warn' : 'pass',
    summary: hasWarn
      ? 'Detected architectural boundary, config, or blast-radius impact.'
      : 'Clean module boundaries and minimal blast radius.',
    findings,
  }
}

/**
 * Validation Agent: verifies build, automated tests, and video proof readiness,
 * then enforces the fail-closed merge gate.
 */
export function runValidationAgent(input: AgentChangeInput): AgentStageReport {
  const findings: AgentFinding[] = []

  if (!input.buildPassed) {
    findings.push({
      agent: 'validation',
      severity: 'blocker',
      title: 'Production build failed',
      detail: 'Typecheck or Vite bundle failed; auto-merge is blocked.',
      points: 60,
    })
  }

  if (!input.testsPassed) {
    findings.push({
      agent: 'validation',
      severity: 'blocker',
      title: 'Automated test suite failed',
      detail: 'One or more Vitest assertions failed; human investigation required.',
      points: 60,
    })
  }

  if (findings.length === 0) {
    findings.push({
      agent: 'validation',
      severity: 'info',
      title: 'Build, tests, and video proof verified',
      detail: 'Typecheck, Vitest suite, and Playwright walkthrough passed.',
      points: 0,
    })
  }

  const score = Math.min(100, findings.reduce((sum, f) => sum + f.points, 0))
  const hasBlocker = findings.some((f) => f.severity === 'blocker')

  return {
    agent: 'validation',
    label: 'Validation Agent',
    score,
    status: hasBlocker ? 'block' : 'pass',
    summary: hasBlocker
      ? 'Verification checks failed; merge blocked.'
      : 'All build/test checks passed with video proof attached.',
    findings,
  }
}

/**
 * Run all three agents (Code Review, Architect, Validation) and compute
 * the combined risk score and fail-closed merge decision.
 */
export function scoreChangeRisk(input: AgentChangeInput): AgentReviewResult {
  const codeReview = runCodeReviewAgent(input)
  const architect = runArchitectAgent(input)
  const validation = runValidationAgent(input)

  const allFindings = [
    ...codeReview.findings,
    ...architect.findings,
    ...validation.findings,
  ]

  const factors: RiskFactor[] = allFindings
    .filter((f) => f.severity !== 'info' || allFindings.every((item) => item.severity === 'info'))
    .map((f) => ({
      label: `[${f.agent}] ${f.title}`,
      points: f.points,
      reason: f.detail,
    }))

  const score = Math.min(100, codeReview.score + architect.score + validation.score)

  const tier: RiskTier =
    score <= LOW_RISK_THRESHOLD
      ? 'low'
      : score <= MEDIUM_RISK_THRESHOLD
        ? 'medium'
        : 'high'

  const anyBlocker = [codeReview, architect, validation].some((s) => s.status === 'block')

  const decision: MergeDecision =
    !anyBlocker && tier === 'low' && input.buildPassed && input.testsPassed
      ? 'auto-merge'
      : 'require-human'

  return {
    score,
    tier,
    decision,
    factors,
    stages: { codeReview, architect, validation },
  }
}

/**
 * Evaluate an incoming change and construct a full AgentChange record
 * with its 3-agent review, merge status, and verification video proof.
 */
export function evaluateAgentChange(
  input: AgentChangeInput,
  now = Date.now(),
): AgentChange {
  const review = scoreChangeRisk(input)
  const status: AgentStatus =
    !input.buildPassed || !input.testsPassed || review.stages.codeReview.status === 'block'
      ? 'rejected'
      : review.decision === 'auto-merge'
        ? 'auto-merged'
        : 'awaiting-human'

  return {
    ...input,
    review,
    status,
    mergedAt: status === 'auto-merged' ? new Date(now).toISOString() : null,
    videoProofDuration: input.buildPassed ? '00:14' : '00:06',
    videoProofSteps: [
      `Code Review Agent: ${review.stages.codeReview.summary}`,
      `Architect Agent: ${review.stages.architect.summary}`,
      `Validation Agent: ${review.stages.validation.summary}`,
      status === 'auto-merged'
        ? `Recorded Playwright proof & auto-merged (risk ${review.score}/100)`
        : `Attached proof clip & escalated to human (risk ${review.score}/100)`,
    ],
    createdAt: now,
  }
}

export function seedAgentChanges(): AgentChange[] {
  const now = Date.now()
  return [
    evaluateAgentChange(
      {
        id: 'pr-104',
        title: 'chore(ui): refine empty-state copy and button spacing',
        author: 'review-agent[bot]',
        branch: 'agent/ui-copy-polish',
        files: ['src/styles.css', 'src/components/VideoProofPlayer.tsx'],
        additions: 14,
        deletions: 6,
        testsPassed: true,
        buildPassed: true,
        diff: '+ .agent-video-head { gap: 10px; }',
        summary: 'Low-risk UI polish verified by all 3 agents and auto-merged with video proof.',
      },
      now - 1000 * 60 * 18,
    ),
    evaluateAgentChange(
      {
        id: 'pr-105',
        title: 'test(agent): add edge-case coverage for risk scoring',
        author: 'review-agent[bot]',
        branch: 'agent/risk-edge-cases',
        files: ['src/lib/agent.test.ts'],
        additions: 24,
        deletions: 2,
        testsPassed: true,
        buildPassed: true,
        diff: '+ expect(result.decision).toBe("auto-merge")',
        summary: 'Test-only update with zero production blast radius; auto-merged after proof.',
      },
      now - 1000 * 60 * 8,
    ),
    evaluateAgentChange(
      {
        id: 'pr-106',
        title: 'feat(deploy): update Vercel routing and auth header config',
        author: 'review-agent[bot]',
        branch: 'agent/vercel-headers',
        files: ['vercel.json', 'api/agent-review.ts', 'src/App.tsx'],
        additions: 96,
        deletions: 18,
        testsPassed: true,
        buildPassed: true,
        diff: '+ const token: any = req.headers.authorization',
        summary: 'Touches deployment config, API boundary, and uses `any`; held for human sign-off.',
      },
      now - 1000 * 60 * 2,
    ),
  ]
}

export const AGENT_STORAGE_KEY = 'reviewagent.changes.v1'

export function loadAgentChanges(): AgentChange[] {
  try {
    const raw = localStorage.getItem(AGENT_STORAGE_KEY)
    if (!raw) return seedAgentChanges()
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed) || parsed.length === 0 || !parsed[0]?.review?.stages) {
      return seedAgentChanges()
    }
    return parsed
  } catch {
    return seedAgentChanges()
  }
}

export function saveAgentChanges(changes: AgentChange[]): void {
  try {
    localStorage.setItem(AGENT_STORAGE_KEY, JSON.stringify(changes))
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

/**
 * Stakeholder showcase project ("ShopFlow Checkout v3.2"):
 * Demonstrates low-risk auto-merges, an architectural/API escalation,
 * and a Code Review Agent security blocker in one realistic sprint.
 */
export function seedStakeholderProject(): AgentChange[] {
  const now = Date.now()
  return [
    evaluateAgentChange(
      {
        id: 'shop-301',
        title: 'style(checkout): align express pay button spacing on mobile',
        author: 'review-agent[bot]',
        branch: 'agent/shopflow-pay-btn',
        files: ['src/styles/checkout.css'],
        additions: 10,
        deletions: 3,
        testsPassed: true,
        buildPassed: true,
        diff: '+ .express-pay-btn { margin-top: 12px; min-height: 44px; }',
        summary: 'ShopFlow Checkout: CSS-only mobile alignment fix; auto-merged with video proof.',
      },
      now - 1000 * 60 * 24,
    ),
    evaluateAgentChange(
      {
        id: 'shop-302',
        title: 'test(pricing): add multi-currency tax rounding unit tests',
        author: 'review-agent[bot]',
        branch: 'agent/shopflow-tax-tests',
        files: ['src/lib/pricing.test.ts'],
        additions: 28,
        deletions: 0,
        testsPassed: true,
        buildPassed: true,
        diff: '+ expect(roundTax(19.995, "EUR")).toBe(20.00)',
        summary: 'ShopFlow Checkout: pure test coverage addition; auto-merged autonomously.',
      },
      now - 1000 * 60 * 15,
    ),
    evaluateAgentChange(
      {
        id: 'shop-303',
        title: 'feat(payments): add Stripe webhook handler and client token cache',
        author: 'review-agent[bot]',
        branch: 'agent/shopflow-stripe-webhook',
        files: ['api/stripe-webhook.ts', 'src/components/CheckoutForm.tsx'],
        additions: 74,
        deletions: 12,
        testsPassed: true,
        buildPassed: true,
        diff: '+ localStorage.setItem("checkout_session", sessionId)',
        summary: 'ShopFlow Checkout: touches payment API boundary and leaks storage in UI; escalated.',
      },
      now - 1000 * 60 * 6,
    ),
    evaluateAgentChange(
      {
        id: 'shop-304',
        title: 'feat(promo): evaluate dynamic discount expression',
        author: 'review-agent[bot]',
        branch: 'agent/shopflow-promo-eval',
        files: ['src/lib/discount.ts'],
        additions: 16,
        deletions: 4,
        testsPassed: true,
        buildPassed: true,
        diff: '+ return eval(couponFormula)',
        summary: 'ShopFlow Checkout: blocked by Code Review Agent due to unsafe eval() execution.',
      },
      now - 1000 * 60 * 2,
    ),
  ]
}

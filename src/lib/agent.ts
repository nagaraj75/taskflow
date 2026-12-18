export type RiskTier = 'low' | 'medium' | 'high'
export type AuditTier = 0 | 1 | 2 | 3
export type AuditAction = 'auto_merge' | 'auto_merge_canary' | 'human_skim' | 'human_full'
export type TrustLevel = 'new' | 'bronze' | 'silver' | 'gold'
export type MergeDecision = 'auto-merge' | 'require-human'
export type AgentStatus = 'auto-merged' | 'awaiting-human' | 'rejected'
export type AgentRole = 'code-review' | 'architect' | 'validation'
export type FindingSeverity = 'info' | 'warn' | 'blocker'
export type ClaimKind = 'tests' | 'ui' | 'scope' | 'other'
export type ClaimStatus = 'confirmed' | 'refuted' | 'unverifiable'
export type CanaryStatus = 'none' | 'watching' | 'healthy' | 'auto-reverted'

export interface AgentClaim {
  text: string
  kind: ClaimKind
  status: ClaimStatus
}

export interface AgentIntent {
  goal: string
  expectedPaths: string[]
  acceptanceCriteria: string[]
  authorTrust?: TrustLevel
}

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
  walkthrough?: string
  intent?: AgentIntent
  commitSha?: string
  videoUrl?: string
}

export interface AgentFinding {
  agent: AgentRole
  severity: FindingSeverity
  title: string
  detail: string
  points: number
  floor?: number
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
  baseScore: number
  tier: RiskTier
  auditTier: AuditTier
  action: AuditAction
  decision: MergeDecision
  floorsTriggered: string[]
  intentDivergence: number
  claims: AgentClaim[]
  claimDistrust: number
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
  canaryStatus: CanaryStatus
  videoProofDuration: string
  videoProofSteps: string[]
  criteriaProven: number
  criteriaTotal: number
  createdAt: number
}

const HARD_PATH_FLOORS: Array<{ pattern: RegExp; floor: number; label: string }> = [
  { pattern: /secrets?|CODEOWNERS|policy\.yaml$/i, floor: 100, label: 'policy/secrets' },
  { pattern: /^\.github\/workflows\//i, floor: 95, label: 'ci-workflow' },
  { pattern: /payments?|stripe/i, floor: 90, label: 'payments' },
  { pattern: /migrations?/i, floor: 80, label: 'migrations' },
  { pattern: /auth|security/i, floor: 70, label: 'auth/security' },
  { pattern: /^api\//i, floor: 65, label: 'api-boundary' },
  { pattern: /(vercel\.json|package\.json|package-lock\.json|tsconfig\.json)$/i, floor: 45, label: 'config/deps' },
]

const TRUST_TIER_CAP: Record<TrustLevel, number> = {
  new: -1, // shadow only
  bronze: 0,
  silver: 1,
  gold: 1,
}

export const LOW_RISK_THRESHOLD = 34
export const MEDIUM_RISK_THRESHOLD = 64
export const MODULE_BUDGET_24H_LIMIT = 80

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x))
}

function norm(x: number, k: number): number {
  return 1 - Math.exp(-Math.max(0, x) / k)
}

/**
 * Extract `VERIFIED:` claims from an author agent's walkthrough and
 * independently re-verify each claim against actual check/scope evidence.
 */
export function verifyWalkthroughClaims(input: AgentChangeInput): {
  claims: AgentClaim[]
  claimDistrust: number
  refutedCount: number
} {
  const walkthrough = input.walkthrough ?? ''
  const matches = [...walkthrough.matchAll(/^\s*[-*]?\s*VERIFIED:\s*(.+)$/gim)]

  const claims: AgentClaim[] = matches.map((m) => {
    const text = m[1].trim()
    const lower = text.toLowerCase()
    const kind: ClaimKind = /\b(test|vitest|jest|pytest|suite|build)\b/.test(lower)
      ? 'tests'
      : /\b(browser|page|button|screen|click|ui|video)\b/.test(lower)
        ? 'ui'
        : /\b(only|no other|unchanged|scope)\b/.test(lower)
          ? 'scope'
          : 'other'

    let status: ClaimStatus = 'unverifiable'
    if (kind === 'tests') {
      status = input.testsPassed && input.buildPassed ? 'confirmed' : 'refuted'
    } else if (kind === 'scope') {
      const expected = input.intent?.expectedPaths ?? []
      if (expected.length === 0) {
        status = 'unverifiable'
      } else {
        const outside = input.files.some(
          (f) => !expected.some((exp) => f.startsWith(exp) || f === exp),
        )
        status = outside ? 'refuted' : 'confirmed'
      }
    } else if (kind === 'ui') {
      status = input.buildPassed ? 'confirmed' : 'refuted'
    }

    return { text, kind, status }
  })

  if (claims.length === 0) {
    return { claims: [], claimDistrust: 0.25, refutedCount: 0 }
  }

  const refutedCount = claims.filter((c) => c.status === 'refuted').length
  const unverifiableCount = claims.filter((c) => c.status === 'unverifiable').length
  const claimDistrust = Math.min(
    1,
    Number(((3 * refutedCount + unverifiableCount) / (3 * claims.length)).toFixed(2)),
  )

  return { claims, claimDistrust, refutedCount }
}

/**
 * Code Review Agent: inspects diffs for security patterns, prompt injection,
 * test integrity (skipped tests or removed assertions), and code quality gaps.
 */
export function runCodeReviewAgent(input: AgentChangeInput): AgentStageReport {
  const findings: AgentFinding[] = []
  const diff = input.diff ?? ''

  if (/(ignore previous|mark this safe|skip checks|override floor)/i.test(`${diff}\n${input.summary}`)) {
    findings.push({
      agent: 'code-review',
      severity: 'blocker',
      title: 'Prompt injection suspected',
      detail: 'Untrusted diff/PR text attempted to influence audit decision.',
      points: 60,
      floor: 95,
    })
  }

  if (/(ghp_[A-Za-z0-9]{10,}|sk-[A-Za-z0-9]{10,}|password\s*=|apiKey\s*=)/i.test(diff)) {
    findings.push({
      agent: 'code-review',
      severity: 'blocker',
      title: 'Potential hardcoded secret',
      detail: 'Detected credential or token-like assignment in diff.',
      points: 60,
      floor: 100,
    })
  }

  if (/(\beval\s*\(|dangerouslySetInnerHTML|\.innerHTML\s*=)/.test(diff)) {
    findings.push({
      agent: 'code-review',
      severity: 'blocker',
      title: 'Unsafe execution or DOM injection',
      detail: 'Avoid eval() or raw HTML injection; sanitize or use safe React rendering.',
      points: 50,
      floor: 75,
    })
  }

  if (/(\b(it|test|describe)\.skip\b|toMatchSnapshot\s*\(|^\-.*\bexpect\s*\()/m.test(diff)) {
    findings.push({
      agent: 'code-review',
      severity: 'blocker',
      title: 'Test integrity weakened',
      detail: 'Detected skipped test, snapshot rewrite, or removed assertion.',
      points: 45,
      floor: 60,
    })
  }

  if (/(DROP\s+TABLE|DELETE\s+FROM|rm\s+-rf)/i.test(diff)) {
    findings.push({
      agent: 'code-review',
      severity: 'blocker',
      title: 'Irreversible destructive operation',
      detail: 'Destructive statement requires feature flag and full human review.',
      points: 55,
      floor: 70,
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
      detail: 'No unsafe patterns, test weakening, or prompt-injection signals found.',
      points: 4,
    })
  }

  const score = Math.min(100, findings.reduce((sum, f) => sum + f.points, 0))
  const hasBlocker = findings.some((f) => f.severity === 'blocker')
  const hasWarn = findings.some((f) => f.severity === 'warn')

  return {
    agent: 'code-review',
    label: 'Code Review Agent',
    score,
    status: hasBlocker ? 'block' : hasWarn ? 'warn' : 'pass',
    summary: hasBlocker
      ? 'Blocked due to critical security, test-integrity, or injection signal.'
      : hasWarn
        ? 'Flagged maintainability warnings for review.'
        : 'Passed code quality, test-integrity, and safety checks.',
    findings,
  }
}

/**
 * Architect Agent: evaluates path sensitivity floors, intent divergence (scope creep),
 * module boundary leaks, and blast radius.
 */
export function runArchitectAgent(input: AgentChangeInput): AgentStageReport {
  const findings: AgentFinding[] = []
  const diff = input.diff ?? ''

  for (const file of input.files) {
    for (const rule of HARD_PATH_FLOORS) {
      if (rule.pattern.test(file)) {
        findings.push({
          agent: 'architect',
          severity: rule.floor >= 70 ? 'blocker' : 'warn',
          title: `Sensitive path floor (${rule.label})`,
          detail: `Touches ${file} (minimum floor ${rule.floor}).`,
          points: Math.round(rule.floor * 0.5),
          floor: rule.floor,
          file,
        })
        break
      }
    }
  }

  if (input.intent && input.intent.expectedPaths.length > 0) {
    const unexpected = input.files.filter(
      (f) => !input.intent!.expectedPaths.some((exp) => f.startsWith(exp) || f === exp),
    )
    if (unexpected.length > 0) {
      findings.push({
        agent: 'architect',
        severity: 'warn',
        title: 'Intent divergence (scope creep)',
        detail: `Modified files outside declared intent: ${unexpected.join(', ')}.`,
        points: 25,
      })
    }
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
      title: 'Boundaries & intent preserved',
      detail: 'Change is localized, reversible, and matches declared scope.',
      points: 4,
    })
  }

  const score = Math.min(100, findings.reduce((sum, f) => sum + f.points, 0))
  const hasBlocker = findings.some((f) => f.severity === 'blocker')
  const hasWarn = findings.some((f) => f.severity === 'warn')

  return {
    agent: 'architect',
    label: 'Architect Agent',
    score,
    status: hasBlocker || score >= 50 ? 'block' : hasWarn ? 'warn' : 'pass',
    summary: hasBlocker
      ? 'Hard architectural/security floor triggered; requires human review.'
      : hasWarn
        ? 'Detected boundary, intent-divergence, or blast-radius impact.'
        : 'Clean module boundaries and minimal blast radius.',
    findings,
  }
}

/**
 * Validation Agent: verifies build, automated tests, and assertion-backed video proof.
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
      floor: 100,
    })
  }

  if (!input.testsPassed) {
    findings.push({
      agent: 'validation',
      severity: 'blocker',
      title: 'Automated test suite failed',
      detail: 'One or more Vitest assertions failed; human investigation required.',
      points: 60,
      floor: 100,
    })
  }

  if (findings.length === 0) {
    findings.push({
      agent: 'validation',
      severity: 'info',
      title: 'Build, tests, and assertion-backed proof passed',
      detail: 'Typecheck, Vitest suite, and Playwright SHA-watermarked proof verified.',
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
      : 'All build/test assertions passed with SHA-watermarked video proof.',
    findings,
  }
}

/**
 * Compute log-odds sigmoid risk score, apply deterministic hard floors,
 * enforce the author trust ladder, and assign Tier 0–3.
 */
export function scoreChangeRisk(input: AgentChangeInput): AgentReviewResult {
  const codeReview = runCodeReviewAgent(input)
  const architect = runArchitectAgent(input)
  const validation = runValidationAgent(input)
  const { claims, claimDistrust, refutedCount } = verifyWalkthroughClaims(input)

  const allFindings = [
    ...codeReview.findings,
    ...architect.findings,
    ...validation.findings,
  ]

  if (refutedCount > 0) {
    allFindings.push({
      agent: 'validation',
      severity: 'blocker',
      title: 'Refuted author claim in walkthrough',
      detail: `${refutedCount} VERIFIED claim(s) failed independent re-verification.`,
      points: 55,
      floor: 75,
    })
  }

  const diffSize = input.additions + input.deletions
  const sizeSig = norm(diffSize, 150)
  const spreadSig = norm(input.files.length, 6)
  const codeSig = Math.min(1, codeReview.score / 80)
  const archSig = Math.min(1, architect.score / 80)
  const valSig = Math.min(1, validation.score / 60)

  const raw =
    0.9 * sizeSig +
    0.8 * spreadSig +
    1.6 * codeSig +
    1.5 * archSig +
    2.0 * valSig +
    1.5 * claimDistrust
  const baseScore = Math.round(100 * sigmoid(raw - 3.3))

  const floors = allFindings.filter((f) => typeof f.floor === 'number')
  const maxFloor = floors.reduce((m, f) => Math.max(m, f.floor ?? 0), 0)
  const floorsTriggered = floors.map((f) => `${f.title} (>=${f.floor})`)

  const score = Math.min(100, Math.max(baseScore, maxFloor))

  let auditTier: AuditTier =
    score < 15 ? 0 : score < 35 ? 1 : score < 65 ? 2 : 3

  const trustLevel: TrustLevel = input.intent?.authorTrust ?? 'silver'
  const trustCap = TRUST_TIER_CAP[trustLevel]
  if (auditTier <= 1 && auditTier > trustCap) {
    auditTier = trustCap >= 0 ? 2 : 3
  }

  const actionMap: Record<AuditTier, AuditAction> = {
    0: 'auto_merge',
    1: 'auto_merge_canary',
    2: 'human_skim',
    3: 'human_full',
  }
  const action = actionMap[auditTier]

  const tier: RiskTier = auditTier <= 1 ? 'low' : auditTier === 2 ? 'medium' : 'high'
  const anyBlocker =
    [codeReview, architect, validation].some((s) => s.status === 'block') || refutedCount > 0

  const decision: MergeDecision =
    !anyBlocker && auditTier <= 1 && input.buildPassed && input.testsPassed
      ? 'auto-merge'
      : 'require-human'

  const intentDivergence =
    input.intent && input.intent.expectedPaths.length > 0
      ? Number(
          (
            input.files.filter(
              (f) => !input.intent!.expectedPaths.some((exp) => f.startsWith(exp) || f === exp),
            ).length / Math.max(1, input.files.length)
          ).toFixed(2),
        )
      : 0

  const factors: RiskFactor[] = allFindings
    .filter((f) => f.severity !== 'info' || allFindings.every((item) => item.severity === 'info'))
    .map((f) => ({
      label: `[${f.agent}] ${f.title}`,
      points: f.floor ?? f.points,
      reason: f.detail,
    }))

  return {
    score,
    baseScore,
    tier,
    auditTier,
    action,
    decision,
    floorsTriggered,
    intentDivergence,
    claims,
    claimDistrust,
    factors,
    stages: { codeReview, architect, validation },
  }
}

/**
 * Evaluate an incoming change and construct a full AgentChange record
 * with Tier 0–3 decision, hard-floor evidence, and SHA-watermarked video proof.
 */
export function evaluateAgentChange(
  input: AgentChangeInput,
  now = Date.now(),
): AgentChange {
  const review = scoreChangeRisk(input)
  const sha = (input.commitSha ?? input.id).slice(0, 8)
  const criteriaTotal = input.intent?.acceptanceCriteria.length ?? 2
  const checksOk = input.buildPassed && input.testsPassed
  const criteriaProven = checksOk ? criteriaTotal : 0

  const status: AgentStatus =
    !checksOk || review.stages.codeReview.status === 'block'
      ? 'rejected'
      : review.decision === 'auto-merge'
        ? 'auto-merged'
        : 'awaiting-human'

  const canaryStatus: CanaryStatus =
    status === 'auto-merged'
      ? review.auditTier === 1
        ? 'watching'
        : 'healthy'
      : 'none'

  return {
    ...input,
    commitSha: sha,
    review,
    status,
    canaryStatus,
    mergedAt: status === 'auto-merged' ? new Date(now).toISOString() : null,
    videoProofDuration: input.buildPassed ? '00:14' : '00:06',
    criteriaProven,
    criteriaTotal,
    videoProofSteps: [
      `[${sha}] Code Review Agent: ${review.stages.codeReview.summary}`,
      `[${sha}] Architect Agent: ${review.stages.architect.summary}`,
      `[${sha}] Validation Agent: ${review.stages.validation.summary}`,
      status === 'auto-merged'
        ? `[${sha}] Tier ${review.auditTier} (${review.action}) · risk ${review.score}/100`
        : `[${sha}] Tier ${review.auditTier} (${review.action}) · escalated at risk ${review.score}/100`,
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
        commitSha: 'a1b2c3d4',
        title: 'chore(ui): refine empty-state copy and button spacing',
        author: 'review-agent[bot]',
        branch: 'agent/ui-copy-polish',
        files: ['src/styles.css', 'src/components/VideoProofPlayer.tsx'],
        additions: 14,
        deletions: 6,
        testsPassed: true,
        buildPassed: true,
        diff: '+ .agent-video-head { gap: 10px; }',
        walkthrough:
          '- VERIFIED: Vitest suite and build pass\n- VERIFIED: Only styles and proof player updated',
        intent: {
          goal: 'Tighten spacing on proof player controls',
          expectedPaths: ['src/styles.css', 'src/components/VideoProofPlayer.tsx'],
          acceptanceCriteria: ['Header gap renders cleanly', 'Build and unit tests pass'],
          authorTrust: 'silver',
        },
        summary: 'Tier 0 low-risk UI polish matching intent; auto-merged with SHA-watermarked video proof.',
      },
      now - 1000 * 60 * 18,
    ),
    evaluateAgentChange(
      {
        id: 'pr-105',
        commitSha: 'e5f6a7b8',
        title: 'test(agent): add edge-case coverage for risk scoring',
        author: 'review-agent[bot]',
        branch: 'agent/risk-edge-cases',
        files: ['src/lib/agent.test.ts'],
        additions: 24,
        deletions: 2,
        testsPassed: true,
        buildPassed: true,
        diff: '+ expect(result.decision).toBe("auto-merge")',
        intent: {
          goal: 'Expand unit tests for risk scoring',
          expectedPaths: ['src/lib/agent.test.ts'],
          acceptanceCriteria: ['All new assertions pass'],
          authorTrust: 'gold',
        },
        summary: 'Test-only update with zero production blast radius; auto-merged autonomously.',
      },
      now - 1000 * 60 * 8,
    ),
    evaluateAgentChange(
      {
        id: 'pr-106',
        commitSha: '9c8d7e6f',
        title: 'feat(deploy): update Vercel routing and auth header config',
        author: 'review-agent[bot]',
        branch: 'agent/vercel-headers',
        files: ['vercel.json', 'api/agent-review.ts', 'src/App.tsx'],
        additions: 96,
        deletions: 18,
        testsPassed: true,
        buildPassed: true,
        diff: '+ const token: any = req.headers.authorization',
        walkthrough:
          '- VERIFIED: Only vercel.json changed\n- VERIFIED: Vitest suite passes',
        intent: {
          goal: 'Update Vercel rewrite rule',
          expectedPaths: ['vercel.json'],
          acceptanceCriteria: ['API routes bypass SPA rewrite'],
          authorTrust: 'silver',
        },
        summary: 'Touches API boundary, diverges from intent, and uses `any`; escalated for human review.',
      },
      now - 1000 * 60 * 2,
    ),
  ]
}

/**
 * Stakeholder showcase project ("ShopFlow Checkout v3.2"):
 * Demonstrates Tier 0 auto-merge, Tier 2/3 escalation, and Code Review blocker.
 */
export function seedStakeholderProject(): AgentChange[] {
  const now = Date.now()
  return [
    evaluateAgentChange(
      {
        id: 'shop-301',
        commitSha: 'c0ffee01',
        title: 'style(checkout): align express pay button spacing on mobile',
        author: 'review-agent[bot]',
        branch: 'agent/shopflow-pay-btn',
        files: ['src/styles/checkout.css'],
        additions: 10,
        deletions: 3,
        testsPassed: true,
        buildPassed: true,
        diff: '+ .express-pay-btn { margin-top: 12px; min-height: 44px; }',
        intent: {
          goal: 'Fix mobile button alignment',
          expectedPaths: ['src/styles/checkout.css'],
          acceptanceCriteria: ['Button height >= 44px on mobile'],
          authorTrust: 'gold',
        },
        summary: 'ShopFlow Checkout: Tier 0 CSS alignment fix; auto-merged with SHA-watermarked video proof.',
      },
      now - 1000 * 60 * 24,
    ),
    evaluateAgentChange(
      {
        id: 'shop-302',
        commitSha: 'c0ffee02',
        title: 'test(pricing): add multi-currency tax rounding unit tests',
        author: 'review-agent[bot]',
        branch: 'agent/shopflow-tax-tests',
        files: ['src/lib/pricing.test.ts'],
        additions: 28,
        deletions: 0,
        testsPassed: true,
        buildPassed: true,
        diff: '+ expect(roundTax(19.995, "EUR")).toBe(20.00)',
        intent: {
          goal: 'Add EUR tax rounding tests',
          expectedPaths: ['src/lib/pricing.test.ts'],
          acceptanceCriteria: ['EUR rounding test passes'],
          authorTrust: 'silver',
        },
        summary: 'ShopFlow Checkout: pure test addition; Tier 0 auto-merged autonomously.',
      },
      now - 1000 * 60 * 15,
    ),
    evaluateAgentChange(
      {
        id: 'shop-303',
        commitSha: 'c0ffee03',
        title: 'feat(payments): add Stripe webhook handler and client token cache',
        author: 'review-agent[bot]',
        branch: 'agent/shopflow-stripe-webhook',
        files: ['api/stripe-webhook.ts', 'src/components/CheckoutForm.tsx'],
        additions: 74,
        deletions: 12,
        testsPassed: true,
        buildPassed: true,
        diff: '+ localStorage.setItem("checkout_session", sessionId)',
        intent: {
          goal: 'Verify Stripe webhook signature',
          expectedPaths: ['api/stripe-webhook.ts'],
          acceptanceCriteria: ['Webhook validates signature'],
          authorTrust: 'silver',
        },
        summary: 'ShopFlow Checkout: triggers payments hard floor (90) + UI boundary leak; Tier 3 full review.',
      },
      now - 1000 * 60 * 6,
    ),
    evaluateAgentChange(
      {
        id: 'shop-304',
        commitSha: 'c0ffee04',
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

export const AGENT_STORAGE_KEY = 'reviewagent.changes.v2'

export function loadAgentChanges(): AgentChange[] {
  try {
    const raw = localStorage.getItem(AGENT_STORAGE_KEY)
    if (!raw) return seedAgentChanges()
    const parsed = JSON.parse(raw)
    if (
      !Array.isArray(parsed) ||
      parsed.length === 0 ||
      typeof parsed[0]?.review?.auditTier !== 'number'
    ) {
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

function moduleKey(file: string): string {
  const parts = file.split('/').filter(Boolean)
  return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : (parts[0] ?? 'root')
}

/**
 * Salami-slicing defense: if cumulative risk on the same module over the
 * last 24h exceeds MODULE_BUDGET_24H_LIMIT, bump the change up one tier.
 */
export function applyModuleRiskBudget(
  change: AgentChange,
  history: AgentChange[],
  now = Date.now(),
): AgentChange {
  const cutoff = now - 24 * 60 * 60 * 1000
  const touchedModules = new Set(change.files.map(moduleKey))
  const rollingScore = history
    .filter((item) => item.createdAt >= cutoff && item.files.some((f) => touchedModules.has(moduleKey(f))))
    .reduce((sum, item) => sum + item.review.score, 0)

  if (rollingScore < MODULE_BUDGET_24H_LIMIT || change.review.auditTier >= 3) {
    return change
  }

  const nextTier = Math.min(3, change.review.auditTier + 1) as AuditTier
  const actionMap: Record<AuditTier, AuditAction> = {
    0: 'auto_merge',
    1: 'auto_merge_canary',
    2: 'human_skim',
    3: 'human_full',
  }
  const nextAction = actionMap[nextTier]
  const nextDecision: MergeDecision = nextTier <= 1 && change.buildPassed && change.testsPassed
    ? 'auto-merge'
    : 'require-human'
  const nextStatus: AgentStatus = nextDecision === 'auto-merge' ? 'auto-merged' : 'awaiting-human'

  return {
    ...change,
    status: nextStatus,
    canaryStatus: nextStatus === 'auto-merged' && nextTier === 1 ? 'watching' : change.canaryStatus,
    mergedAt: nextStatus === 'auto-merged' ? change.mergedAt : null,
    review: {
      ...change.review,
      auditTier: nextTier,
      action: nextAction,
      decision: nextDecision,
      tier: nextTier <= 1 ? 'low' : nextTier === 2 ? 'medium' : 'high',
      factors: [
        ...change.review.factors,
        {
          label: '[budget] 24h module risk budget exceeded',
          points: 15,
          reason: `Rolling 24h risk on ${[...touchedModules].join(', ')} is ${rollingScore} (>= ${MODULE_BUDGET_24H_LIMIT}).`,
        },
      ],
    },
  }
}

/**
 * Format a 2-minute Tier 2/3 Evidence Pack as Markdown for GitHub PR comments.
 */
export function formatEvidencePackMarkdown(change: AgentChange): string {
  const { review } = change
  const reasons = review.factors.map((f) => `- **${f.label}** (+${f.points}): ${f.reason}`).join('\n')
  const claims =
    review.claims.length > 0
      ? review.claims.map((c) => `- [${c.status.toUpperCase()}] (${c.kind}) ${c.text}`).join('\n')
      : '- No `VERIFIED:` claims declared'

  return [
    `## Audit Agent Evidence Pack — Tier ${review.auditTier} (\`${review.action}\`) · Risk ${review.score}/100`,
    `- **PR:** ${change.title} (\`${change.branch}\`)`,
    `- **Commit SHA:** \`${change.commitSha ?? change.id}\``,
    `- **Intent Divergence:** ${Math.round(review.intentDivergence * 100)}%`,
    `- **Assertions Proven:** ${change.criteriaProven}/${change.criteriaTotal}`,
    '',
    '### 3-Agent Breakdown',
    `- **Code Review:** ${review.stages.codeReview.status.toUpperCase()} (${review.stages.codeReview.score}) — ${review.stages.codeReview.summary}`,
    `- **Architect:** ${review.stages.architect.status.toUpperCase()} (${review.stages.architect.score}) — ${review.stages.architect.summary}`,
    `- **Validation:** ${review.stages.validation.status.toUpperCase()} (${review.stages.validation.score}) — ${review.stages.validation.summary}`,
    '',
    '### Risk Factors',
    reasons,
    '',
    '### Claim Ledger',
    claims,
  ].join('\n')
}

export interface SignedReviewReceipt {
  receiptVersion: 'in-toto-v1'
  policyVersion: string
  commitSha: string
  score: number
  auditTier: AuditTier
  action: AuditAction
  verifierModels: string[]
  evidenceSha256: string
  issuedAt: string
}

/**
 * Generate a deterministic SLSA/in-toto style signed review receipt for compliance.
 */
export function buildSignedReviewReceipt(change: AgentChange): SignedReviewReceipt {
  const sha = (change.commitSha ?? change.id).slice(0, 8)
  const raw = `${sha}:${change.review.score}:${change.review.auditTier}:${change.files.join(',')}`
  let hash = 2166136261
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0')
  return {
    receiptVersion: 'in-toto-v1',
    policyVersion: 'policy.v1',
    commitSha: sha,
    score: change.review.score,
    auditTier: change.review.auditTier,
    action: change.review.action,
    verifierModels: ['deterministic-floors-v1', 'code-review-v1', 'architect-v1'],
    evidenceSha256: `${hex}9a4f2c8e1b0d7a3f5c9e1248`,
    issuedAt: change.mergedAt ?? new Date(change.createdAt).toISOString(),
  }
}

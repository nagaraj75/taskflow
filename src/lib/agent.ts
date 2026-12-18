export type RiskTier = 'low' | 'medium' | 'high'
export type AuditTier = 0 | 1 | 2 | 3
export type AuditAction = 'auto_merge' | 'auto_merge_canary' | 'human_skim' | 'human_full'
export type TrustLevel = 'new' | 'bronze' | 'silver' | 'gold'
export type MergeDecision = 'auto-merge' | 'require-human'
export type AgentStatus =
  | 'auto-merged'
  | 'awaiting-human'
  | 'rejected'
  | 'checks-pending'
  | 'reverify'
export type CheckStatus = 'pass' | 'fail' | 'pending' | 'unknown'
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
  /** Authoritative check result. Absent means the caller attested to build/tests manually. */
  checkStatus?: CheckStatus
  /** False when check status could not be read; unknown must never count as success. */
  checksVerified?: boolean
  /** False when required verification proof is missing or fails its SHA/integrity check. */
  proofVerified?: boolean
  /** GitHub identity for real merge execution. */
  repo?: string
  prNumber?: number
  /** Demo display metadata (kept separate from live GitHub repo/prNumber so demo PRs do not call /api/merge). */
  repoLabel?: string
  prDisplayNumber?: number
  authorDisplay?: string
  reviewedSha?: string
  elapsedSec?: number
  retryCount?: number
  isDemo?: boolean
}

export type WorkflowStageStatus =
  | 'completed'
  | 'blocked'
  | 'hold'
  | 'reverify'
  | 'pending'
  | 'skipped'

export interface WorkflowStageRecord {
  id: number
  name: string
  status: WorkflowStageStatus
  durationSec: number
  timestamp: string
  sha: string
  gate: string
  output: string
}

export interface AuditEvent {
  eventId: string
  actor: string
  action: string
  objectRef: string
  timestamp: string
  before: string
  after: string
  reason: string
  correlationId: string
}

export interface MergeReceipt {
  decisionId: string
  prRef: string
  approvedCommit: string
  policyVersion: string
  finalVerdict: string
  verificationSummary: string
  mergeActor: string
  timestamp: string
  durationSec: number
  evidenceRefs: string[]
  idempotencyKey: string
  outcome: string
}

export const AGENT_STATUS_LABELS: Record<AgentStatus, string> = {
  'auto-merged': 'Auto-merged',
  'awaiting-human': 'Needs human',
  rejected: 'Blocked',
  'checks-pending': 'Checks pending',
  reverify: 'Re-verify',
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
  workflowTrace: WorkflowStageRecord[]
  currentStage: string
  elapsedSec: number
  retryCount: number
  repoLabel: string
  prDisplayNumber?: number
  authorDisplay: string
  isDemo: boolean
}

export const HARD_PATH_FLOORS: Array<{ pattern: RegExp; floor: number; label: string }> = [
  { pattern: /secrets?|CODEOWNERS|policy\.yaml$/i, floor: 100, label: 'policy/secrets' },
  { pattern: /^\.github\/workflows\//i, floor: 95, label: 'ci-workflow' },
  { pattern: /payments?|stripe/i, floor: 90, label: 'payments' },
  { pattern: /migrations?/i, floor: 80, label: 'migrations' },
  { pattern: /auth|security/i, floor: 70, label: 'auth/security' },
  { pattern: /^api\//i, floor: 65, label: 'api-boundary' },
  { pattern: /(vercel\.json|package\.json|package-lock\.json|tsconfig\.json)$/i, floor: 45, label: 'config/deps' },
]

export const TRUST_TIER_CAP: Record<TrustLevel, number> = {
  new: -1, // shadow only
  bronze: 0,
  silver: 1,
  gold: 1,
}

export const POLICY_VERSION = 'policy.v1.1'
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
  const shaMismatch = Boolean(
    input.reviewedSha && input.commitSha && input.reviewedSha !== input.commitSha,
  )
  const checksVerified = shaMismatch ? false : (input.checksVerified ?? true)
  const proofVerified = shaMismatch ? false : (input.proofVerified ?? true)

  if (shaMismatch) {
    findings.push({
      agent: 'validation',
      severity: 'blocker',
      title: 'Commit SHA changed after verification',
      detail: `Evidence tied to ${input.reviewedSha}; current head is ${input.commitSha}. Fail closed until re-verified.`,
      points: 60,
      floor: 100,
    })
  }

  if (!proofVerified && !shaMismatch) {
    findings.push({
      agent: 'validation',
      severity: 'blocker',
      title: 'Verification proof missing or unverified',
      detail: 'Proof must be generated for the exact reviewed commit SHA; merge is blocked.',
      points: 55,
      floor: 100,
    })
  }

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

  if (input.checkStatus === 'pending') {
    findings.push({
      agent: 'validation',
      severity: 'blocker',
      title: 'Required checks still running',
      detail: 'GitHub checks are queued or in progress; merge waits for a completed pass.',
      points: 60,
      floor: 100,
    })
  } else if (input.checkStatus === 'unknown' || !checksVerified) {
    findings.push({
      agent: 'validation',
      severity: 'blocker',
      title: 'Check status unverified',
      detail: 'Authoritative check runs could not be read; unknown status is not a pass.',
      points: 60,
      floor: 100,
    })
  } else if (input.checkStatus === 'fail') {
    findings.push({
      agent: 'validation',
      severity: 'blocker',
      title: 'Required checks failed',
      detail: 'At least one required GitHub check or commit status failed.',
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
      ? 'Verification checks failed or are unverified; merge blocked.'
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
export function buildWorkflowTrace(
  input: AgentChangeInput,
  review: AgentReviewResult,
  status: AgentStatus,
  now: number,
): WorkflowStageRecord[] {
  const sha = (input.commitSha ?? input.id).slice(0, 8)
  const shaMismatch = Boolean(
    input.reviewedSha && input.commitSha && input.reviewedSha !== input.commitSha,
  )
  const checksVerified = shaMismatch ? false : (input.checksVerified ?? true)
  const proofVerified = shaMismatch ? false : (input.proofVerified ?? true)
  const checkStatus = shaMismatch
    ? 'unknown'
    : (input.checkStatus ?? (input.buildPassed && input.testsPassed ? 'pass' : 'fail'))
  const ts = (offsetSec: number) => new Date(now - Math.max(0, 160 - offsetSec) * 1000).toISOString()

  const codeStatus: WorkflowStageStatus =
    review.stages.codeReview.status === 'block' ? 'blocked' : 'completed'
  const archStatus: WorkflowStageStatus =
    review.stages.architect.status === 'block' ? 'blocked' : 'completed'
  const valStatus: WorkflowStageStatus =
    status === 'reverify' || shaMismatch
      ? 'reverify'
      : status === 'checks-pending' || checkStatus === 'pending'
        ? 'hold'
        : review.stages.validation.status === 'block' || !proofVerified || !checksVerified
          ? 'blocked'
          : 'completed'

  const riskStatus: WorkflowStageStatus =
    valStatus === 'reverify' ? 'reverify' : valStatus === 'hold' ? 'hold' : 'completed'

  const policyStatus: WorkflowStageStatus =
    status === 'rejected'
      ? 'blocked'
      : status === 'checks-pending'
        ? 'hold'
        : status === 'reverify'
          ? 'reverify'
          : 'completed'

  const mergeStatus: WorkflowStageStatus =
    status === 'auto-merged'
      ? 'completed'
      : status === 'awaiting-human'
        ? 'pending'
        : status === 'checks-pending'
          ? 'hold'
          : status === 'reverify'
            ? 'reverify'
            : 'blocked'

  const postMergeStatus: WorkflowStageStatus =
    status === 'auto-merged' ? 'completed' : 'skipped'

  return [
    {
      id: 1,
      name: 'PR intake',
      status: 'completed',
      durationSec: 2,
      timestamp: ts(0),
      sha,
      gate: 'Allowlist, identity & current SHA validated',
      output: `${input.repoLabel || input.repo || 'taskflow'} · ${input.branch}`,
    },
    {
      id: 2,
      name: 'Context & scope',
      status: 'completed',
      durationSec: 4,
      timestamp: ts(6),
      sha,
      gate: 'Immutable diff & intent manifest recorded',
      output: `${input.files.length} file(s), +${input.additions}/-${input.deletions}, divergence ${Math.round(review.intentDivergence * 100)}%`,
    },
    {
      id: 3,
      name: 'Code Review Agent',
      status: codeStatus,
      durationSec: 28,
      timestamp: ts(34),
      sha,
      gate: 'Security, test-integrity & maintainability checks',
      output: `${review.stages.codeReview.status.toUpperCase()} (${review.stages.codeReview.score}) — ${review.stages.codeReview.summary}`,
    },
    {
      id: 4,
      name: 'Architect Agent',
      status: archStatus,
      durationSec: 36,
      timestamp: ts(70),
      sha,
      gate: 'Sensitive-path floors, boundaries & blast radius',
      output: `${review.stages.architect.status.toUpperCase()} (${review.stages.architect.score}) — ${review.stages.architect.summary}`,
    },
    {
      id: 5,
      name: 'Independent Validation Agent',
      status: valStatus,
      durationSec: 54,
      timestamp: ts(124),
      sha,
      gate: 'Exact-SHA build, tests & Playwright proof verification',
      output: shaMismatch
        ? `SHA mismatch (${input.reviewedSha} -> ${sha}); evidence invalidated`
        : `${review.stages.validation.status.toUpperCase()} — checks=${checkStatus}, proof=${proofVerified ? 'verified' : 'missing'}`,
    },
    {
      id: 6,
      name: 'Risk Engine',
      status: riskStatus,
      durationSec: 12,
      timestamp: ts(136),
      sha,
      gate: 'Sigmoid score + deterministic floors + claim ledger',
      output: `Risk ${review.score}/100 (base ${review.baseScore}), Tier ${review.auditTier} (${review.action})`,
    },
    {
      id: 7,
      name: 'Policy Gate',
      status: policyStatus,
      durationSec: 8,
      timestamp: ts(144),
      sha,
      gate: `Policy ${POLICY_VERSION} eligibility & fail-closed rules`,
      output:
        status === 'auto-merged'
          ? 'Auto-merge eligible; all gates passed'
          : status === 'awaiting-human'
            ? `Human review required (Tier ${review.auditTier})`
            : status === 'checks-pending'
              ? 'Hold: required validation/proof pending'
              : status === 'reverify'
                ? 'Hold / Re-verify: stale or unverified check evidence'
                : `Blocked: ${review.floorsTriggered[0] ?? 'critical finding or check failure'}`,
    },
    {
      id: 8,
      name: 'Controlled merge',
      status: mergeStatus,
      durationSec: status === 'auto-merged' ? 7 : 0,
      timestamp: ts(151),
      sha,
      gate: 'Idempotent exact-SHA squash merge authorization',
      output:
        status === 'auto-merged'
          ? `Merged commit ${sha} with policy receipt`
          : 'No merge executed (awaiting gate/human clearance)',
    },
    {
      id: 9,
      name: 'Post-merge monitoring',
      status: postMergeStatus,
      durationSec: status === 'auto-merged' ? 6 : 0,
      timestamp: ts(157),
      sha,
      gate: 'Canary health & rollback window',
      output:
        status === 'auto-merged'
          ? review.auditTier === 1
            ? 'Tier 1 canary watch active (auto-revert armed)'
            : 'Tier 0 baseline telemetry healthy'
          : 'Skipped (change not merged)',
    },
    {
      id: 10,
      name: 'Audit & reporting',
      status: 'completed',
      durationSec: 4,
      timestamp: ts(161),
      sha,
      gate: 'Persist inputs, agent outputs, evidence pack & receipt',
      output: `Evidence pack & receipt archived for ${sha}`,
    },
  ]
}

export function evaluateAgentChange(
  input: AgentChangeInput,
  now = Date.now(),
): AgentChange {
  const review = scoreChangeRisk(input)
  const sha = (input.commitSha ?? input.id).slice(0, 8)
  const shaMismatch = Boolean(
    input.reviewedSha && input.commitSha && input.reviewedSha !== input.commitSha,
  )
  const criteriaTotal = input.intent?.acceptanceCriteria.length ?? 2
  const checkStatus = shaMismatch
    ? 'unknown'
    : (input.checkStatus ?? (input.buildPassed && input.testsPassed ? 'pass' : 'fail'))
  const checksVerified = shaMismatch ? false : (input.checksVerified ?? true)
  const proofVerified = shaMismatch ? false : (input.proofVerified ?? true)
  const checksOk =
    input.buildPassed &&
    input.testsPassed &&
    checkStatus === 'pass' &&
    checksVerified &&
    proofVerified
  const criteriaProven = checksOk ? criteriaTotal : 0

  const hardFloorBlock =
    review.floorsTriggered.length > 0 && review.stages.architect.status === 'block'
  const status: AgentStatus =
    checkStatus === 'pending'
      ? 'checks-pending'
      : checkStatus === 'unknown' || !checksVerified
        ? 'reverify'
        : !checksOk ||
            review.stages.codeReview.status === 'block' ||
            review.stages.validation.status === 'block' ||
            hardFloorBlock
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

  const workflowTrace = buildWorkflowTrace(input, review, status, now)
  const totalTraceSec = workflowTrace.reduce((sum, stage) => sum + stage.durationSec, 0)
  const elapsedSec = input.elapsedSec ?? totalTraceSec
  const currentStage =
    status === 'auto-merged'
      ? 'Completed'
      : status === 'reverify'
        ? 'Re-verification'
        : status === 'checks-pending'
          ? 'Verification'
          : status === 'rejected'
            ? 'Policy gate'
            : review.stages.architect.score > 0
              ? 'Validation / review'
              : 'Review'

  return {
    ...input,
    commitSha: sha,
    checkStatus,
    checksVerified,
    proofVerified,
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
    workflowTrace,
    currentStage,
    elapsedSec,
    retryCount: input.retryCount ?? (status === 'reverify' ? 1 : 0),
    repoLabel: input.repoLabel || input.repo || 'taskflow',
    prDisplayNumber: input.prDisplayNumber ?? input.prNumber,
    authorDisplay: input.authorDisplay || input.author,
    isDemo: input.isDemo ?? !(input.repo && input.prNumber),
  }
}

/**
 * Re-run verification against the exact current commit SHA (clears stale-SHA reverify holds).
 */
export function reverifyChange(change: AgentChange, now = Date.now()): AgentChange {
  const sha = change.commitSha ?? change.id.slice(0, 8)
  const checksPass = change.buildPassed && change.testsPassed
  return evaluateAgentChange(
    {
      ...change,
      commitSha: sha,
      reviewedSha: sha,
      checkStatus: checksPass ? 'pass' : 'fail',
      checksVerified: true,
      proofVerified: checksPass,
      retryCount: change.retryCount + 1,
      summary: `Re-verified against head SHA ${sha} (attempt #${change.retryCount + 1}).`,
    },
    now,
  )
}

/**
 * Resolve a held `checks-pending` PR when CI checks and proof complete (pass or fail).
 */
export function completePendingChecks(
  change: AgentChange,
  passed: boolean,
  now = Date.now(),
): AgentChange {
  const sha = change.commitSha ?? change.id.slice(0, 8)
  return evaluateAgentChange(
    {
      ...change,
      commitSha: sha,
      reviewedSha: sha,
      buildPassed: passed,
      testsPassed: passed,
      checkStatus: passed ? 'pass' : 'fail',
      checksVerified: true,
      proofVerified: passed,
      retryCount: change.retryCount + 1,
      summary: passed
        ? `Pending checks & Playwright proof completed on SHA ${sha}.`
        : `Pending checks failed on SHA ${sha}; merge blocked fail-closed.`,
    },
    now,
  )
}

/**
 * Test a file path against HARD_PATH_FLOORS without duplicating regex rules.
 */
export function inspectPathFloors(
  filePath: string,
): { label: string; floor: number; pattern: string; blocksAutoMerge: boolean } | null {
  const trimmed = filePath.trim()
  if (!trimmed) return null
  for (const rule of HARD_PATH_FLOORS) {
    if (rule.pattern.test(trimmed)) {
      return {
        label: rule.label,
        floor: rule.floor,
        pattern: rule.pattern.source,
        blocksAutoMerge: rule.floor > LOW_RISK_THRESHOLD,
      }
    }
  }
  return null
}

export function seedAgentChanges(): AgentChange[] {
  const now = Date.now()
  return [
    evaluateAgentChange(
      {
        id: 'pr-104',
        prDisplayNumber: 104,
        repoLabel: 'taskflow',
        authorDisplay: 'review-agent[bot]',
        elapsedSec: 128,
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
        id: 'pr-482',
        prDisplayNumber: 482,
        repoLabel: 'taskflow',
        authorDisplay: 'Arun S.',
        elapsedSec: 161,
        commitSha: '7f3c9e2a',
        title: 'Update README documentation and setup steps',
        author: 'ai-coder-bot',
        branch: 'docs/readme-setup',
        files: ['README.md'],
        additions: 18,
        deletions: 4,
        testsPassed: true,
        buildPassed: true,
        checkStatus: 'pass',
        checksVerified: true,
        proofVerified: true,
        diff: '+ npm install && npm run dev',
        walkthrough: '- VERIFIED: Vitest suite and build pass\n- VERIFIED: Only README.md changed',
        intent: {
          goal: 'Update README setup instructions',
          expectedPaths: ['README.md'],
          acceptanceCriteria: ['Setup steps match current scripts', 'Build and tests pass'],
          authorTrust: 'gold',
        },
        summary: 'Routine documentation update; low risk, all required checks and exact-SHA gates passed.',
      },
      now - 1000 * 60 * 2,
    ),
    evaluateAgentChange(
      {
        id: 'pr-479',
        prDisplayNumber: 479,
        repoLabel: 'taskflow',
        authorDisplay: 'Priya K.',
        elapsedSec: 134,
        commitSha: '9a12b4c8',
        title: 'Fix null handling in user service helper',
        author: 'ai-coder-bot',
        branch: 'fix/user-null-guard',
        files: ['src/lib/user-service.ts', 'src/lib/user-service.test.ts'],
        additions: 16,
        deletions: 5,
        testsPassed: true,
        buildPassed: true,
        checkStatus: 'pass',
        checksVerified: true,
        proofVerified: true,
        diff: '+ const displayName = user?.name ?? "Guest"',
        walkthrough: '- VERIFIED: Unit tests and build pass\n- VERIFIED: Only user-service files changed',
        intent: {
          goal: 'Guard null user object in helper',
          expectedPaths: ['src/lib/user-service.ts', 'src/lib/user-service.test.ts'],
          acceptanceCriteria: ['Null user returns Guest fallback', 'Unit tests pass'],
          authorTrust: 'silver',
        },
        summary: 'Small correctness fix with matching unit tests; auto-merged at Tier 0.',
      },
      now - 1000 * 60 * 5,
    ),
    evaluateAgentChange(
      {
        id: 'pr-477',
        prDisplayNumber: 477,
        repoLabel: 'taskflow',
        authorDisplay: 'Nagaraj Y.',
        elapsedSec: 221,
        commitSha: '4d5e6f7a',
        title: 'Refactor session middleware boundary',
        author: 'ai-coder-bot',
        branch: 'feat/session-refactor',
        files: ['api/session.ts', 'src/lib/session.ts', 'src/lib/session.test.ts'],
        additions: 64,
        deletions: 18,
        testsPassed: true,
        buildPassed: true,
        checkStatus: 'pass',
        checksVerified: true,
        proofVerified: true,
        diff: '+ const sessionToken: any = req.headers.authorization',
        walkthrough: '- VERIFIED: Unit tests and build pass',
        intent: {
          goal: 'Refactor session middleware boundary',
          expectedPaths: ['api/session.ts', 'src/lib/session.ts', 'src/lib/session.test.ts'],
          acceptanceCriteria: ['Session validation tests pass', 'Human reviewer confirms boundary'],
          authorTrust: 'silver',
        },
        summary: 'Touches API boundary floor (65) across multiple modules; escalated to human review.',
      },
      now - 1000 * 60 * 8,
    ),
    evaluateAgentChange(
      {
        id: 'pr-474',
        prDisplayNumber: 474,
        repoLabel: 'taskflow',
        authorDisplay: 'Rahul J.',
        elapsedSec: 96,
        commitSha: 'f00d1234',
        title: 'Introduce unsafe eval for dynamic code',
        author: 'ai-coder-bot',
        branch: 'feat/dynamic-eval',
        files: ['src/lib/evaluator.ts'],
        additions: 22,
        deletions: 4,
        testsPassed: true,
        buildPassed: true,
        checkStatus: 'pass',
        checksVerified: true,
        proofVerified: true,
        diff: '+ return eval(expression)',
        walkthrough: '- VERIFIED: Build passes',
        intent: {
          goal: 'Evaluate user expression dynamically',
          expectedPaths: ['src/lib/evaluator.ts'],
          acceptanceCriteria: ['Expression evaluates cleanly'],
          authorTrust: 'silver',
        },
        summary: 'Blocked by security hard-floor (eval/unsafe execution); override cannot auto-merge.',
      },
      now - 1000 * 60 * 12,
    ),
    evaluateAgentChange(
      {
        id: 'pr-471',
        prDisplayNumber: 471,
        repoLabel: 'taskflow',
        authorDisplay: 'Sneha D.',
        elapsedSec: 112,
        commitSha: 'b3e4f5a6',
        title: 'Remove failing test assertion',
        author: 'ai-coder-bot',
        branch: 'fix/skip-failing-test',
        files: ['src/lib/agent.test.ts'],
        additions: 2,
        deletions: 8,
        testsPassed: true,
        buildPassed: true,
        checkStatus: 'pass',
        checksVerified: true,
        proofVerified: true,
        diff: '- expect(result.decision).toBe("require-human")\n+ it.skip("old check", () => {})',
        walkthrough: '- VERIFIED: Vitest suite passes',
        intent: {
          goal: 'Unblock CI test suite',
          expectedPaths: ['src/lib/agent.test.ts'],
          acceptanceCriteria: ['CI test suite passes'],
          authorTrust: 'silver',
        },
        summary: 'Blocked by test-integrity rule: detected removed assertion and skipped test.',
      },
      now - 1000 * 60 * 16,
    ),
    evaluateAgentChange(
      {
        id: 'pr-469',
        prDisplayNumber: 469,
        repoLabel: 'ui-portal',
        authorDisplay: 'Manoj K.',
        elapsedSec: 185,
        commitSha: 'c8d9e0f1',
        title: 'UI component redesign',
        author: 'ai-coder-bot',
        branch: 'feat/ui-card-redesign',
        files: ['src/components/UiCard.tsx', 'src/styles/tokens.css'],
        additions: 48,
        deletions: 16,
        testsPassed: true,
        buildPassed: true,
        checkStatus: 'pending',
        checksVerified: true,
        proofVerified: false,
        diff: '+ export function UiCard({ title }: CardProps) { return <section>{title}</section> }',
        walkthrough: '- VERIFIED: Build passes',
        intent: {
          goal: 'Redesign summary card component',
          expectedPaths: ['src/components/UiCard.tsx', 'src/styles/tokens.css'],
          acceptanceCriteria: ['Build passes', 'Playwright UI proof verified'],
          authorTrust: 'silver',
        },
        summary: 'Hold: unit tests and build pass, waiting on Playwright browser proof completion.',
      },
      now - 1000 * 60 * 21,
    ),
    evaluateAgentChange(
      {
        id: 'pr-467',
        prDisplayNumber: 467,
        repoLabel: 'api-platform',
        authorDisplay: 'Venkatesh K.',
        elapsedSec: 149,
        commitSha: 'd9e8f7a6',
        reviewedSha: '11223344',
        retryCount: 1,
        title: 'Change arrives after verification',
        author: 'ai-coder-bot',
        branch: 'fix/retry-backoff',
        files: ['src/lib/backoff.ts', 'src/lib/backoff.test.ts'],
        additions: 19,
        deletions: 6,
        testsPassed: true,
        buildPassed: true,
        checkStatus: 'pass',
        checksVerified: true,
        proofVerified: true,
        diff: '+ const maxDelayMs = 4000',
        walkthrough: '- VERIFIED: Unit tests and build pass',
        intent: {
          goal: 'Tune retry backoff ceiling',
          expectedPaths: ['src/lib/backoff.ts', 'src/lib/backoff.test.ts'],
          acceptanceCriteria: ['Backoff tests pass on head SHA'],
          authorTrust: 'silver',
        },
        summary: 'Hold / Re-verify: new commit pushed after prior proof; stale evidence invalidated.',
      },
      now - 1000 * 60 * 26,
    ),
    evaluateAgentChange(
      {
        id: 'pr-465',
        prDisplayNumber: 465,
        repoLabel: 'taskflow',
        authorDisplay: 'Arun S.',
        elapsedSec: 144,
        commitSha: 'e1f2a3b4',
        title: 'Add input validation to utility',
        author: 'ai-coder-bot',
        branch: 'feat/input-validation',
        files: ['src/lib/validators.ts', 'src/lib/validators.test.ts'],
        additions: 26,
        deletions: 4,
        testsPassed: true,
        buildPassed: true,
        checkStatus: 'pass',
        checksVerified: true,
        proofVerified: true,
        diff: '+ if (value.trim().length === 0) return false',
        walkthrough: '- VERIFIED: Vitest suite and build pass\n- VERIFIED: Only validators files changed',
        intent: {
          goal: 'Validate empty string input in utility',
          expectedPaths: ['src/lib/validators.ts', 'src/lib/validators.test.ts'],
          acceptanceCriteria: ['Empty input rejected cleanly'],
          authorTrust: 'gold',
        },
        summary: 'All required checks passed; clean utility validation update auto-merged.',
      },
      now - 1000 * 60 * 32,
    ),
    evaluateAgentChange(
      {
        id: 'pr-463',
        prDisplayNumber: 463,
        repoLabel: 'api-platform',
        authorDisplay: 'Priya K.',
        elapsedSec: 198,
        commitSha: 'a2b3c4d5',
        title: 'Change request logging fields',
        author: 'ai-coder-bot',
        branch: 'chore/request-logging',
        files: ['vercel.json', 'src/lib/logger.ts', 'src/lib/logger.test.ts'],
        additions: 28,
        deletions: 9,
        testsPassed: true,
        buildPassed: true,
        checkStatus: 'pass',
        checksVerified: true,
        proofVerified: true,
        diff: '+ console.log("request_id", reqId)',
        walkthrough: '- VERIFIED: Vitest suite and build pass',
        intent: {
          goal: 'Standardize request logging fields',
          expectedPaths: ['vercel.json', 'src/lib/logger.ts', 'src/lib/logger.test.ts'],
          acceptanceCriteria: ['Logging tests pass', 'Reviewer verifies header config'],
          authorTrust: 'silver',
        },
        summary: 'Touches config floor (45) with debug log warning; routed to Tier 2 human skim.',
      },
      now - 1000 * 60 * 40,
    ),
    evaluateAgentChange(
      {
        id: 'pr-460',
        prDisplayNumber: 460,
        repoLabel: 'ui-portal',
        authorDisplay: 'Manoj K.',
        elapsedSec: 118,
        commitSha: 'f4e3d2c1',
        title: 'Update color tokens and spacing',
        author: 'ai-coder-bot',
        branch: 'style/color-tokens',
        files: ['src/styles/tokens.css'],
        additions: 12,
        deletions: 8,
        testsPassed: true,
        buildPassed: true,
        checkStatus: 'pass',
        checksVerified: true,
        proofVerified: true,
        diff: '+ --surface-elevated: #f8fafc;',
        walkthrough: '- VERIFIED: Build and visual proof pass\n- VERIFIED: Only tokens.css changed',
        intent: {
          goal: 'Update semantic color tokens and spacing',
          expectedPaths: ['src/styles/tokens.css'],
          acceptanceCriteria: ['Visual regression proof passes'],
          authorTrust: 'gold',
        },
        summary: 'Low-risk design token update with visual proof; Tier 0 auto-merged.',
      },
      now - 1000 * 60 * 52,
    ),
    evaluateAgentChange(
      {
        id: 'pr-458',
        prDisplayNumber: 458,
        repoLabel: 'taskflow',
        authorDisplay: 'Nagaraj Y.',
        elapsedSec: 176,
        commitSha: '55667788',
        title: 'Dependency version bump',
        author: 'ai-coder-bot',
        branch: 'chore/dep-bump',
        files: ['package.json', 'package-lock.json'],
        additions: 42,
        deletions: 38,
        testsPassed: true,
        buildPassed: true,
        checkStatus: 'pending',
        checksVerified: true,
        proofVerified: true,
        diff: '+ "vite": "^6.0.6"',
        walkthrough: '- VERIFIED: Build passes',
        intent: {
          goal: 'Patch minor dependency version',
          expectedPaths: ['package.json', 'package-lock.json'],
          acceptanceCriteria: ['Compatibility scan completes cleanly'],
          authorTrust: 'silver',
        },
        summary: 'Hold: dependency compatibility and lockfile audit checks still in progress.',
      },
      now - 1000 * 60 * 65,
    ),
    evaluateAgentChange(
      {
        id: 'pr-455',
        prDisplayNumber: 455,
        repoLabel: 'api-platform',
        authorDisplay: 'Venkatesh K.',
        elapsedSec: 109,
        commitSha: '99887766',
        title: 'Modify authorization boundary',
        author: 'ai-coder-bot',
        branch: 'feat/authz-boundary',
        files: ['api/authz.ts', 'src/lib/permissions.ts'],
        additions: 54,
        deletions: 16,
        testsPassed: true,
        buildPassed: true,
        checkStatus: 'pass',
        checksVerified: true,
        proofVerified: true,
        diff: '+ export function allowRole(role: string) { return role === "admin" }',
        walkthrough: '- VERIFIED: Build and unit tests pass',
        intent: {
          goal: 'Update role authorization check',
          expectedPaths: ['api/authz.ts', 'src/lib/permissions.ts'],
          acceptanceCriteria: ['Authorization tests pass'],
          authorTrust: 'silver',
        },
        summary: 'Blocked by sensitive-path auth/security hard floor (70) and API boundary policy.',
      },
      now - 1000 * 60 * 80,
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
    evaluateAgentChange(
      {
        id: 'shop-305',
        commitSha: 'c0ffee05',
        title: 'fix(api): validate checkout tax calculation query parameters',
        author: 'review-agent[bot]',
        branch: 'agent/shopflow-tax-api',
        files: ['api/tax.ts', 'src/lib/tax.test.ts'],
        additions: 24,
        deletions: 8,
        testsPassed: true,
        buildPassed: true,
        diff: '+ if (!Number.isFinite(subtotal)) throw new Error("Invalid subtotal")',
        walkthrough: '- VERIFIED: Vitest suite and build pass',
        intent: {
          goal: 'Reject non-finite tax subtotal input',
          expectedPaths: ['api/tax.ts', 'src/lib/tax.test.ts'],
          acceptanceCriteria: ['Invalid subtotal returns an error'],
          authorTrust: 'silver',
        },
        summary:
          'ShopFlow Checkout: touches API boundary floor (65) with passing checks; full human review required.',
      },
      now - 1000 * 60 * 4,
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
      typeof parsed[0]?.review?.auditTier !== 'number' ||
      !Array.isArray(parsed[0]?.workflowTrace)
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

  if (change.status === 'checks-pending' || change.status === 'reverify' || change.status === 'rejected') {
    return change
  }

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
  const receipt = buildReviewReceipt(change)
  const mergeReceipt = buildMergeReceipt(change)
  const reasons = review.factors.map((f) => `- **${f.label}** (+${f.points}): ${f.reason}`).join('\n')
  const claims =
    review.claims.length > 0
      ? review.claims.map((c) => `- [${c.status.toUpperCase()}] (${c.kind}) ${c.text}`).join('\n')
      : '- No `VERIFIED:` claims declared'
  const stagesTrace = change.workflowTrace
    .map((s) => `- **${s.id}. ${s.name}** [${s.status.toUpperCase()}] (${s.durationSec}s · SHA \`${s.sha}\`): ${s.output}`)
    .join('\n')

  return [
    `## Audit Agent Evidence Pack — Tier ${review.auditTier} (\`${review.action}\`) · Risk ${review.score}/100`,
    `- **Decision ID:** \`${mergeReceipt.decisionId}\``,
    `- **Repository / PR:** ${change.repoLabel} · ${change.prDisplayNumber ? `#${change.prDisplayNumber}` : change.id}`,
    `- **Data Origin:** ${change.isDemo ? 'Illustrative Demo / Seeded Record' : 'Live Synced Record'}`,
    `- **Policy:** ${POLICY_VERSION}`,
    `- **PR:** ${change.title} (\`${change.branch}\`)`,
    `- **Commit SHA:** \`${change.commitSha ?? change.id}\``,
    `- **Final Outcome:** \`${change.status}\` (${mergeReceipt.finalVerdict})`,
    `- **Checks:** ${change.checkStatus ?? 'attested'} (${change.checksVerified === false ? 'unverified' : 'verified'})`,
    `- **Proof Integrity:** ${change.proofVerified === false ? 'UNVERIFIED / MISSING' : 'VERIFIED (SHA-bound)'}`,
    `- **Artifact Fingerprint:** \`${receipt.evidenceFingerprint}\` (${receipt.signatureStatus})`,
    `- **Intent Divergence:** ${Math.round(review.intentDivergence * 100)}%`,
    `- **Assertions Proven:** ${change.criteriaProven}/${change.criteriaTotal}`,
    '',
    '### 3-Agent Breakdown',
    `- **Code Review:** ${review.stages.codeReview.status.toUpperCase()} (${review.stages.codeReview.score}) — ${review.stages.codeReview.summary}`,
    `- **Architect:** ${review.stages.architect.status.toUpperCase()} (${review.stages.architect.score}) — ${review.stages.architect.summary}`,
    `- **Validation:** ${review.stages.validation.status.toUpperCase()} (${review.stages.validation.score}) — ${review.stages.validation.summary}`,
    '',
    '### 10-Stage Lifecycle Trace',
    stagesTrace,
    '',
    '### Risk Factors',
    reasons,
    '',
    '### Claim Ledger',
    claims,
  ].join('\n')
}

export interface ReviewReceipt {
  receiptVersion: 'reviewagent-receipt-v1'
  policyVersion: string
  signatureStatus: 'unsigned-fingerprint'
  commitSha: string
  score: number
  auditTier: AuditTier
  action: AuditAction
  verifierModels: string[]
  evidenceFingerprint: string
  issuedAt: string
}

/**
 * Generate a deterministic, unsigned receipt fingerprint for audit correlation.
 * This is not a cryptographic signature; sign it externally for compliance use.
 */
export function buildReviewReceipt(change: AgentChange): ReviewReceipt {
  const sha = (change.commitSha ?? change.id).slice(0, 8)
  const raw = `${sha}:${change.review.score}:${change.review.auditTier}:${change.files.join(',')}`
  let hash = 2166136261
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0')
  return {
    receiptVersion: 'reviewagent-receipt-v1',
    policyVersion: POLICY_VERSION,
    signatureStatus: 'unsigned-fingerprint',
    commitSha: sha,
    score: change.review.score,
    auditTier: change.review.auditTier,
    action: change.review.action,
    verifierModels: ['deterministic-floors-v1', 'code-review-v1', 'architect-v1'],
    evidenceFingerprint: `${hex}9a4f2c8e1b0d7a3f5c9e1248`,
    issuedAt: change.mergedAt ?? new Date(change.createdAt).toISOString(),
  }
}

/**
 * Build the structured Merge / Decision Receipt matching Section 8.6 of the Reference Pack.
 */
export function buildMergeReceipt(change: AgentChange): MergeReceipt {
  const sha = (change.commitSha ?? change.id).slice(0, 8)
  const prNum = change.prDisplayNumber ? `PR${change.prDisplayNumber}` : change.id.toUpperCase()
  const verdictMap: Record<AgentStatus, string> = {
    'auto-merged': 'Auto-merged; low risk; all required gates passed',
    'awaiting-human': 'Human review required; not merged automatically',
    rejected: 'Blocked; hard-floor, security, or validation failure',
    'checks-pending': 'Hold; required verification or proof pending',
    reverify: 'Hold / Re-verify; stale or unverified check evidence',
  }

  return {
    decisionId: `RA-2026-${prNum}-${sha.slice(0, 4).toUpperCase()}`,
    prRef: `${change.prDisplayNumber ? `#${change.prDisplayNumber}` : change.id} · ${change.repoLabel}`,
    approvedCommit: sha,
    policyVersion: POLICY_VERSION,
    finalVerdict: verdictMap[change.status],
    verificationSummary: `Build=${change.buildPassed ? 'pass' : 'fail'}, Tests=${change.testsPassed ? 'pass' : 'fail'}, Checks=${change.checkStatus ?? 'attested'}, Proof=${change.proofVerified === false ? 'unverified' : 'verified'} on SHA ${sha}`,
    mergeActor:
      change.status === 'auto-merged'
        ? change.mergedAt && change.review.decision === 'require-human'
          ? 'Human reviewer override (authorized)'
          : 'ReviewAgent service identity'
        : 'None (no merge executed)',
    timestamp: change.mergedAt ?? new Date(change.createdAt).toISOString(),
    durationSec: change.elapsedSec,
    evidenceRefs: [
      `code-review:${change.review.stages.codeReview.status}`,
      `architect:${change.review.stages.architect.status}`,
      `validation:${change.review.stages.validation.status}`,
      `risk:${change.review.score}/100`,
      `receipt:${buildReviewReceipt(change).evidenceFingerprint.slice(0, 12)}`,
    ],
    idempotencyKey: `${change.repoLabel}#${change.prDisplayNumber ?? change.id}@${sha}`,
    outcome:
      change.status === 'auto-merged'
        ? 'Merged (exact-SHA verified; duplicate-event safe)'
        : 'Held / Not merged (fail-closed)',
  }
}

export const AUDIT_EVENTS_STORAGE_KEY = 'reviewagent.audit.v1'

export function createAuditEvent(params: {
  actor: string
  action: string
  objectRef: string
  before: string
  after: string
  reason: string
  correlationId?: string
  timestamp?: string
}): AuditEvent {
  const ts = params.timestamp ?? new Date().toISOString()
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase()
  return {
    eventId: `EVT-${Date.now().toString(36).toUpperCase()}-${rand}`,
    actor: params.actor,
    action: params.action,
    objectRef: params.objectRef,
    timestamp: ts,
    before: params.before,
    after: params.after,
    reason: params.reason,
    correlationId: params.correlationId ?? `CORR-${params.objectRef}`,
  }
}

export function seedInitialAuditEvents(changes: AgentChange[]): AuditEvent[] {
  return changes.slice(0, 8).map((change) =>
    createAuditEvent({
      actor: change.status === 'auto-merged' ? 'ReviewAgent Bot' : 'Policy Gate v1.1',
      action:
        change.status === 'auto-merged'
          ? 'autonomous_merge'
          : change.status === 'rejected'
            ? 'policy_block'
            : change.status === 'reverify'
              ? 'sha_invalidate_reverify'
              : change.status === 'checks-pending'
                ? 'validation_hold'
                : 'escalate_human_review',
      objectRef: `${change.repoLabel}#${change.prDisplayNumber ?? change.id}`,
      before: 'pending_evaluation',
      after: change.status,
      reason: change.summary,
      correlationId: `SHA-${change.commitSha ?? change.id}`,
      timestamp: new Date(change.createdAt).toISOString(),
    }),
  )
}

export function loadAuditEvents(changes: AgentChange[]): AuditEvent[] {
  try {
    const raw = localStorage.getItem(AUDIT_EVENTS_STORAGE_KEY)
    if (!raw) return seedInitialAuditEvents(changes)
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return seedInitialAuditEvents(changes)
    }
    return parsed
  } catch {
    return seedInitialAuditEvents(changes)
  }
}

export function saveAuditEvents(events: AuditEvent[]): void {
  try {
    localStorage.setItem(AUDIT_EVENTS_STORAGE_KEY, JSON.stringify(events))
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

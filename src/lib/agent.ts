export type RiskTier = 'low' | 'medium' | 'high'
export type MergeDecision = 'auto-merge' | 'require-human'
export type AgentStatus = 'auto-merged' | 'awaiting-human' | 'rejected'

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
 * Score a code change for operational risk and decide whether the agent
 * can auto-merge it or must escalate to a human reviewer.
 */
export function scoreChangeRisk(input: AgentChangeInput): AgentReviewResult {
  const factors: RiskFactor[] = []

  if (!input.buildPassed) {
    factors.push({
      label: 'Build check failed',
      points: 60,
      reason: 'Production build did not pass; auto-merge is blocked.',
    })
  }

  if (!input.testsPassed) {
    factors.push({
      label: 'Test suite failed',
      points: 60,
      reason: 'Automated tests reported failures; human verification required.',
    })
  }

  const sensitiveFiles = input.files.filter((file) =>
    SENSITIVE_PATH_PATTERNS.some((pattern) => pattern.test(file)),
  )
  if (sensitiveFiles.length > 0) {
    factors.push({
      label: 'Sensitive configuration or auth path',
      points: 35,
      reason: `Touches ${sensitiveFiles.join(', ')}.`,
    })
  }

  const diffSize = input.additions + input.deletions
  if (diffSize > 250) {
    factors.push({
      label: 'Large diff size',
      points: 30,
      reason: `${diffSize} lines changed (> 250).`,
    })
  } else if (diffSize > 80) {
    factors.push({
      label: 'Moderate diff size',
      points: 15,
      reason: `${diffSize} lines changed (81–250).`,
    })
  }

  if (input.files.length > 6) {
    factors.push({
      label: 'Wide file blast radius',
      points: 20,
      reason: `${input.files.length} files modified (> 6).`,
    })
  } else if (input.files.length > 3) {
    factors.push({
      label: 'Multiple files modified',
      points: 10,
      reason: `${input.files.length} files modified (4–6).`,
    })
  }

  if (factors.length === 0) {
    factors.push({
      label: 'Localized passing change',
      points: 8,
      reason: 'Small, non-sensitive diff with passing build and tests.',
    })
  }

  const rawScore = factors.reduce((sum, factor) => sum + factor.points, 0)
  const score = Math.min(100, rawScore)

  const tier: RiskTier =
    score <= LOW_RISK_THRESHOLD
      ? 'low'
      : score <= MEDIUM_RISK_THRESHOLD
        ? 'medium'
        : 'high'

  const decision: MergeDecision =
    tier === 'low' && input.buildPassed && input.testsPassed
      ? 'auto-merge'
      : 'require-human'

  return { score, tier, decision, factors }
}

/**
 * Evaluate an incoming change and construct a full AgentChange record
 * with its merge status and verification video proof metadata.
 */
export function evaluateAgentChange(
  input: AgentChangeInput,
  now = Date.now(),
): AgentChange {
  const review = scoreChangeRisk(input)
  const status: AgentStatus =
    !input.buildPassed || !input.testsPassed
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
      `Checked out ${input.branch} (${input.files.length} file${input.files.length === 1 ? '' : 's'})`,
      input.buildPassed ? 'Verified production build (dist/)' : 'Build failed during verification',
      input.testsPassed ? 'Ran automated test suite (passed)' : 'Automated test suite failed',
      status === 'auto-merged'
        ? `Recorded UI walkthrough & auto-merged (risk ${review.score}/100)`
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
        files: ['src/styles.css', 'src/components/Column.tsx'],
        additions: 14,
        deletions: 6,
        testsPassed: true,
        buildPassed: true,
        summary: 'Low-risk UI polish verified with passing build, unit tests, and 14s browser video.',
      },
      now - 1000 * 60 * 18,
    ),
    evaluateAgentChange(
      {
        id: 'pr-105',
        title: 'test(agent): add edge-case coverage for due-date sorting',
        author: 'review-agent[bot]',
        branch: 'agent/due-date-tests',
        files: ['src/lib/tasks.test.ts'],
        additions: 32,
        deletions: 4,
        testsPassed: true,
        buildPassed: true,
        summary: 'Test-only update with zero production surface area; auto-merged after recording.',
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
        summary: 'Touches deployment config and API handler; held for human sign-off with video proof.',
      },
      now - 1000 * 60 * 2,
    ),
  ]
}

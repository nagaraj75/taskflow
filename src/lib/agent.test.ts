import { describe, expect, it } from 'vitest'
import {
  LOW_RISK_THRESHOLD,
  evaluateAgentChange,
  runArchitectAgent,
  runCodeReviewAgent,
  runValidationAgent,
  scoreChangeRisk,
  seedAgentChanges,
  seedStakeholderProject,
  type AgentChangeInput,
} from './agent'

const baseChange: AgentChangeInput = {
  id: 'pr-200',
  title: 'fix: tighten card padding',
  author: 'review-agent[bot]',
  branch: 'agent/card-padding',
  files: ['src/styles.css'],
  additions: 8,
  deletions: 4,
  testsPassed: true,
  buildPassed: true,
  diff: '+ .card { padding: 12px; }',
  summary: 'Small CSS adjustment',
}

describe('3-agent pipeline', () => {
  it('Code Review Agent blocks unsafe patterns like eval or hardcoded secrets', () => {
    const evalReport = runCodeReviewAgent({
      ...baseChange,
      diff: '+ const out = eval(userInput)',
    })
    const secretReport = runCodeReviewAgent({
      ...baseChange,
      diff: '+ const apiKey = "sk-1234567890abcdef"',
    })

    expect(evalReport.status).toBe('block')
    expect(secretReport.status).toBe('block')
  })

  it('Architect Agent flags sensitive paths and UI-to-storage boundary leaks', () => {
    const report = runArchitectAgent({
      ...baseChange,
      files: ['src/components/AgentConsole.tsx', 'vercel.json'],
      diff: '+ localStorage.setItem("x", "y")',
    })

    expect(report.status).toBe('block')
    expect(report.findings.some((f) => f.title.includes('boundary'))).toBe(true)
  })

  it('Validation Agent blocks failing build or tests', () => {
    const report = runValidationAgent({ ...baseChange, testsPassed: false })
    expect(report.status).toBe('block')
    expect(report.score).toBe(60)
  })
})

describe('scoreChangeRisk', () => {
  it('scores small passing non-sensitive changes as low risk and auto-mergeable', () => {
    const result = scoreChangeRisk(baseChange)

    expect(result.score).toBeLessThanOrEqual(LOW_RISK_THRESHOLD)
    expect(result.tier).toBe('low')
    expect(result.decision).toBe('auto-merge')
    expect(result.stages.codeReview.status).toBe('pass')
    expect(result.stages.architect.status).toBe('pass')
    expect(result.stages.validation.status).toBe('pass')
  })

  it('escalates changes touching sensitive config or workflow paths', () => {
    const result = scoreChangeRisk({
      ...baseChange,
      files: ['vercel.json', 'src/App.tsx'],
    })

    expect(result.score).toBeGreaterThan(LOW_RISK_THRESHOLD)
    expect(result.decision).toBe('require-human')
  })

  it('blocks auto-merge when tests or build fail', () => {
    const failedTests = scoreChangeRisk({ ...baseChange, testsPassed: false })
    const failedBuild = scoreChangeRisk({ ...baseChange, buildPassed: false })

    expect(failedTests.tier).toBe('high')
    expect(failedTests.decision).toBe('require-human')
    expect(failedBuild.tier).toBe('high')
    expect(failedBuild.decision).toBe('require-human')
  })
})

describe('evaluateAgentChange', () => {
  it('marks passing low-risk changes as auto-merged with timestamp', () => {
    const evaluated = evaluateAgentChange(baseChange, 1_700_000_000_000)

    expect(evaluated.status).toBe('auto-merged')
    expect(evaluated.mergedAt).toBe('2023-11-14T22:13:20.000Z')
    expect(evaluated.videoProofSteps).toHaveLength(4)
  })

  it('marks failing or blocked changes as rejected', () => {
    const evaluated = evaluateAgentChange({
      ...baseChange,
      diff: '+ eval("bad")',
    })

    expect(evaluated.status).toBe('rejected')
    expect(evaluated.mergedAt).toBeNull()
  })

  it('seeds a mix of auto-merged and human-review changes', () => {
    const seeded = seedAgentChanges()
    expect(seeded.some((item) => item.status === 'auto-merged')).toBe(true)
    expect(seeded.some((item) => item.status === 'awaiting-human')).toBe(true)
  })

  it('builds the ShopFlow Checkout stakeholder showcase covering all outcomes', () => {
    const showcase = seedStakeholderProject()
    expect(showcase).toHaveLength(4)
    expect(showcase.filter((c) => c.status === 'auto-merged')).toHaveLength(2)
    expect(showcase.some((c) => c.status === 'awaiting-human')).toBe(true)
    expect(showcase.some((c) => c.status === 'rejected')).toBe(true)
  })
})

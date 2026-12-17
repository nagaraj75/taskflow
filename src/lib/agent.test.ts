import { describe, expect, it } from 'vitest'
import {
  LOW_RISK_THRESHOLD,
  evaluateAgentChange,
  scoreChangeRisk,
  seedAgentChanges,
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
  summary: 'Small CSS adjustment',
}

describe('scoreChangeRisk', () => {
  it('scores small passing non-sensitive changes as low risk and auto-mergeable', () => {
    const result = scoreChangeRisk(baseChange)

    expect(result.score).toBeLessThanOrEqual(LOW_RISK_THRESHOLD)
    expect(result.tier).toBe('low')
    expect(result.decision).toBe('auto-merge')
  })

  it('escalates changes touching sensitive config or workflow paths', () => {
    const result = scoreChangeRisk({
      ...baseChange,
      files: ['vercel.json', 'src/App.tsx'],
    })

    expect(result.score).toBeGreaterThan(LOW_RISK_THRESHOLD)
    expect(result.decision).toBe('require-human')
    expect(result.factors.some((f) => f.label.includes('Sensitive'))).toBe(true)
  })

  it('blocks auto-merge when tests or build fail', () => {
    const failedTests = scoreChangeRisk({ ...baseChange, testsPassed: false })
    const failedBuild = scoreChangeRisk({ ...baseChange, buildPassed: false })

    expect(failedTests.tier).toBe('high')
    expect(failedTests.decision).toBe('require-human')
    expect(failedBuild.tier).toBe('high')
    expect(failedBuild.decision).toBe('require-human')
  })

  it('raises risk for large diffs across many files', () => {
    const result = scoreChangeRisk({
      ...baseChange,
      files: ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts', 'f.ts', 'g.ts'],
      additions: 220,
      deletions: 90,
    })

    expect(result.score).toBe(50)
    expect(result.tier).toBe('medium')
    expect(result.decision).toBe('require-human')
  })
})

describe('evaluateAgentChange', () => {
  it('marks passing low-risk changes as auto-merged with timestamp', () => {
    const evaluated = evaluateAgentChange(baseChange, 1_700_000_000_000)

    expect(evaluated.status).toBe('auto-merged')
    expect(evaluated.mergedAt).toBe('2023-11-14T22:13:20.000Z')
    expect(evaluated.videoProofSteps).toHaveLength(4)
  })

  it('marks failing changes as rejected', () => {
    const evaluated = evaluateAgentChange({ ...baseChange, testsPassed: false })

    expect(evaluated.status).toBe('rejected')
    expect(evaluated.mergedAt).toBeNull()
  })

  it('seeds a mix of auto-merged and human-review changes', () => {
    const seeded = seedAgentChanges()
    expect(seeded.some((item) => item.status === 'auto-merged')).toBe(true)
    expect(seeded.some((item) => item.status === 'awaiting-human')).toBe(true)
  })
})

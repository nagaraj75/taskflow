import { describe, expect, it } from 'vitest'
import { createAuditEvent, evaluateAgentChange, POLICY_VERSION, type AgentChangeInput } from './agent'
import {
  REPORT_CATALOG,
  generateExecutiveSafetyReport,
  generateReportContent,
} from './reports'

const sampleInput: AgentChangeInput = {
  id: 'pr-901',
  prDisplayNumber: 901,
  repoLabel: 'taskflow',
  authorDisplay: 'Arun S.',
  commitSha: '7f3c9e2a',
  title: 'docs: update README steps',
  author: 'ai-coder-bot',
  branch: 'docs/readme-setup',
  files: ['README.md'],
  additions: 12,
  deletions: 3,
  testsPassed: true,
  buildPassed: true,
  checkStatus: 'pass',
  checksVerified: true,
  proofVerified: true,
  diff: '+ npm run build',
  walkthrough: '- VERIFIED: Build and tests pass',
  summary: 'Routine README update.',
}

describe('reports & artefacts', () => {
  it('generates all 6 canonical report types for a change', () => {
    const change = evaluateAgentChange(sampleInput, 1_700_000_000_000)

    for (const item of REPORT_CATALOG) {
      const content = generateReportContent(item.kind, change)
      expect(content.length).toBeGreaterThan(80)
      if (item.format === 'json') {
        const parsed = JSON.parse(content)
        expect(parsed.mergeReceipt.decisionId).toContain('RA-2026-PR901')
        expect(parsed.mergeReceipt.policyVersion).toBe(POLICY_VERSION)
        expect(parsed.workflowTrace).toHaveLength(10)
      }
    }
  })

  it('flags SHA mismatch in the Independent Validation Report', () => {
    const stale = evaluateAgentChange({
      ...sampleInput,
      id: 'pr-902',
      reviewedSha: '11223344',
    })
    const report = generateReportContent('validation', stale)
    expect(report).toContain('MISMATCH')
    expect(report).toContain('11223344')
  })

  it('builds an Executive Safety Report separating observed metrics from target benchmarks', () => {
    const clean = evaluateAgentChange(sampleInput)
    const blocked = evaluateAgentChange({
      ...sampleInput,
      id: 'pr-903',
      diff: '+ eval("danger")',
    })
    const overrideEvent = createAuditEvent({
      actor: 'Nagaraj Y.',
      action: 'human_approve_merge',
      objectRef: 'taskflow#477',
      before: 'awaiting-human',
      after: 'auto-merged',
      reason: 'Verified session boundary checks.',
    })

    const safety = generateExecutiveSafetyReport([clean, blocked], [overrideEvent])
    expect(safety).toContain('Observed Dataset Outcome Summary')
    expect(safety).toContain('Target Benchmarks')
    expect(safety).toContain('Nagaraj Y.')
    expect(safety).toContain('Verified session boundary checks.')
  })
})

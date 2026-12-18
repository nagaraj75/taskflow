import {
  POLICY_VERSION,
  buildMergeReceipt,
  buildReviewReceipt,
  formatEvidencePackMarkdown,
  type AgentChange,
  type AuditEvent,
} from './agent'

export type ReportKind =
  | 'code-review'
  | 'architect'
  | 'validation'
  | 'risk'
  | 'evidence-pack'
  | 'audit-receipt'

export interface ReportDescriptor {
  kind: ReportKind
  title: string
  subtitle: string
  filenamePrefix: string
  format: 'md' | 'json'
}

export const REPORT_CATALOG: ReportDescriptor[] = [
  {
    kind: 'code-review',
    title: 'Agent Code Review Report',
    subtitle: 'Findings, severity, security/test-integrity checks & recommendations',
    filenamePrefix: 'code-review-report',
    format: 'md',
  },
  {
    kind: 'architect',
    title: 'Architectural Impact Report',
    subtitle: 'Affected modules, boundary checks, blast radius & design consistency',
    filenamePrefix: 'architectural-impact-report',
    format: 'md',
  },
  {
    kind: 'validation',
    title: 'Independent Validation Report',
    subtitle: 'Exact-SHA build, unit/integration tests & proof verification',
    filenamePrefix: 'validation-report',
    format: 'md',
  },
  {
    kind: 'risk',
    title: 'Risk Assessment Report',
    subtitle: 'Score 0–100, factor breakdown, hard floors & policy evaluation',
    filenamePrefix: 'risk-assessment-report',
    format: 'md',
  },
  {
    kind: 'evidence-pack',
    title: 'Evidence Pack (Full)',
    subtitle: 'Includes 3-agent outputs, 10-stage trace, claim ledger & artifact hashes',
    filenamePrefix: 'evidence-pack',
    format: 'md',
  },
  {
    kind: 'audit-receipt',
    title: 'Audit & Decision Receipt',
    subtitle: 'Final verdict, merge receipt, idempotency key & audit trail',
    filenamePrefix: 'audit-decision-receipt',
    format: 'json',
  },
]

function originLabel(change: AgentChange): string {
  return change.isDemo
    ? 'Illustrative Demo / Seeded Record (not live production telemetry)'
    : 'Live Synced Record'
}

export function generateCodeReviewReport(change: AgentChange): string {
  const stage = change.review.stages.codeReview
  const prId = change.prDisplayNumber ? `#${change.prDisplayNumber}` : change.id
  const findings = stage.findings
    .map(
      (f) =>
        `- **[${f.severity.toUpperCase()}] ${f.title}** (+${f.points}${f.floor ? `, hard floor ${f.floor}` : ''})\n  - Detail: ${f.detail}${f.file ? `\n  - File: \`${f.file}\`` : ''}`,
    )
    .join('\n')

  return [
    `# Agent Code Review Report — ${prId}`,
    `- **Data Origin:** ${originLabel(change)}`,
    `- **Repository:** \`${change.repoLabel}\``,
    `- **Branch:** \`${change.branch}\` · **Head SHA:** \`${change.commitSha ?? change.id}\``,
    `- **Author:** ${change.authorDisplay} (${change.author})`,
    `- **Policy Version:** ${POLICY_VERSION} · **Verifier:** code-review-v1`,
    `- **Stage Verdict:** **${stage.status.toUpperCase()}** (Score: ${stage.score}/100)`,
    '',
    '## Summary',
    stage.summary,
    '',
    '## Findings (Security, Correctness, Maintainability & Test Integrity)',
    findings,
    '',
    '## Diff & Scope Context',
    `- **Files Changed (${change.files.length}):** ${change.files.map((f) => `\`${f}\``).join(', ')}`,
    `- **Diff Delta:** +${change.additions} / -${change.deletions} lines`,
    '',
    '## Assumptions & Reviewer Notes',
    '- Static rule detectors evaluate diff patterns deterministically; combine with human review on Tier 2/3 changes.',
  ].join('\n')
}

export function generateArchitecturalImpactReport(change: AgentChange): string {
  const stage = change.review.stages.architect
  const prId = change.prDisplayNumber ? `#${change.prDisplayNumber}` : change.id
  const modules = [...new Set(change.files.map((f) => f.split('/').slice(0, 2).join('/')))]
  const findings = stage.findings
    .map(
      (f) =>
        `- **[${f.severity.toUpperCase()}] ${f.title}** (+${f.points}${f.floor ? `, floor >=${f.floor}` : ''}): ${f.detail}`,
    )
    .join('\n')

  return [
    `# Architectural Impact Report — ${prId}`,
    `- **Data Origin:** ${originLabel(change)}`,
    `- **Repository:** \`${change.repoLabel}\` · **SHA:** \`${change.commitSha ?? change.id}\``,
    `- **Verifier:** architect-v1 · **Stage Verdict:** **${stage.status.toUpperCase()}** (Score: ${stage.score}/100)`,
    '',
    '## Affected Modules & Boundaries',
    `- **Touched Modules:** ${modules.map((m) => `\`${m}\``).join(', ')}`,
    `- **Declared Intent:** ${change.intent?.goal ?? change.title}`,
    `- **Expected Paths:** ${(change.intent?.expectedPaths ?? []).map((p) => `\`${p}\``).join(', ') || 'None specified'}`,
    `- **Intent Divergence:** ${Math.round(change.review.intentDivergence * 100)}%`,
    '',
    '## Blast Radius & Layering Assessment',
    `- **File Spread:** ${change.files.length} file(s)`,
    `- **Diff Size:** ${change.additions + change.deletions} lines (+${change.additions} / -${change.deletions})`,
    '',
    '## Violations & Mitigations',
    findings,
  ].join('\n')
}

export function generateIndependentValidationReport(change: AgentChange): string {
  const stage = change.review.stages.validation
  const prId = change.prDisplayNumber ? `#${change.prDisplayNumber}` : change.id
  const sha = change.commitSha ?? change.id
  const shaMismatch = Boolean(change.reviewedSha && change.reviewedSha !== sha)

  return [
    `# Independent Validation Report — ${prId}`,
    `- **Data Origin:** ${originLabel(change)}`,
    `- **Repository:** \`${change.repoLabel}\` · **Exact Commit SHA:** \`${sha}\``,
    `- **Reviewed SHA Match:** ${shaMismatch ? `MISMATCH (reviewed \`${change.reviewedSha}\` vs head \`${sha}\` — stale evidence flagged)` : `EXACT MATCH (\`${sha}\`)`}`,
    `- **Stage Verdict:** **${stage.status.toUpperCase()}**`,
    '',
    '## Executed Checks',
    `- **Build (\`tsc --noEmit && vite build\`):** ${change.buildPassed ? 'PASSED' : 'FAILED'}`,
    `- **Automated Tests (\`vitest run\`):** ${change.testsPassed ? 'PASSED' : 'FAILED'}`,
    `- **Authoritative Check Status:** ${(change.checkStatus ?? 'attested').toUpperCase()} (${change.checksVerified === false ? 'UNVERIFIED — fail closed' : 'VERIFIED'})`,
    `- **UI / Video Proof:** ${change.proofVerified === false ? 'MISSING / UNVERIFIED' : `VERIFIED (${change.videoProofDuration}, ${change.criteriaProven}/${change.criteriaTotal} assertions)`}`,
    '',
    '## Validation Findings',
    ...stage.findings.map((f) => `- **[${f.severity.toUpperCase()}] ${f.title}:** ${f.detail}`),
  ].join('\n')
}

export function generateRiskAssessmentReport(change: AgentChange, auditEvents: AuditEvent[] = []): string {
  const { review } = change
  const prId = change.prDisplayNumber ? `#${change.prDisplayNumber}` : change.id
  const ref = `${change.repoLabel}#${change.prDisplayNumber ?? change.id}`
  const overrides = auditEvents.filter(
    (e) => e.objectRef === ref && e.action.startsWith('human_'),
  )

  return [
    `# Risk Assessment Report — ${prId}`,
    `- **Data Origin:** ${originLabel(change)}`,
    `- **Policy Version:** ${POLICY_VERSION}`,
    `- **Final Risk Score:** **${review.score}/100** (Base Model Score: ${review.baseScore}/100)`,
    `- **Tier & Action:** Tier ${review.auditTier} (\`${review.action}\`) · Decision: \`${review.decision}\``,
    `- **Final Status:** \`${change.status}\``,
    `- **Author Trust Level:** ${change.intent?.authorTrust ?? 'silver'}`,
    '',
    '## Hard Floors Triggered',
    review.floorsTriggered.length > 0
      ? review.floorsTriggered.map((f) => `- ${f}`).join('\n')
      : '- None triggered',
    '',
    '## Factor-by-Factor Breakdown',
    ...review.factors.map((f) => `- **${f.label}** (+${f.points}): ${f.reason}`),
    '',
    '## Human Override History',
    overrides.length > 0
      ? overrides.map((o) => `- ${o.timestamp} · **${o.actor}** (${o.before} -> ${o.after}): ${o.reason}`).join('\n')
      : '- No human override recorded',
  ].join('\n')
}

export function generateAuditDecisionReceiptJson(
  change: AgentChange,
  auditEvents: AuditEvent[] = [],
): string {
  const mergeReceipt = buildMergeReceipt(change)
  const reviewReceipt = buildReviewReceipt(change)
  const ref = `${change.repoLabel}#${change.prDisplayNumber ?? change.id}`
  const relatedEvents = auditEvents.filter(
    (e) => e.objectRef === ref || e.correlationId.includes(change.commitSha ?? change.id),
  )

  return JSON.stringify(
    {
      dataOrigin: originLabel(change),
      mergeReceipt,
      reviewReceipt,
      workflowTrace: change.workflowTrace,
      auditEvents: relatedEvents,
    },
    null,
    2,
  )
}

export function generateReportContent(
  kind: ReportKind,
  change: AgentChange,
  auditEvents: AuditEvent[] = [],
): string {
  switch (kind) {
    case 'code-review':
      return generateCodeReviewReport(change)
    case 'architect':
      return generateArchitecturalImpactReport(change)
    case 'validation':
      return generateIndependentValidationReport(change)
    case 'risk':
      return generateRiskAssessmentReport(change, auditEvents)
    case 'evidence-pack':
      return formatEvidencePackMarkdown(change)
    case 'audit-receipt':
      return generateAuditDecisionReceiptJson(change, auditEvents)
  }
}

export function generateExecutiveSafetyReport(
  changes: AgentChange[],
  auditEvents: AuditEvent[],
): string {
  const total = changes.length
  const autoMerged = changes.filter((c) => c.status === 'auto-merged').length
  const humanReview = changes.filter((c) => c.status === 'awaiting-human').length
  const blocked = changes.filter((c) => c.status === 'rejected').length
  const holds = changes.filter((c) => c.status === 'checks-pending' || c.status === 'reverify').length
  const hardFloorTriggered = changes.filter((c) => c.review.floorsTriggered.length > 0).length
  const canaryReverted = changes.filter((c) => c.canaryStatus === 'auto-reverted').length
  const evidenceComplete = changes.filter(
    (c) => c.proofVerified !== false && c.checksVerified !== false,
  ).length
  const overrides = auditEvents.filter((e) => e.action.startsWith('human_'))

  return [
    '# Human Override & Executive Safety Report',
    `- **Generated At:** ${new Date().toISOString()}`,
    `- **Policy Version:** ${POLICY_VERSION}`,
    '- **Classification:** Observed Dataset Metrics + Product Target Benchmarks (separate from live production telemetry)',
    '',
    '## Observed Dataset Outcome Summary',
    `- **Total Changes Evaluated:** ${total}`,
    `- **Auto-merged:** ${autoMerged} (${total ? Math.round((autoMerged / total) * 100) : 0}%)`,
    `- **Human Review Required:** ${humanReview} (${total ? Math.round((humanReview / total) * 100) : 0}%)`,
    `- **Blocked (Fail-Closed / Hard Floor):** ${blocked} (${total ? Math.round((blocked / total) * 100) : 0}%)`,
    `- **Hold / Re-verify:** ${holds} (${total ? Math.round((holds / total) * 100) : 0}%)`,
    `- **Changes Triggering Hard Floors:** ${hardFloorTriggered}`,
    `- **Evidence Completeness (Checks & Proof Verified):** ${evidenceComplete}/${total}`,
    `- **Canary Auto-Reversions:** ${canaryReverted}`,
    '',
    '## Target Benchmarks (Product Rollout Targets — Not Observed Live Telemetry)',
    '- Routine Autonomous Merge Rate Target: >= 55%',
    '- Human Override Rate Target: < 6%',
    '- Canary Auto-Revert Rate Target: < 1%',
    '- Honeypot Defect Recall Target: >= 98%',
    '- Routine Time to Verdict Target: < 5 min',
    '',
    '## Human Override & Decision Log',
    overrides.length > 0
      ? overrides
          .map(
            (o) =>
              `- **${o.objectRef}** · \`${o.action}\` by **${o.actor}** at ${o.timestamp} (${o.before} -> ${o.after}) — Reason: ${o.reason}`,
          )
          .join('\n')
      : '- No human overrides recorded in current session.',
  ].join('\n')
}

export function downloadReportFile(filename: string, content: string, mimeType = 'text/markdown'): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return
  }
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

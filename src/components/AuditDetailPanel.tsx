import { useEffect, useState } from 'react'
import {
  buildMergeReceipt,
  buildReviewReceipt,
  formatEvidencePackMarkdown,
  type AgentChange,
} from '../lib/agent'
import { downloadReportFile } from '../lib/reports'
import { VideoProofPlayer } from './VideoProofPlayer'

export interface ResolutionMeta {
  actor: string
  reason: string
}

interface AuditDetailPanelProps {
  change: AgentChange
  onResolveChange?: (
    id: string,
    nextStatus: 'auto-merged' | 'rejected',
    meta?: ResolutionMeta,
  ) => void | Promise<void>
  onReverifyChange?: (id: string) => void
  onCompleteChecks?: (id: string, passed: boolean) => void
}

function verdictCopy(change: AgentChange): { label: string; detail: string; tone: string } {
  if (change.status === 'checks-pending') {
    return {
      label: `CHECKS PENDING · Tier ${change.review.auditTier}`,
      detail: 'Required checks are queued or running; merge waits for a verified pass.',
      tone: 'medium',
    }
  }
  if (change.status === 'reverify') {
    return {
      label: `RE-VERIFY · Tier ${change.review.auditTier}`,
      detail:
        'Check status is unknown or unverified for the reviewed SHA; merge is held until evidence is re-verified.',
      tone: 'medium',
    }
  }
  if (change.status === 'rejected') {
    return {
      label: `BLOCKED · Tier ${change.review.auditTier}`,
      detail: 'Merge blocked by failing checks or critical agent findings.',
      tone: 'high',
    }
  }
  if (change.status === 'auto-merged') {
    return change.review.auditTier === 1
      ? {
          label: 'TIER 1 · AUTO-MERGED + CANARY ARMED',
          detail: `Canary watch (${change.canaryStatus}; simulated signal) with auto-revert enabled.`,
          tone: 'low',
        }
      : {
          label: 'TIER 0 · AUTO-MERGED',
          detail: 'Low-risk change verified with passing assertions and video proof.',
          tone: 'low',
        }
  }
  return change.review.auditTier === 2
    ? {
        label: 'TIER 2 · HUMAN SKIM (<= 2 MIN)',
        detail: 'Confirm the evidence pack and video proof below before merging.',
        tone: 'medium',
      }
    : {
        label: 'TIER 3 · FULL HUMAN REVIEW',
        detail: 'Hard floor or high-risk signal triggered; full review required.',
        tone: 'high',
      }
}

export type DetailSectionTab = 'all' | 'agents' | 'diff' | 'proof' | 'policy'

const DETAIL_TABS: Array<{ key: DetailSectionTab; label: string }> = [
  { key: 'all', label: 'All Sections' },
  { key: 'agents', label: 'Agents & Risks' },
  { key: 'diff', label: 'Diff & Claims' },
  { key: 'proof', label: 'Video Proof' },
  { key: 'policy', label: 'Policy & Receipt' },
]

export function AuditDetailPanel({
  change,
  onResolveChange,
  onReverifyChange,
  onCompleteChecks,
}: AuditDetailPanelProps) {
  const [detailTab, setDetailTab] = useState<DetailSectionTab>('all')
  const [copied, setCopied] = useState(false)
  const [receiptCopied, setReceiptCopied] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionNote, setActionNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [reviewerIdentity, setReviewerIdentity] = useState('Nagaraj Y. (Platform Admin)')
  const [reviewReason, setReviewReason] = useState(
    'Reviewed evidence pack, risk factors, and verification proof.',
  )
  const [activeTraceStageId, setActiveTraceStageId] = useState<number | null>(null)
  const [showDiff, setShowDiff] = useState(false)

  const verdict = verdictCopy(change)
  const receipt = buildReviewReceipt(change)
  const mergeReceipt = buildMergeReceipt(change)
  const isLiveGitHubPr = Boolean(change.repo && change.prNumber && !change.isDemo)
  const selectedTraceStage =
    change.workflowTrace.find((s) => s.id === activeTraceStageId) ?? null

  useEffect(() => {
    setActionError(null)
    setActionNote(null)
    setActiveTraceStageId(null)
  }, [change.id])

  async function handleResolve(nextStatus: 'auto-merged' | 'rejected') {
    if (!onResolveChange) return
    const actor = reviewerIdentity.trim()
    const reason = reviewReason.trim()
    if (change.status === 'awaiting-human' && (!actor || !reason)) {
      setActionError('Reviewer identity and decision reason are required for audit trail.')
      return
    }
    setBusy(true)
    setActionError(null)
    setActionNote(null)
    try {
      await onResolveChange(change.id, nextStatus, {
        actor: actor || 'ReviewAgent Canary Monitor',
        reason:
          reason ||
          (change.status === 'auto-merged'
            ? 'Canary error spike auto-revert triggered'
            : 'Human resolution'),
      })
      if (nextStatus === 'auto-merged') {
        setActionNote(
          isLiveGitHubPr
            ? `Merged PR #${change.prNumber} on ${change.repo}.`
            : 'Recorded locally — demo change, no GitHub merge was performed.',
        )
      } else {
        setActionNote(
          change.status === 'auto-merged'
            ? 'Recorded as reverted (simulated canary signal).'
            : `Marked rejected by ${actor || 'reviewer'}.`,
        )
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Action failed.')
    } finally {
      setBusy(false)
    }
  }

  async function handleExportEvidence() {
    const markdown = formatEvidencePackMarkdown(change)
    try {
      await navigator.clipboard.writeText(markdown)
    } catch {
      // Clipboard may be unavailable in restricted/test environments.
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  function handleDownloadEvidencePack() {
    const markdown = formatEvidencePackMarkdown(change)
    const slug = change.prDisplayNumber ? `pr-${change.prDisplayNumber}` : change.id
    downloadReportFile(`evidence-pack-${slug}.md`, markdown, 'text/markdown')
  }

  async function handleCopyReceipt() {
    const payload = JSON.stringify({ mergeReceipt, reviewReceipt: receipt }, null, 2)
    try {
      await navigator.clipboard.writeText(payload)
    } catch {
      // Clipboard may be unavailable in restricted/test environments.
    }
    setReceiptCopied(true)
    setTimeout(() => setReceiptCopied(false), 2500)
  }

  return (
    <div className="agent-detail">
      <div className="detail-sticky-header">
        <div className={`audit-verdict audit-verdict-${verdict.tone}`}>
          <div>
            <strong>{verdict.label}</strong>
            <p>{verdict.detail}</p>
          </div>
          <div className="audit-verdict-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={handleExportEvidence}
            >
              {copied ? 'Copied Evidence Pack' : 'Export Evidence Pack'}
            </button>
            <button
              type="button"
              className="button button-secondary"
              onClick={handleDownloadEvidencePack}
            >
              Download Pack (.md)
            </button>
          </div>
        </div>

        <div className="agent-detail-head">
          <div>
            <h2>{change.title}</h2>
            <p className="agent-branch">
              {change.branch} · +{change.additions} / -{change.deletions} · {change.files.join(', ')}
            </p>
          </div>
          <span className={`agent-score agent-score-${change.review.tier}`}>
            Tier {change.review.auditTier} · Risk {change.review.score}/100
          </span>
        </div>

        <div className="detail-meta-strip">
          <p className="agent-summary">
            {change.summary}
            {change.review.floorsTriggered.length > 0 && (
              <> · Floors: {change.review.floorsTriggered.join(', ')}</>
            )}
          </p>
          <div className="detail-meta-chips">
            {change.intent && (
              <>
                <span>
                  <strong>Intent:</strong> {change.intent.goal}
                </span>
                <span>
                  <strong>Divergence:</strong> {Math.round(change.review.intentDivergence * 100)}%
                </span>
                <span>
                  <strong>Trust:</strong> {change.intent.authorTrust ?? 'silver'}
                </span>
              </>
            )}
            <span>
              <strong>Checks:</strong> {(change.checkStatus ?? 'attested').toUpperCase()} (
              {change.checksVerified === false
                ? 'Unverified — fail closed'
                : change.checkStatus === 'pass'
                  ? 'Verified pass'
                  : change.checkStatus
                    ? 'Not a pass'
                    : 'Manual attestation'}
              )
            </span>
            <span>
              <strong>Proof:</strong> {change.proofVerified === false ? 'UNVERIFIED' : 'ATTACHED'}
            </span>
          </div>
        </div>

        {onReverifyChange && change.status === 'reverify' && (
          <div className="agent-human-actions">
            <span>Evidence stale or SHA mismatch — fail-closed hold:</span>
            <div className="agent-human-buttons">
              <button
                type="button"
                className="button button-primary"
                onClick={() => {
                  onReverifyChange(change.id)
                  setActionNote('Re-verified validation & proof against current head SHA.')
                }}
              >
                Re-verify Exact SHA
              </button>
            </div>
          </div>
        )}

        {onCompleteChecks && change.status === 'checks-pending' && (
          <div className="agent-human-actions">
            <span>Pending CI checks / Playwright proof:</span>
            <div className="agent-human-buttons">
              <button
                type="button"
                className="button button-primary"
                onClick={() => {
                  onCompleteChecks(change.id, true)
                  setActionNote('Pending checks & proof completed as passing.')
                }}
              >
                Complete Checks (Pass)
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  onCompleteChecks(change.id, false)
                  setActionNote('Pending checks completed with failure; blocked fail-closed.')
                }}
              >
                Simulate Check Fail
              </button>
            </div>
          </div>
        )}

        {onResolveChange && change.status === 'auto-merged' && change.canaryStatus === 'watching' && (
          <div className="agent-human-actions">
            <span>Canary watch (simulated signal):</span>
            <div className="agent-human-buttons">
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
                onClick={() => handleResolve('rejected')}
              >
                Simulate Error Spike → Auto-Revert
              </button>
            </div>
          </div>
        )}

        {onResolveChange && change.status === 'awaiting-human' && (
          <div className="agent-human-actions">
            <span>Escalated for human sign-off:</span>
            <span className="agent-resolution-note">
              {isLiveGitHubPr
                ? `Approving merges PR #${change.prNumber} on GitHub.`
                : 'Demo change; approval is recorded locally only.'}
            </span>
            <div className="human-audit-fields">
              <label className="agent-field">
                <span>Reviewer Identity</span>
                <input
                  type="text"
                  value={reviewerIdentity}
                  onChange={(e) => setReviewerIdentity(e.target.value)}
                  placeholder="Name / Role"
                />
              </label>
              <label className="agent-field">
                <span>Decision Reason (Audit Trail)</span>
                <input
                  type="text"
                  value={reviewReason}
                  onChange={(e) => setReviewReason(e.target.value)}
                  placeholder="Required reason for approve or reject"
                />
              </label>
            </div>
            <div className="agent-human-buttons">
              <button
                type="button"
                className="button button-primary"
                disabled={busy}
                onClick={() => handleResolve('auto-merged')}
              >
                Approve &amp; Merge
              </button>
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
                onClick={() => handleResolve('rejected')}
              >
                Reject
              </button>
            </div>
          </div>
        )}

        {actionError && (
          <div className="demo-callout" role="alert">
            <strong>Action failed:</strong> {actionError}
          </div>
        )}
        {actionNote && (
          <div className="demo-callout" role="status">
            {actionNote}
          </div>
        )}

        <div className="detail-focus-tabs" role="group" aria-label="Detail focus sections">
          {DETAIL_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`demo-tab ${detailTab === tab.key ? 'is-active' : ''}`}
              aria-pressed={detailTab === tab.key}
              onClick={() => setDetailTab(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {(detailTab === 'all' || detailTab === 'agents') && (
        <>
          <div className="agent-stages" aria-label="3-agent pipeline breakdown">
            {[
              change.review.stages.codeReview,
              change.review.stages.architect,
              change.review.stages.validation,
            ].map((stage) => (
              <div key={stage.agent} className={`agent-stage-card agent-stage-${stage.status}`}>
                <div className="agent-stage-head">
                  <span className="agent-stage-name">{stage.label}</span>
                  <span className={`agent-stage-badge agent-stage-badge-${stage.status}`}>
                    {stage.status.toUpperCase()} · {stage.score}
                  </span>
                </div>
                <p className="agent-stage-summary">{stage.summary}</p>
              </div>
            ))}
          </div>

          <div className={detailTab === 'all' && change.review.claims?.length > 0 ? 'detail-bento-grid' : undefined}>
            <div className="agent-factors">
              <h4>Risk Factors</h4>
              <ul>
                {change.review.factors.map((factor) => (
                  <li key={factor.label}>
                    <span>
                      <strong>{factor.label}</strong> — {factor.reason}
                    </span>
                    <span className="agent-factor-pts">+{factor.points}</span>
                  </li>
                ))}
              </ul>
            </div>

            {detailTab === 'all' && change.review.claims && change.review.claims.length > 0 && (
              <div className="agent-factors">
                <h4>Claim Ledger (Author Walkthrough Re-Verification)</h4>
                <ul>
                  {change.review.claims.map((claim) => (
                    <li key={claim.text}>
                      <span>
                        <strong>[{claim.kind}]</strong> {claim.text}
                      </span>
                      <span className={`claim-badge claim-${claim.status}`}>
                        {claim.status.toUpperCase()}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </>
      )}

      {(detailTab === 'all' || detailTab === 'diff') && (
        <>
          {detailTab === 'diff' && change.review.claims && change.review.claims.length > 0 && (
            <div className="agent-factors">
              <h4>Claim Ledger (Author Walkthrough Re-Verification)</h4>
              <ul>
                {change.review.claims.map((claim) => (
                  <li key={claim.text}>
                    <span>
                      <strong>[{claim.kind}]</strong> {claim.text}
                    </span>
                    <span className={`claim-badge claim-${claim.status}`}>
                      {claim.status.toUpperCase()}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="policy-eval-card" aria-label="Diff and Walkthrough Inspector">
            <div className="policy-eval-head">
              <h4>Code Diff &amp; Author Walkthrough</h4>
              <button
                type="button"
                className="button button-secondary button-xs"
                onClick={() => setShowDiff((prev) => !prev)}
              >
                {showDiff ? 'Hide Diff & Walkthrough' : 'Show Diff & Walkthrough'}
              </button>
            </div>
            {(showDiff || detailTab === 'diff') && (
              <div className="diff-walkthrough-box">
                <div>
                  <strong>Diff Excerpt</strong>
                  <pre className="report-preview-pre">{change.diff || 'No diff captured.'}</pre>
                </div>
                <div>
                  <strong>Walkthrough Claims</strong>
                  <pre className="report-preview-pre">
                    {change.walkthrough || 'No walkthrough notes provided.'}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {(detailTab === 'all' || detailTab === 'proof') && <VideoProofPlayer change={change} />}

      {(detailTab === 'all' || detailTab === 'policy') && (
        <>
          <div className={detailTab === 'all' ? 'detail-bento-grid' : undefined}>
            <div className="policy-eval-card" aria-label="Policy Evaluation">
              <div className="policy-eval-head">
                <h4>Policy Gate Evaluation ({receipt.policyVersion})</h4>
                <span className="demo-data-badge">
                  Base {change.review.baseScore}/100 → Final {change.review.score}/100
                </span>
              </div>
              <div className="policy-eval-grid">
                <div className="policy-check-row">
                  <span>Sensitive Path / Floor Rules</span>
                  <strong
                    className={change.review.floorsTriggered.length > 0 ? 'text-danger' : 'text-ok'}
                  >
                    {change.review.floorsTriggered.length > 0
                      ? `${change.review.floorsTriggered.length} Triggered`
                      : 'Not Triggered'}
                  </strong>
                </div>
                <div className="policy-check-row">
                  <span>Security &amp; Injection Rules</span>
                  <strong
                    className={
                      change.review.stages.codeReview.status === 'block' ? 'text-danger' : 'text-ok'
                    }
                  >
                    {change.review.stages.codeReview.status === 'block' ? 'Blocked' : 'Passed'}
                  </strong>
                </div>
                <div className="policy-check-row">
                  <span>Test &amp; Check Integrity</span>
                  <strong
                    className={
                      change.testsPassed && change.buildPassed && change.checkStatus !== 'fail'
                        ? 'text-ok'
                        : 'text-danger'
                    }
                  >
                    {change.checkStatus === 'pending'
                      ? 'Pending'
                      : change.checksVerified === false
                        ? 'Unverified (Re-verify)'
                        : change.testsPassed && change.buildPassed
                          ? 'Passed'
                          : 'Failed'}
                  </strong>
                </div>
                <div className="policy-check-row">
                  <span>Exact-SHA Proof Binding</span>
                  <strong className={change.proofVerified === false ? 'text-danger' : 'text-ok'}>
                    {change.proofVerified === false
                      ? 'Missing / Stale'
                      : `Bound (${receipt.commitSha})`}
                  </strong>
                </div>
              </div>
            </div>

            <div className="merge-receipt-card" aria-label="Autonomous Merge Receipt">
              <div className="policy-eval-head">
                <div>
                  <h4>Merge / Decision Receipt</h4>
                  <code>{mergeReceipt.decisionId}</code>
                </div>
                <button
                  type="button"
                  className="button button-secondary button-xs"
                  onClick={handleCopyReceipt}
                >
                  {receiptCopied ? 'Copied Receipt JSON' : 'Copy Receipt JSON'}
                </button>
              </div>
              <dl className="merge-receipt-grid">
                <div>
                  <dt>PR / Repo</dt>
                  <dd>{mergeReceipt.prRef}</dd>
                </div>
                <div>
                  <dt>Approved Commit</dt>
                  <dd>
                    <code>{mergeReceipt.approvedCommit}</code>
                  </dd>
                </div>
                <div>
                  <dt>Final Verdict</dt>
                  <dd>{mergeReceipt.finalVerdict}</dd>
                </div>
                <div>
                  <dt>Merge Actor</dt>
                  <dd>{mergeReceipt.mergeActor}</dd>
                </div>
                <div>
                  <dt>Idempotency Key</dt>
                  <dd>
                    <code>{mergeReceipt.idempotencyKey}</code>
                  </dd>
                </div>
                <div>
                  <dt>Outcome</dt>
                  <dd>{mergeReceipt.outcome}</dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="agent-factors">
            <div className="policy-eval-head">
              <h4>10-Stage Lifecycle Trace ({change.currentStage})</h4>
              <span className="demo-data-badge">Click stage to inspect</span>
            </div>
            <div className="mini-trace-strip" aria-label="Lifecycle trace summary">
              {change.workflowTrace.map((stage) => {
                const isSelected = activeTraceStageId === stage.id
                return (
                  <button
                    key={stage.id}
                    type="button"
                    className={`mini-trace-pill mini-trace-btn workflow-badge-${stage.status} ${isSelected ? 'is-selected' : ''}`}
                    aria-pressed={isSelected}
                    onClick={() =>
                      setActiveTraceStageId((prev) => (prev === stage.id ? null : stage.id))
                    }
                  >
                    {stage.id}. {stage.name}
                  </button>
                )
              })}
            </div>
            {selectedTraceStage && (
              <div className="mini-trace-detail">
                <strong>
                  Stage {selectedTraceStage.id}: {selectedTraceStage.name} (
                  {selectedTraceStage.status.toUpperCase()})
                </strong>
                <p>
                  Gate: {selectedTraceStage.gate} · SHA <code>{selectedTraceStage.sha}</code> ·{' '}
                  {selectedTraceStage.durationSec}s
                </p>
                <p>{selectedTraceStage.output}</p>
              </div>
            )}
          </div>

          <div className="signed-receipt">
            <span>
              <strong>
                Decision Receipt ({receipt.receiptVersion}, {receipt.signatureStatus}):
              </strong>{' '}
              <code>{receipt.commitSha}</code> · {receipt.policyVersion} · fingerprint{' '}
              <code>{receipt.evidenceFingerprint.slice(0, 12)}…</code>
            </span>
            <span>{receipt.action}</span>
          </div>
        </>
      )}
    </div>
  )
}

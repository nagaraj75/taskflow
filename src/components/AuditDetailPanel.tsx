import { useState } from 'react'
import {
  buildSignedReviewReceipt,
  formatEvidencePackMarkdown,
  type AgentChange,
} from '../lib/agent'
import { VideoProofPlayer } from './VideoProofPlayer'

interface AuditDetailPanelProps {
  change: AgentChange
  onResolveChange?: (id: string, nextStatus: 'auto-merged' | 'rejected') => void
}

function verdictCopy(change: AgentChange): { label: string; detail: string; tone: string } {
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
          detail: `Canary rollout (${change.canaryStatus}) with auto-revert enabled.`,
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

export function AuditDetailPanel({ change, onResolveChange }: AuditDetailPanelProps) {
  const [copied, setCopied] = useState(false)
  const verdict = verdictCopy(change)
  const receipt = buildSignedReviewReceipt(change)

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

  return (
    <div className="agent-detail">
      <div className={`audit-verdict audit-verdict-${verdict.tone}`}>
        <div>
          <strong>{verdict.label}</strong>
          <p>{verdict.detail}</p>
        </div>
        <button
          type="button"
          className="button button-secondary"
          onClick={handleExportEvidence}
        >
          {copied ? 'Copied Evidence Pack' : 'Export Evidence Pack'}
        </button>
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

      <p className="agent-summary">
        {change.summary}
        {change.review.floorsTriggered.length > 0 && (
          <> · Floors: {change.review.floorsTriggered.join(', ')}</>
        )}
      </p>

      {change.intent && (
        <div className="audit-intent-bar">
          <span>
            <strong>Intent:</strong> {change.intent.goal}
          </span>
          <span>
            <strong>Divergence:</strong> {Math.round(change.review.intentDivergence * 100)}% ·{' '}
            <strong>Trust:</strong> {change.intent.authorTrust ?? 'silver'}
          </span>
        </div>
      )}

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

      {onResolveChange && change.status === 'auto-merged' && change.canaryStatus === 'watching' && (
        <div className="agent-human-actions">
          <span>Canary rollout active (30m watch window):</span>
          <div className="agent-human-buttons">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => onResolveChange(change.id, 'rejected')}
            >
              Simulate Error Spike → Auto-Revert
            </button>
          </div>
        </div>
      )}

      {onResolveChange && change.status === 'awaiting-human' && (
        <div className="agent-human-actions">
          <span>Escalated for human sign-off:</span>
          <div className="agent-human-buttons">
            <button
              type="button"
              className="button button-primary"
              onClick={() => onResolveChange(change.id, 'auto-merged')}
            >
              Approve &amp; Merge
            </button>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => onResolveChange(change.id, 'rejected')}
            >
              Reject
            </button>
          </div>
        </div>
      )}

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

      {change.review.claims && change.review.claims.length > 0 && (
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

      <VideoProofPlayer change={change} />

      <div className="signed-receipt">
        <span>
          <strong>Signed Receipt ({receipt.receiptVersion}):</strong>{' '}
          <code>{receipt.commitSha}</code> · {receipt.policyVersion} · evidence{' '}
          <code>{receipt.evidenceSha256.slice(0, 12)}…</code>
        </span>
        <span>{receipt.action}</span>
      </div>
    </div>
  )
}

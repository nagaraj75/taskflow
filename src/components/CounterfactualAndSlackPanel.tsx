import { useMemo, useState } from 'react'
import { COUNTERFACTUAL_FIXES } from '../lib/stakeholder'

export function CounterfactualAndSlackPanel() {
  const [appliedIds, setAppliedIds] = useState<string[]>([])
  const [slackApproved, setSlackApproved] = useState(false)

  const state = useMemo(() => {
    const applied = new Set(appliedIds)
    const reduction = COUNTERFACTUAL_FIXES.filter((f) => applied.has(f.id)).reduce(
      (sum, f) => sum + f.lowersBy,
      0,
    )
    const modelScore = Math.max(8, 83 - reduction)

    const floors: Array<{ key: string; label: string; floor: number }> = []
    if (!applied.has('split-dep')) floors.push({ key: 'dependency', label: 'floor new dependency: 45', floor: 45 })
    if (!applied.has('flag')) floors.push({ key: 'irreversible', label: 'floor irreversible without flag: 70', floor: 70 })
    if (!applied.has('proof')) floors.push({ key: 'ui-proof', label: 'floor proof missing for ui change: 50', floor: 50 })

    const maxFloor = floors.reduce((m, f) => Math.max(m, f.floor), 0)
    const score = Math.max(modelScore, maxFloor)

    const tierLabel =
      score < 15
        ? 'Tier 0: Auto-merge'
        : score < 35
          ? 'Tier 1: Auto-merge + canary'
          : score < 65
            ? 'Tier 2: Human skim'
            : 'Tier 3: Full human review'

    const tierShort =
      score < 15 ? 'Tier 0' : score < 35 ? 'Tier 1' : score < 65 ? 'Tier 2' : 'Tier 3'

    const remaining = COUNTERFACTUAL_FIXES.filter((f) => !applied.has(f.id))
    const bestNext = remaining.sort((a, b) => b.lowersBy - a.lowersBy)[0]?.title ?? 'All fixes applied'

    return { modelScore, score, floors, tierLabel, tierShort, bestNext }
  }, [appliedIds])

  function toggleFix(id: string) {
    setSlackApproved(false)
    setAppliedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  return (
    <div className="stakeholder-stack">
      <section className="demo-sandbox" aria-labelledby="counterfactual-title">
        <div className="demo-section-head">
          <h3 id="counterfactual-title">Counterfactual Panel</h3>
          <span className="demo-data-badge">Synthetic scenario</span>
          <p>PR #482: add CSV export endpoint and button. Toggle fixes to see what lowers the tier.</p>
        </div>

        <div className="cf-score-box">
          <div className="cf-score-top">
            <div>
              <span className="cf-score-num">{state.score}</span>
              <span className="cf-score-sub">risk, model {state.modelScore}</span>
            </div>
            <span className={`agent-score agent-score-${state.score < 35 ? 'low' : state.score < 65 ? 'medium' : 'high'}`}>
              {state.tierLabel}
            </span>
          </div>

          <div className="cf-meter" aria-label="Risk tier meter">
            <div
              className="cf-meter-fill"
              style={{ width: `${state.score}%` }}
            />
          </div>

          <div className="cf-floor-pills">
            {state.floors.length > 0 ? (
              state.floors.map((f) => (
                <span key={f.key} className="cf-floor-pill">
                  {f.label}
                </span>
              ))
            ) : (
              <span className="cf-floor-clear">All hard floors cleared</span>
            )}
          </div>
        </div>

        <div className="cf-fix-list">
          {COUNTERFACTUAL_FIXES.map((fix) => {
            const checked = appliedIds.includes(fix.id)
            return (
              <label key={fix.id} className={`cf-fix-item ${checked ? 'is-checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleFix(fix.id)}
                />
                <div className="cf-fix-copy">
                  <strong>{fix.title}</strong>
                  <span>{fix.detail}</span>
                </div>
                <span className="cf-fix-delta">lowers by {fix.lowersBy}</span>
              </label>
            )
          })}
        </div>

        <div className="demo-sandbox-footer">
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setAppliedIds(COUNTERFACTUAL_FIXES.map((f) => f.id))}
          >
            Apply all fixes
          </button>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => {
              setAppliedIds([])
              setSlackApproved(false)
            }}
          >
            Reset
          </button>
          <span className="demo-preset-goal">
            <strong>Best next fix:</strong> {state.bestNext}
          </span>
        </div>
      </section>

      <section className="demo-sandbox" aria-labelledby="slack-card-title">
        <div className="demo-section-head">
          <h3 id="slack-card-title">Slack Evidence Card Preview</h3>
          <span className="demo-data-badge">Preview only — not connected</span>
          <p>Compact Tier 2/3 review card with captioned proof clip and one-click approval.</p>
        </div>

        <div className="slack-card">
          <div className="slack-card-head">
            <strong>audit-bot</strong>
            <span>preview · just now</span>
          </div>
          <div className="slack-card-title">
            <span>PR #482 Add CSV export.</span>
            <span className={`agent-score agent-score-${state.score < 35 ? 'low' : state.score < 65 ? 'medium' : 'high'}`}>
              {state.tierShort}, risk {state.score}
            </span>
          </div>
          <div className="slack-proof-clip">
            <span>▶ Proof clip, 0:34</span>
            <code>[a1b2c3d4] step 3/5: Click Export CSV</code>
          </div>
          <p className="slack-reasons">
            Top reasons:{' '}
            {state.floors.length > 0
              ? state.floors.map((f) => f.label).join('; ')
              : 'All floors cleared; ready for Tier 0 auto-merge.'}
          </p>
          <div className="slack-actions">
            <button
              type="button"
              className="button button-primary"
              onClick={() => setSlackApproved(true)}
            >
              {slackApproved ? 'Approved in preview' : 'Approve & Merge'}
            </button>
            <button type="button" className="button button-secondary">
              Open full review
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}

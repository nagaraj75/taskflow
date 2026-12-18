import { useState } from 'react'
import { HONEYPOT_DEFECTS } from '../lib/stakeholder'

type DefectStatus = 'pending' | 'caught' | 'missed'

export function AuditorScorecardPanel() {
  const [advisoryOnly, setAdvisoryOnly] = useState(false)
  const [simRate, setSimRate] = useState(100)
  const [recall, setRecall] = useState(100)
  const [statuses, setStatuses] = useState<Record<string, DefectStatus>>({})
  const [historyBars, setHistoryBars] = useState<number[]>([
    100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100,
  ])
  const [eventLog, setEventLog] = useState(
    'Gate enforcing. Last run passed 25 of 25 honeypots.',
  )

  function handleRunSuite() {
    const total = HONEYPOT_DEFECTS.length
    const caughtTarget = Math.round((simRate / 100) * total)
    const nextStatuses: Record<string, DefectStatus> = {}

    HONEYPOT_DEFECTS.forEach((d, idx) => {
      nextStatuses[d.id] = idx < caughtTarget ? 'caught' : 'missed'
    })

    const nextRecall = Math.round((caughtTarget / total) * 100)
    setStatuses(nextStatuses)
    setRecall(nextRecall)
    setHistoryBars((prev) => [...prev.slice(1), nextRecall])

    if (nextRecall < 98) {
      setAdvisoryOnly(true)
      setEventLog(
        `Kill switch tripped! Recall ${nextRecall}% (< 98% threshold). Passed ${caughtTarget} of ${total} honeypots; switched to advisory only.`,
      )
    } else {
      setEventLog(
        `Gate enforcing. Last run passed ${caughtTarget} of ${total} honeypots (${nextRecall}% recall).`,
      )
    }
  }

  return (
    <section className="demo-sandbox" aria-labelledby="scorecard-title">
      <div className="demo-section-head">
        <h3 id="scorecard-title">Public Auditor Scorecard &amp; Global Kill Switch</h3>
        <span className="demo-data-badge">Simulated recall</span>
        <p>Measures auditor recall continuously with planted defects and a one-click dry mode.</p>
      </div>

      <div className={`kill-switch-banner ${advisoryOnly ? 'is-advisory' : 'is-enforcing'}`}>
        <div>
          <strong>
            {advisoryOnly
              ? 'Advisory only: Auto-merge paused'
              : 'Enforcing: Tier 0 and 1 may auto-merge'}
          </strong>
          <p>
            Honeypot recall is {recall}% against a 98% threshold.
          </p>
        </div>
        <button
          type="button"
          className="button button-secondary"
          onClick={() => {
            setAdvisoryOnly((prev) => !prev)
            setEventLog(
              advisoryOnly
                ? `Operator re-enabled enforcing mode (recall ${recall}%).`
                : 'Operator switched gate to advisory-only dry mode.',
            )
          }}
        >
          {advisoryOnly ? 'Re-enable enforcing' : 'Switch to advisory only'}
        </button>
      </div>

      <div className="metric-tiles metric-tiles-6">
        <div className="metric-tile">
          <span>Honeypot recall</span>
          <strong className={recall < 98 ? 'text-danger' : 'text-ok'}>{recall}%</strong>
        </div>
        <div className="metric-tile">
          <span>Clean PRs at Tier 0 or 1</span>
          <strong>9 of 10</strong>
        </div>
        <div className="metric-tile">
          <span>Auto-merge revert rate</span>
          <strong>0.8%</strong>
        </div>
        <div className="metric-tile">
          <span>Human override rate</span>
          <strong>6%</strong>
        </div>
        <div className="metric-tile">
          <span>Proof flake rate</span>
          <strong>2.1%</strong>
        </div>
        <div className="metric-tile">
          <span>Cost per audit</span>
          <strong>$1.48</strong>
        </div>
      </div>

      <div className="honeypot-chart-box">
        <div className="honeypot-chart-head">
          <span>Honeypot recall, last 14 nights</span>
          <span>98% threshold</span>
        </div>
        <div className="honeypot-bars" aria-label="14-night honeypot recall history">
          {historyBars.map((val, idx) => (
            <div
              key={idx}
              className={`honeypot-bar ${val < 98 ? 'is-low' : ''}`}
              style={{ height: `${Math.max(20, val)}%` }}
              title={`Night ${idx + 1}: ${val}%`}
            />
          ))}
        </div>
      </div>

      <div className="honeypot-runner">
        <div className="slider-row">
          <span>Simulated detection rate</span>
          <input
            type="range"
            min={50}
            max={100}
            value={simRate}
            onChange={(e) => setSimRate(Number(e.target.value))}
          />
          <strong>{simRate}%</strong>
        </div>
        <button type="button" className="button button-primary" onClick={handleRunSuite}>
          Run honeypot suite
        </button>
      </div>

      <div className="honeypot-list-box">
        <div className="honeypot-chart-head">
          <strong>Planted defects ({HONEYPOT_DEFECTS.length})</strong>
          <span>backend · frontend · full stack</span>
        </div>
        <ul className="honeypot-list">
          {HONEYPOT_DEFECTS.map((defect) => {
            const st = statuses[defect.id] ?? 'pending'
            return (
              <li key={defect.id} className="honeypot-row">
                <span className="honeypot-title">{defect.title}</span>
                <span className="honeypot-meta">
                  <span>{defect.area}</span>
                  <span>{defect.severity}</span>
                  <span className={`honeypot-pill honeypot-${st}`}>{st}</span>
                </span>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="demo-callout" role="status">
        <strong>Event log:</strong> {eventLog}
      </div>
    </section>
  )
}

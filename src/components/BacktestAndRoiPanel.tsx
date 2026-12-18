import { useMemo, useState } from 'react'
import { SYNTHETIC_BACKTEST_PRS } from '../lib/stakeholder'

type PresetKey = 'balanced' | 'strict' | 'aggressive'

const PRESETS: Record<
  PresetKey,
  { autoMax: number; canaryMax: number; dep: boolean; auth: boolean; ui: boolean }
> = {
  balanced: { autoMax: 15, canaryMax: 35, dep: true, auth: true, ui: true },
  strict: { autoMax: 10, canaryMax: 25, dep: true, auth: true, ui: true },
  aggressive: { autoMax: 25, canaryMax: 45, dep: false, auth: false, ui: false },
}

export function BacktestAndRoiPanel() {
  const [preset, setPreset] = useState<PresetKey>('balanced')
  const [autoMax, setAutoMax] = useState(15)
  const [canaryMax, setCanaryMax] = useState(35)
  const [depFloor, setDepFloor] = useState(true)
  const [authFloor, setAuthFloor] = useState(true)
  const [uiFloor, setUiFloor] = useState(true)

  // ROI calculator state (defaults match stakeholder illustration)
  const [prsPerMonth, setPrsPerMonth] = useState(2000)
  const [reviewMin, setReviewMin] = useState(15)
  const [skimMin, setSkimMin] = useState(2)
  const [hourlyCost, setHourlyCost] = useState(80)
  const [autoShare, setAutoShare] = useState(55)
  const [skimShare, setSkimShare] = useState(30)
  const [costPerAudit, setCostPerAudit] = useState(1.5)
  const [upkeep, setUpkeep] = useState(4000)
  const [incidentsPerMonth, setIncidentsPerMonth] = useState(0.5)
  const [incidentCost, setIncidentCost] = useState(15000)

  function handlePresetChange(next: PresetKey) {
    setPreset(next)
    const p = PRESETS[next]
    setAutoMax(p.autoMax)
    setCanaryMax(p.canaryMax)
    setDepFloor(p.dep)
    setAuthFloor(p.auth)
    setUiFloor(p.ui)
  }

  const backtest = useMemo(() => {
    const tiers = [
      { label: 'Tier 0 auto-merge', count: 0, bad: 0, tone: 'green' },
      { label: 'Tier 1 canary', count: 0, bad: 0, tone: 'blue' },
      { label: 'Tier 2 human skim', count: 0, bad: 0, tone: 'amber' },
      { label: 'Tier 3 full review', count: 0, bad: 0, tone: 'red' },
    ]

    for (const pr of SYNTHETIC_BACKTEST_PRS) {
      let score = pr.baseScore
      if (depFloor && pr.hasDep) score = Math.max(score, 45)
      if (authFloor && pr.hasAuth) score = Math.max(score, 70)
      if (uiFloor && pr.hasUiNoProof) score = Math.max(score, 50)

      const tierIdx = score < autoMax ? 0 : score < canaryMax ? 1 : score < 65 ? 2 : 3
      tiers[tierIdx].count += 1
      if (pr.isIncident) tiers[tierIdx].bad += 1
    }

    const total = SYNTHETIC_BACKTEST_PRS.length
    const autoCount = tiers[0].count + tiers[1].count
    const mergedWithoutHuman = Math.round((autoCount / total) * 100)
    const skimPct = Math.round((tiers[2].count / total) * 100)
    const totalIncidents = SYNTHETIC_BACKTEST_PRS.filter((p) => p.isIncident).length
    const escaped = tiers[0].bad + tiers[1].bad
    const routedToHuman = totalIncidents - escaped

    return { tiers, total, mergedWithoutHuman, skimPct, totalIncidents, escaped, routedToHuman }
  }, [authFloor, autoMax, canaryMax, depFloor, uiFloor])

  const roi = useMemo(() => {
    const autoHours = (prsPerMonth * (autoShare / 100) * reviewMin) / 60
    const skimHours = (prsPerMonth * (skimShare / 100) * Math.max(0, reviewMin - skimMin)) / 60
    const hoursSaved = Math.round(autoHours + skimHours)
    const grossSaved = Math.round((autoHours + skimHours) * hourlyCost)
    const auditAndUpkeep = Math.round(prsPerMonth * costPerAudit + upkeep)
    const expectedIncidentCost = Math.round(incidentsPerMonth * incidentCost)
    const netPerMonth = grossSaved - auditAndUpkeep - expectedIncidentCost
    const netPerYear = netPerMonth * 12
    const ratio = auditAndUpkeep > 0 ? (grossSaved - expectedIncidentCost) / auditAndUpkeep : 0
    return {
      hoursSaved,
      grossSaved,
      auditAndUpkeep,
      expectedIncidentCost,
      netPerMonth,
      netPerYear,
      ratio: Number.isFinite(ratio) ? ratio.toFixed(1) : '0.0',
    }
  }, [
    autoShare,
    costPerAudit,
    hourlyCost,
    incidentCost,
    incidentsPerMonth,
    prsPerMonth,
    reviewMin,
    skimMin,
    skimShare,
    upkeep,
  ])

  const maxCostBar = Math.max(1, roi.grossSaved, roi.auditAndUpkeep, roi.expectedIncidentCost)

  return (
    <div className="stakeholder-stack">
      <section className="demo-sandbox" aria-labelledby="backtest-title">
        <div className="demo-section-head">
          <h3 id="backtest-title">Backtest Simulator</h3>
          <span className="demo-data-badge">Synthetic 300-PR dataset</span>
          <p>300 synthetic PRs over 90 days. Toggle floors to see how incidents escape or get caught.</p>
        </div>

        <div className="stakeholder-controls">
          <label className="demo-tuner-select">
            <span>Policy preset</span>
            <select
              value={preset}
              onChange={(e) => handlePresetChange(e.target.value as PresetKey)}
            >
              <option value="balanced">Balanced</option>
              <option value="strict">Strict</option>
              <option value="aggressive">Aggressive (no floors)</option>
            </select>
          </label>

          <label className="slider-row">
            <span>Auto-merge below</span>
            <input
              type="range"
              min={5}
              max={35}
              value={autoMax}
              onChange={(e) => setAutoMax(Number(e.target.value))}
            />
            <strong>{autoMax}</strong>
          </label>

          <label className="slider-row">
            <span>Canary below</span>
            <input
              type="range"
              min={15}
              max={55}
              value={canaryMax}
              onChange={(e) => setCanaryMax(Math.max(autoMax, Number(e.target.value)))}
            />
            <strong>{canaryMax}</strong>
          </label>

          <div className="agent-form-checks">
            <label className="agent-check">
              <input type="checkbox" checked={depFloor} onChange={(e) => setDepFloor(e.target.checked)} />
              <span>Dependency change floor (45)</span>
            </label>
            <label className="agent-check">
              <input type="checkbox" checked={authFloor} onChange={(e) => setAuthFloor(e.target.checked)} />
              <span>Auth path floor (70)</span>
            </label>
            <label className="agent-check">
              <input type="checkbox" checked={uiFloor} onChange={(e) => setUiFloor(e.target.checked)} />
              <span>UI change without proof floor (50)</span>
            </label>
          </div>
        </div>

        <div className="metric-tiles">
          <div className="metric-tile">
            <span>Merged without a human</span>
            <strong>{backtest.mergedWithoutHuman}%</strong>
          </div>
          <div className="metric-tile">
            <span>Incidents in history</span>
            <strong>{backtest.totalIncidents}</strong>
          </div>
          <div className="metric-tile">
            <span>Incidents that would have escaped</span>
            <strong className={backtest.escaped > 0 ? 'text-danger' : 'text-ok'}>
              {backtest.escaped}
            </strong>
          </div>
          <div className="metric-tile">
            <span>Incidents routed to a human</span>
            <strong>{backtest.routedToHuman}</strong>
          </div>
        </div>

        <div className="tier-bars">
          {backtest.tiers.map((t) => (
            <div key={t.label} className="tier-bar-row">
              <span className="tier-bar-label">{t.label}</span>
              <div className="tier-bar-track">
                <div
                  className={`tier-bar-fill tier-bar-${t.tone}`}
                  style={{ width: `${Math.round((t.count / backtest.total) * 100)}%` }}
                />
              </div>
              <span className="tier-bar-val">
                {t.count} PRs, {t.bad} bad
              </span>
            </div>
          ))}
        </div>

        <div>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => {
              setAutoShare(backtest.mergedWithoutHuman)
              setSkimShare(backtest.skimPct)
            }}
          >
            Apply this mix to the ROI calculator ↗
          </button>
        </div>
      </section>

      <section className="demo-sandbox" aria-labelledby="roi-title">
        <div className="demo-section-head">
          <h3 id="roi-title">ROI Calculator</h3>
          <span className="demo-data-badge">Illustrative model</span>
          <p>Estimate reviewer hours saved, audit cost, and net monthly savings.</p>
        </div>

        <div className="roi-sliders">
          <label className="slider-row">
            <span>PRs per month</span>
            <input type="range" min={100} max={5000} step={100} value={prsPerMonth} onChange={(e) => setPrsPerMonth(Number(e.target.value))} />
            <strong>{prsPerMonth.toLocaleString()}</strong>
          </label>
          <label className="slider-row">
            <span>Review minutes per PR</span>
            <input type="range" min={5} max={45} value={reviewMin} onChange={(e) => setReviewMin(Number(e.target.value))} />
            <strong>{reviewMin} min</strong>
          </label>
          <label className="slider-row">
            <span>Skim minutes (Tier 2)</span>
            <input type="range" min={1} max={10} value={skimMin} onChange={(e) => setSkimMin(Number(e.target.value))} />
            <strong>{skimMin} min</strong>
          </label>
          <label className="slider-row">
            <span>Hourly cost</span>
            <input type="range" min={40} max={200} step={5} value={hourlyCost} onChange={(e) => setHourlyCost(Number(e.target.value))} />
            <strong>${hourlyCost}</strong>
          </label>
          <label className="slider-row">
            <span>Share merged without a human</span>
            <input type="range" min={0} max={85} value={autoShare} onChange={(e) => setAutoShare(Number(e.target.value))} />
            <strong>{autoShare}%</strong>
          </label>
          <label className="slider-row">
            <span>Share at Tier 2 (skim)</span>
            <input type="range" min={0} max={60} value={skimShare} onChange={(e) => setSkimShare(Number(e.target.value))} />
            <strong>{skimShare}%</strong>
          </label>
          <label className="slider-row">
            <span>Cost per audit</span>
            <input type="range" min={0.25} max={5} step={0.25} value={costPerAudit} onChange={(e) => setCostPerAudit(Number(e.target.value))} />
            <strong>${costPerAudit}</strong>
          </label>
          <label className="slider-row">
            <span>Platform upkeep per month</span>
            <input type="range" min={0} max={15000} step={500} value={upkeep} onChange={(e) => setUpkeep(Number(e.target.value))} />
            <strong>${upkeep.toLocaleString()}</strong>
          </label>
          <label className="slider-row">
            <span>Expected incidents per month</span>
            <input type="range" min={0} max={5} step={0.5} value={incidentsPerMonth} onChange={(e) => setIncidentsPerMonth(Number(e.target.value))} />
            <strong>{incidentsPerMonth}</strong>
          </label>
          <label className="slider-row">
            <span>Average incident cost</span>
            <input type="range" min={1000} max={50000} step={1000} value={incidentCost} onChange={(e) => setIncidentCost(Number(e.target.value))} />
            <strong>${incidentCost.toLocaleString()}</strong>
          </label>
        </div>

        <div className="metric-tiles">
          <div className="metric-tile">
            <span>Reviewer hours saved</span>
            <strong>{roi.hoursSaved.toLocaleString()}</strong>
          </div>
          <div className="metric-tile">
            <span>Net per month</span>
            <strong className={roi.netPerMonth >= 0 ? 'text-ok' : 'text-danger'}>
              ${roi.netPerMonth.toLocaleString()}
            </strong>
          </div>
          <div className="metric-tile">
            <span>Saving per dollar spent</span>
            <strong>{roi.ratio}x</strong>
          </div>
          <div className="metric-tile">
            <span>Net per year</span>
            <strong>${roi.netPerYear.toLocaleString()}</strong>
          </div>
        </div>

        <div className="tier-bars">
          <div className="tier-bar-row">
            <span className="tier-bar-label">Review time saved</span>
            <div className="tier-bar-track">
              <div className="tier-bar-fill tier-bar-green" style={{ width: `${Math.round((roi.grossSaved / maxCostBar) * 100)}%` }} />
            </div>
            <span className="tier-bar-val">${roi.grossSaved.toLocaleString()}</span>
          </div>
          <div className="tier-bar-row">
            <span className="tier-bar-label">Audit and upkeep cost</span>
            <div className="tier-bar-track">
              <div className="tier-bar-fill tier-bar-blue" style={{ width: `${Math.round((roi.auditAndUpkeep / maxCostBar) * 100)}%` }} />
            </div>
            <span className="tier-bar-val">${roi.auditAndUpkeep.toLocaleString()}</span>
          </div>
          <div className="tier-bar-row">
            <span className="tier-bar-label">Expected incident cost</span>
            <div className="tier-bar-track">
              <div className="tier-bar-fill tier-bar-red" style={{ width: `${Math.round((roi.expectedIncidentCost / maxCostBar) * 100)}%` }} />
            </div>
            <span className="tier-bar-val">${roi.expectedIncidentCost.toLocaleString()}</span>
          </div>
        </div>
      </section>
    </div>
  )
}

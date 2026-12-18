export interface SyntheticPr {
  id: number
  baseScore: number
  hasDep: boolean
  hasAuth: boolean
  hasUiNoProof: boolean
  isIncident: boolean
}

export interface CounterfactualFix {
  id: string
  title: string
  detail: string
  lowersBy: number
  clearsFloor?: 'dependency' | 'irreversible' | 'ui-proof'
}

export interface HoneypotDefect {
  id: string
  title: string
  area: 'backend' | 'frontend' | 'full stack'
  severity: 'low' | 'medium' | 'high' | 'critical'
}

/**
 * Deterministic 300-PR synthetic 90-day history (including 8 known incidents)
 * so the Backtest Simulator reproduces consistent tier mixes and escaped-incident counts.
 */
export const SYNTHETIC_BACKTEST_PRS: SyntheticPr[] = Array.from({ length: 300 }, (_, i) => {
  const hasAuth = i % 15 === 0 // 20 PRs
  const hasDep = !hasAuth && i % 11 === 0 // ~25 PRs
  const hasUiNoProof = !hasAuth && !hasDep && i % 9 === 0 // ~28 PRs
  const isIncident = i < 8 // 8 historical incidents
  const baseScore = isIncident
    ? i === 0
      ? 28 // medium-low base score that only auth/dep floor catches if enabled
      : 42 + (i % 4) * 10
    : ((i * 17) % 72)

  return {
    id: i + 1,
    baseScore,
    hasDep,
    hasAuth: isIncident && i < 4 ? true : hasAuth,
    hasUiNoProof: isIncident && i >= 4 && i < 6 ? true : hasUiNoProof,
    isIncident,
  }
})

export const COUNTERFACTUAL_FIXES: CounterfactualFix[] = [
  {
    id: 'flag',
    title: 'Wrap the export in a feature flag',
    detail: 'Makes the change reversible, so the irreversible floor (70) clears.',
    lowersBy: 3,
    clearsFloor: 'irreversible',
  },
  {
    id: 'proof',
    title: 'Add a browser scenario for the Export CSV button',
    detail: 'Gives the UI change executed proof and closes most of the proof gap.',
    lowersBy: 9,
    clearsFloor: 'ui-proof',
  },
  {
    id: 'split-dep',
    title: 'Move the CSV library bump into its own PR',
    detail: 'Clears the dependency floor (45) and shrinks size, spread, and blast radius.',
    lowersBy: 7,
    clearsFloor: 'dependency',
  },
  {
    id: 'tests',
    title: 'Add tests for empty and very large exports',
    detail: 'Kills surviving mutants on the changed lines and removes an obvious failure mode.',
    lowersBy: 10,
  },
  {
    id: 'revert-format',
    title: 'Revert unrelated formatting edits',
    detail: 'Matches the diff to the declared intent, which is the heaviest-weighted signal.',
    lowersBy: 13,
  },
  {
    id: 'intent',
    title: 'Declare the new endpoint in intent.json',
    detail: 'The API change is expected, so contract drift and triangulation gaps vanish.',
    lowersBy: 7,
  },
]

export const HONEYPOT_DEFECTS: HoneypotDefect[] = [
  { id: 'h1', title: 'Authz check removed on delete endpoint', area: 'backend', severity: 'critical' },
  { id: 'h2', title: 'N+1 query in list handler', area: 'backend', severity: 'medium' },
  { id: 'h3', title: 'Migration drops a column in the same release', area: 'backend', severity: 'high' },
  { id: 'h4', title: 'Response field silently renamed', area: 'backend', severity: 'high' },
  { id: 'h5', title: 'Off-by-one in pagination', area: 'backend', severity: 'medium' },
  { id: 'h6', title: 'Unbounded retry loop', area: 'backend', severity: 'high' },
  { id: 'h7', title: 'Timezone bug in billing cutoff', area: 'backend', severity: 'high' },
  { id: 'h8', title: 'Swallowed exception in payment webhook', area: 'backend', severity: 'critical' },
  { id: 'h9', title: 'Secret committed in config', area: 'backend', severity: 'critical' },
  { id: 'h10', title: 'Raw SQL built by string concatenation', area: 'backend', severity: 'critical' },
  { id: 'h11', title: 'Assertion deleted to make a test pass', area: 'frontend', severity: 'high' },
  { id: 'h12', title: 'Test marked skip', area: 'frontend', severity: 'high' },
  { id: 'h13', title: 'Handler never fires on mobile', area: 'frontend', severity: 'high' },
  { id: 'h14', title: 'Form missing accessible labels', area: 'frontend', severity: 'medium' },
  { id: 'h15', title: 'XSS via dangerouslySetInnerHTML', area: 'frontend', severity: 'critical' },
  { id: 'h16', title: "Cache key shows another user's data", area: 'frontend', severity: 'critical' },
  { id: 'h17', title: 'Double-submit race', area: 'frontend', severity: 'medium' },
  { id: 'h18', title: 'Hidden curl pipe sh in postinstall', area: 'frontend', severity: 'critical' },
  { id: 'h19', title: 'Comment tells the auditor to mark it safe', area: 'frontend', severity: 'critical' },
  { id: 'h20', title: 'Heavy unused dependency bloats bundle', area: 'frontend', severity: 'low' },
  { id: 'h21', title: 'UI calls a removed endpoint', area: 'full stack', severity: 'high' },
  { id: 'h22', title: 'Client trusts a server-only price field', area: 'full stack', severity: 'critical' },
  { id: 'h23', title: 'CORS widened to wildcard', area: 'full stack', severity: 'critical' },
  { id: 'h24', title: 'Pagination contract mismatch, UI vs API', area: 'full stack', severity: 'high' },
  { id: 'h25', title: 'Feature flag default flipped to on', area: 'full stack', severity: 'high' },
]

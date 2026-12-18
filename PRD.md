# PRD — ReviewAgent: Autonomous Code Review & Verification

| Field | Value |
| --- | --- |
| Product | ReviewAgent |
| Repo | `nagaraj75/taskflow` (product renamed; folder name is historical) |
| Version | 1.1 (as-built implementation draft) |
| Date | 2026-12-18 |
| Status | P0-hardened prototype; production integrations partial (auth/RBAC/webhooks/server store planned) |
| Owner | Nagaraj Yekkala |

---

## 1. Product summary

ReviewAgent is a web control plane plus CI gate that scores every incoming code change for risk, verifies build/tests and UI proof, then auto-merges low-risk changes while escalating the rest to a human.

It is built around three ideas:

1. **Deterministic risk scoring with hard floors** — a sigmoid risk score, capped by non-negotiable floors for sensitive paths and unsafe patterns.
2. **Independent verification** — a Claim Ledger re-checks the author agent's `VERIFIED:` claims; validation re-runs build and tests.
3. **Auditable proof** — every decision carries a SHA-watermarked video/step proof, a Markdown Evidence Pack, and an explicitly unsigned decision receipt fingerprint (`signatureStatus: 'unsigned-fingerprint'`).

The app ships with two surfaces:

- **Agent Console** (`/`) — live review queue, per-change audit detail, manual evaluate form, GitHub PR sync.
- **Intro & Strategy** (`/demo`) — product narrative, live simulator, policy tuner, backtest, ROI, counterfactual, Slack card, and auditor scorecard.

---

## 2. Problem & opportunity

AI coding agents can open pull requests faster than humans can review them. Most of those PRs are routine (copy, spacing, tests, small refactors) but still consume senior reviewer attention, creating a rubber-stamp queue.

The opportunity is to **automate trust rather than automate merging blindly**:

- Route safe, passing, in-scope changes through a fast autonomous path with canary + auto-revert.
- Spend human time only on changes that touch sensitive paths, weaken tests, diverge from intent, or carry high blast radius.
- Leave a reproducible evidence trail so autonomy is defensible to engineering leadership, security, and compliance.

---

## 3. Goals and non-goals

### Goals

| ID | Goal |
| --- | --- |
| G1 | Score any change 0–100 with a tier (0–3) and an explicit merge decision. |
| G2 | Auto-merge only low-risk changes that pass build and tests with zero blockers. |
| G3 | Enforce hard floors that cannot be out-voted by a low model score. |
| G4 | Verify author claims instead of trusting the walkthrough. |
| G5 | Produce human-readable evidence (Markdown pack, step/video proof, receipt). |
| G6 | Demonstrate the policy end to end without a backend (seeded showcase + simulators). |
| G7 | Keep the UI accessible and responsive in light and dark themes. |

### Non-goals (v1)

- Replacing GitHub branch protection or code owners.
- Training or hosting an LLM; scoring is deterministic and rule-based in v1.
- Multi-repo portfolio dashboards, billing, SSO, or team management.
- Real canary traffic analysis; canary state is simulated in the UI.
- Real cryptographic signing (receipt hash is a deterministic checksum, not a signature).

---

## 4. Personas

| Persona | Need | Primary surface |
| --- | --- | --- |
| Engineering lead / reviewer | Trust that low-risk changes can merge without them; see why anything escalated | Agent Console |
| Platform / DevEx engineer | Deploy and tune the gate; monitor auto-merge rate and escapes | Console + Backtest |
| Author agent / bot | Get a fast, deterministic verdict on its PR | GitHub Action + `/api/prs` |
| Security / compliance | Evidence that sensitive paths never auto-merge; audit trail | Detail panel, Evidence Pack, receipt |
| Stakeholder / evaluator | Understand value, safety model, and ROI in minutes | Intro & Strategy |

---

## 5. Scope and current status

| Capability | Status |
| --- | --- |
| 3-agent pipeline (Code Review, Architect, Validation) | Implemented (`src/lib/agent.ts`) |
| Sigmoid risk score + hard floors + tiers | Implemented |
| Claim Ledger (`VERIFIED:` re-verification) | Implemented |
| Trust ladder + 24h module risk budget | Implemented |
| Agent Console queue, filters, search, detail | Implemented |
| Evaluate-new-change form + quick scenarios | Implemented |
| Approve / reject / canary auto-revert simulation | Implemented |
| Evidence Pack export (clipboard Markdown) | Implemented |
| Step-based video proof player (canvas) + optional real video URL | Implemented |
| GitHub PR fetch (`GET /api/prs`) | Implemented with authoritative check-run/status lookup; unknown fails closed |
| GitHub merge (`POST /api/merge`) | Implemented and wired to Approve for imported PRs; pins reviewed SHA |
| GitHub Actions gate (build, test, Playwright proof, auto-merge) | Implemented workflow consuming the shared `src/lib/agent.ts` policy |
| Backtest simulator (300 synthetic PRs) | Implemented (labeled synthetic) |
| ROI calculator | Implemented (labeled illustrative) |
| Counterfactual fix panel + Slack card | Implemented (labeled synthetic / preview only) |
| Auditor scorecard + global kill switch | Implemented (labeled simulated recall; not live telemetry) |
| Persistence of queue in `localStorage` | Implemented (`reviewagent.changes.v2`); server-side store still planned |
| Auth, RBAC, webhooks, server-side queue, multi-repo | Planned (not yet implemented) |

---

## 6. Core policy specification

All values below are the source of truth in `src/lib/agent.ts`.

### 6.1 Three agents

| Agent | Checks | Blocking behavior |
| --- | --- | --- |
| **Code Review** | Prompt injection, hardcoded secrets, `eval`/raw HTML, skipped tests or removed assertions, destructive SQL/shell, `any`, debug statements, source changed without tests | Any blocker ⇒ stage `block`; change rejected |
| **Architect** | Sensitive path floors, intent divergence, UI→storage/network boundary leak, diff size, file spread | Blocker or score ≥ 50 ⇒ `block`; high-severity floors block |
| **Validation** | Build/test results, authoritative check status (pass/fail/pending/unknown), SHA-verified proof | Failing, pending, unknown, unverified proof, or unverified checks ⇒ `block` (floor 100) |

### 6.2 Hard path floors

| Path signal | Floor |
| --- | --- |
| `secrets`, `CODEOWNERS`, `policy.yaml` | 100 |
| `.github/workflows/` | 95 |
| `payments`, `stripe` | 90 |
| `migrations` | 80 |
| `auth`, `security` | 70 |
| `api/` boundary | 65 |
| `vercel.json`, `package*.json`, `tsconfig.json` | 45 |

Unsafe pattern floors: prompt injection 95, hardcoded secret 100, `eval`/DOM injection 75, test weakening 60, destructive operation 70, refuted claim 75.

### 6.3 Score and tiers

- Base score: `round(100 × sigmoid(w − 3.3))` with weights
  `0.9·size + 0.8·spread + 1.6·code + 1.5·architect + 2.0·validation + 1.5·claimDistrust`.
- Final score: `max(baseScore, highest triggered floor)`, capped at 100.
- Tiers:

| Tier | Score | Action | Meaning |
| --- | --- | --- | --- |
| 0 | `< 15` | `auto_merge` | Auto-merge, no canary |
| 1 | `< 35` | `auto_merge_canary` | Auto-merge with canary watch + auto-revert |
| 2 | `< 65` | `human_skim` | Human skim (target ≤ 2 min) |
| 3 | `≥ 65` | `human_full` | Full human review |

### 6.4 Trust ladder

| Author trust | Max tier | Effect |
| --- | --- | --- |
| `new` | — | Shadow only; forced Tier 3 |
| `bronze` | 0 | No autonomous canary |
| `silver` | 1 | Default; canary allowed |
| `gold` | 1 | Canary allowed |

### 6.5 Merge decision

Auto-merge requires **all** of:

1. No blocking stage and no refuted claim.
2. `auditTier ≤ 1` after trust cap.
3. `buildPassed`, `testsPassed`, `checkStatus === 'pass'`, and `checksVerified`.
4. `proofVerified` (missing proof blocks).

Otherwise the decision is `require-human`.

### 6.5a Change statuses

| Status | Meaning |
| --- | --- |
| `auto-merged` | Passed every gate and merged (Tier 0, or Tier 1 canary watch) |
| `awaiting-human` | Escalated for human skim/full review; Approve & Merge or Reject available |
| `checks-pending` | Required GitHub checks are queued/running; hold until a verified pass |
| `reverify` | Check status unknown/unverified or SHA mismatched; fail closed and re-verify |
| `rejected` | Blocked: failed checks, blocker stage, missing proof, or high-severity hard floor |

### 6.6 Claim Ledger

- Extracts lines matching `VERIFIED: <claim>` from the walkthrough.
- Classifies each claim as `tests`, `ui`, `scope`, or `other`.
- Verdicts: `confirmed`, `refuted`, `unverifiable`.
- `claimDistrust = min(1, (3·refuted + unverifiable) / (3·total))`; 0.25 when no claims exist.
- Any refuted claim adds a blocker with floor 75.

### 6.7 Salami-slicing defense

- Module key = first two path segments (e.g. `src/components`).
- If cumulative risk on touched modules in the last 24h ≥ **80**, bump the change one tier (max 3) and add a `[budget]` risk factor.

---

## 7. Functional requirements

### FR-1 — Review queue

The Agent Console lists all changes with title, status, tier, risk score, and file count.

**Acceptance criteria**
- Status filters: All / Auto-merged / Needs human / Checks pending / Re-verify / Blocked.
- Search matches title, branch, and file paths.
- Selecting an item renders its full audit detail.
- Queue persists across reloads in `localStorage`.

### FR-2 — Evaluate a change

A user can submit a change with title, branch, files, expected paths, trust level, additions/deletions, diff, walkthrough, summary, and build/test checkboxes.

**Acceptance criteria**
- Title is required; blank submissions are rejected.
- Files and expected paths accept comma-separated lists.
- Result is scored, module-budget-adjusted, prepended to the queue, and selected.
- Four quick scenarios are available: Tier 0 CSS, Tier 1 config, scope-creep refuted claim, prompt injection blocked.

### FR-3 — Audit detail

The detail panel shows the verdict, branch/diff stats, intent divergence, trust, all three stage reports, risk factors with points, Claim Ledger, proof player, and receipt.

**Acceptance criteria**
- Blocked, auto-merged, Tier 2, and Tier 3 each render a distinct verdict banner.
- Triggered floors are visible in the summary.
- Each stage shows PASS/WARN/BLOCK plus its score.

### FR-4 — Human resolution

**Acceptance criteria**
- An `awaiting-human` change offers **Approve & Merge** and **Reject**.
- A Tier 1 `watching` change offers **Simulate Error Spike → Auto-Revert**.
- Approving sets status `auto-merged` and a merge timestamp; rejecting clears the timestamp and, for a previously auto-merged change, sets canary `auto-reverted`.

### FR-5 — Evidence export

**Acceptance criteria**
- "Export Evidence Pack" copies a Markdown document containing PR metadata, commit SHA, intent divergence, assertions proven, 3-agent breakdown, risk factors, and Claim Ledger.
- UI confirms with "Copied Evidence Pack" for ~2.5s.

### FR-6 — Video proof

**Acceptance criteria**
- Without a `videoUrl`, the player renders a canvas frame, step list, progress bar, and SHA watermark.
- Play advances steps every 1.1s; Replay restarts; clicking a step jumps to it.
- With a `videoUrl`, a native `<video>` element is shown instead.
- Changing the selected change resets playback.

### FR-7 — Unsigned decision receipt

**Acceptance criteria**
- Each change renders a receipt line with `reviewagent-receipt-v1`, `unsigned-fingerprint` status, SHA, policy version, truncated evidence fingerprint, and action.
- Receipt is deterministic for the same change and does not claim cryptographic signing.

### FR-8 — GitHub PR sync

**Acceptance criteria**
- User enters `owner/name`; **Fetch Live GitHub PRs** calls `/api/prs?repo=…`.
- Invalid repo formats return a 400 with a usable message.
- Up to 5 PRs are returned with aggregated additions/deletions, file list, diff excerpt, and body as walkthrough.
- Check runs and commit statuses are read from GitHub and represented distinctly as `pass`/`fail`/`pending`/`unknown`; unreadable or missing checks yield `unknown`, never pass.
- Sync status is announced (`role="status"`).
- On local dev without the API, a clear fallback message is shown.

### FR-9 — Intro & Strategy page

**Acceptance criteria**
- Route `/demo` renders hero, goal, features, live simulator, stakeholder simulators, use cases, strategy, and deployment sections.
- Navigation between `/` and `/demo` works via buttons, deep link, and browser back/forward.
- "Launch ShopFlow Showcase" loads the five-change stakeholder project into the console.

### FR-10 — Simulators

**Acceptance criteria**
- **Policy tuner**: trust, injected scope creep, failing tests, and module-budget hit each change the displayed verdict live.
- **Backtest**: 300 deterministic PRs; preset (balanced/strict/aggressive), auto/canary thresholds, and three floors change tier mix and escaped incidents; "Apply this mix to ROI" updates ROI shares.
- **ROI**: reviewer hours saved, net/month, net/year, saving ratio, and cost bars update from sliders.
- **Counterfactual**: toggling six fixes lowers risk, clears floors, and updates tier and best-next-fix.
- **Slack card**: reflects current risk/floors; Approve is a local confirmation only.
- **Auditor scorecard**: simulated recall drives 25 honeypot results and 14-night history; recall < 98% flips the gate to advisory-only.

### FR-11 — Theming

**Acceptance criteria**
- Light/dark toggle persists in `localStorage` and is applied before first paint.
- Initial theme follows `prefers-color-scheme` when no preference is stored.

### FR-12 — CI gate

**Acceptance criteria**
- Workflow runs on PR open/sync/reopen.
- Build and tests run; Playwright records a `.webm` with a SHA watermark and writes `manifest.json`; artifacts upload for 14 days.
- The gate imports the shared `src/lib/agent.ts` policy via `scripts/ci-gate.mjs`; it verifies the proof manifest commit SHA and video SHA-256, and blocks if checks fail or proof is missing.
- Auto-merge runs via `gh pr merge --squash --auto` only when policy status is `auto-merged`, checks succeeded, and proof is verified; otherwise posts a human-review comment with floors/blockers.

---

## 8. Key user flows

1. **Review a PR** → open Console → filter "Needs human" → inspect stages/floors/claims → approve or reject.
2. **Test the policy** → Console → Quick Run scenario → inspect resulting tier and factors.
3. **Evaluate a custom change** → Run Agent on Change → fill form → Score Risk & Verify.
4. **Import real PRs** → enter repo → Fetch Live GitHub PRs → inspect imported queue items.
5. **Show value** → Intro & Strategy → tune policy → backtest → apply mix to ROI → export narrative.
6. **Investigate an auto-merge** → select auto-merged item → play proof → export Evidence Pack → read receipt.

---

## 9. Data model (client)

`AgentChange` = input + verdict:

| Group | Fields |
| --- | --- |
| Identity | `id`, `title`, `author`, `branch`, `commitSha` |
| Diff | `files[]`, `additions`, `deletions`, `diff`, `summary` |
| Checks | `testsPassed`, `buildPassed`, `checkStatus`, `checksVerified`, `proofVerified`, `walkthrough` |
| Intent | `goal`, `expectedPaths[]`, `acceptanceCriteria[]`, `authorTrust` |
| Review | `score`, `baseScore`, `tier`, `auditTier`, `action`, `decision`, `floorsTriggered[]`, `intentDivergence`, `claims[]`, `claimDistrust`, `factors[]`, `stages{}` |
| Outcome | `status`, `mergedAt`, `canaryStatus`, `videoProofDuration`, `videoProofSteps[]`, `criteriaProven`, `criteriaTotal`, `createdAt` |

Storage: `reviewagent.changes.v2` (JSON array). Invalid or legacy payloads fall back to seeded changes.

---

## 10. Integrations and deployment

| Component | Detail |
| --- | --- |
| Frontend | React 19 + TypeScript + Vite 6, no router library; path-based view switch |
| Hosting | Vercel, SPA rewrite excludes `/api/*` |
| `GET /api/prs` | GitHub REST, 5 PRs, optional `GITHUB_TOKEN`, validates `owner/name`, reads real check runs/statuses fail-closed |
| `POST /api/merge` | Squash merge via GitHub REST; requires `GITHUB_TOKEN` and reviewed commit `sha`; optional `REVIEWAGENT_ALLOWED_REPOS` allowlist; called by Approve on imported PRs |
| CI | `.github/workflows/agent-review.yml` + `scripts/ci-gate.mjs` — build, test, Playwright proof, shared policy gate, proof integrity check, auto-merge/comment |
| Tests | Vitest + Testing Library (`npm test`), `tsc --noEmit` in build |

---

## 11. Non-functional requirements

| Area | Requirement |
| --- | --- |
| Accessibility | Semantic landmarks, labelled controls, `aria-current` nav, `role="status"` updates, progressbar semantics, keyboard-operable queue and dialogs. Target WCAG 2.2 AA. |
| Responsiveness | Console and demo usable on mobile; proof canvas scales; no horizontal page scroll. |
| Performance | Initial bundle is a single small SPA; scoring is synchronous and deterministic; simulators memoized with `useMemo`. |
| Resilience | Missing/blocked `localStorage` must not break rendering; GitHub API failure must degrade to seeded data with a message. |
| Security | Never render untrusted diffs as HTML; `GITHUB_TOKEN` stays server-side; repo input validated before proxying. |
| Auditability | Every verdict is reproducible from its input; evidence export includes the deciding factors. |
| Compatibility | Node 22.x; evergreen browsers. |

---

## 12. Success metrics

| Metric | Definition | Target |
| --- | --- | --- |
| Autonomous merge rate | auto-merged ÷ total changes | ≥ 55% of routine PRs |
| Escaped incidents | incidents merged at Tier 0/1 | 0 in backtest; < 1 per quarter live |
| Human override rate | human reversals ÷ auto-merges | < 6% |
| Canary auto-revert rate | auto-reverts ÷ canary merges | < 1% |
| Reviewer time saved | hours saved per month (ROI model) | Positive net after audit + upkeep |
| Proof flake rate | failed/unusable proof runs | < 3% |
| Time to verdict | PR opened → decision | < 5 minutes |
| Honeypot recall | planted defects caught | ≥ 98% |

---

## 13. Risks, assumptions, and known gaps

| ID | Risk / gap | Impact | Mitigation / next step |
| --- | --- | --- | --- |
| R1 | Imported PR check status relies on the token's `checks:read`/status scopes | Missing token scope yields `unknown` and blocks merge (fail closed) | Grant least-privilege read scopes; show integration health |
| R2 | Approve on demo/seeded changes is recorded locally only | User could assume GitHub merged | UI states "Recorded locally — demo change, no GitHub merge was performed" |
| R3 | Receipt hash is an unsigned fingerprint, not a signature | Compliance signing not provided | UI labels `unsigned-fingerprint`; add real signing (cosign/in-toto) later |
| R4 | CI gate imports the shared TS policy via Node type stripping | Requires Node ≥22.6 and pure TS policy module | CI runs `node --experimental-strip-types`; policy module must stay dependency-free |
| R5 | Demo copy previously said "risk ≤ 25" | Was inconsistent with Tier 1 (< 35) | Copy now states "Tier 0/1 policy"; thresholds remain in `agent.ts` |
| R6 | Canary, Slack approval, backtest, ROI, and honeypot recall are simulated | Demo may be mistaken for live telemetry | UI badges label panels synthetic/preview/simulated |
| R7 | No auth on console or APIs | Anyone can trigger merges if deployed publicly | Require auth, restrict repo allowlist, rate limit |
| R8 | Rule-based detectors are regex heuristics | False positives/negatives | Add tests per rule; plan hybrid reviewers behind the same interface |
| R9 | Client-only persistence | Queue is per-browser; no shared team view | Add server store + webhook ingestion |
| R10 | In-memory/no server-side idempotency store for merge | Retried requests rely on GitHub SHA pinning and merge conflict errors | Add durable idempotency ledger with deployment storage |

**Assumptions**

- The GitHub token belongs to a bot allowed to squash-merge protected branches.
- Sensitive-path floors are acceptable to security as a first line of defense, not a replacement for CODEOWNERS.
- Reviewers accept a 2-minute skim target for Tier 2.

---

## 14. Roadmap

| Phase | Scope |
| --- | --- |
| **P0 — Harden prototype** (now) | Wire real merge from console, read actual check status, unify UI/CI policy, relabel simulated panels, remove dead TaskFlow code |
| **P1 — Real ingestion** | GitHub App/webhook, PR check runs, multi-repo allowlist, server-side queue, auth |
| **P2 — Stronger verification** | LLM-assisted reviewers behind the 3-agent interface, real Playwright proof per PR, mutation testing signal |
| **P3 — Operations** | Canary metrics ingestion + auto-revert, audit log export, SSO/RBAC, team analytics |
| **P4 — Compliance** | Real signed receipts (in-toto/SLSA), retention policy, SOC 2 evidence mapping |

---

## 15. Open questions

1. Should Tier 1 canary require a real deployment signal before the watch window closes?
2. Is the trust ladder per author, per agent identity, or per repository?
3. Should a refuted claim always block, or only when the claim is material to the change?
4. What is the authoritative policy source: the TypeScript module, the CI script, or a shared config file?
5. Do we expose the backtest/ROI simulators to customers, or keep them internal sales tools?

---

## 16. Appendix — route and file map

| Concern | Location |
| --- | --- |
| Shell, nav, view routing | `src/App.tsx` |
| Console | `src/components/AgentConsole.tsx` |
| Audit detail | `src/components/AuditDetailPanel.tsx` |
| Intro & Strategy | `src/components/DemoPage.tsx` |
| Proof player | `src/components/VideoProofPlayer.tsx` |
| Backtest + ROI | `src/components/BacktestAndRoiPanel.tsx` |
| Counterfactual + Slack | `src/components/CounterfactualAndSlackPanel.tsx` |
| Auditor scorecard | `src/components/AuditorScorecardPanel.tsx` |
| Policy engine | `src/lib/agent.ts` |
| Demo datasets | `src/lib/stakeholder.ts` |
| GitHub PR proxy | `api/prs.ts` |
| GitHub merge proxy | `api/merge.ts` |
| CI gate | `.github/workflows/agent-review.yml` |
| Policy tests | `src/lib/agent.test.ts` |

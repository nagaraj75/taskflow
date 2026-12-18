// CI gate entry point. It imports the exact policy engine the UI uses so both
// surfaces always agree on floors, tiers, and merge decisions.
import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { evaluateAgentChange } from '../src/lib/agent.ts'

function git(command) {
  try {
    return execSync(command, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return ''
  }
}

function prMeta(prNumber) {
  if (!prNumber) return {}
  const raw = git(
    `gh pr view ${prNumber} --json title,body,headRefName,author --jq '{title: .title, body: .body, branch: .headRefName, author: .author.login}'`,
  )
  if (!raw) return {}
  try {
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

const baseSha = process.env.BASE_SHA || ''
const headSha = process.env.HEAD_SHA || ''
const prNumber = Number(process.env.PR_NUMBER || 0)
const checksPassed = process.env.CHECKS_OUTCOME === 'success'
const meta = prMeta(prNumber)

function verifyProof() {
  if (!headSha) return { verified: false, reason: 'missing head SHA' }
  const manifestPath = 'artifacts/proof/manifest.json'
  if (!existsSync(manifestPath)) return { verified: false, reason: 'manifest missing' }
  let manifest
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch {
    return { verified: false, reason: 'manifest unreadable' }
  }
  if (!manifest || manifest.commit !== headSha) {
    return { verified: false, reason: 'commit SHA mismatch' }
  }
  if (typeof manifest.video !== 'string' || !manifest.video || /[\\/]/.test(manifest.video)) {
    return { verified: false, reason: 'video file missing' }
  }
  const videoPath = `artifacts/proof/${manifest.video}`
  if (!existsSync(videoPath)) return { verified: false, reason: 'video file missing' }
  const videoHash = createHash('sha256').update(readFileSync(videoPath)).digest('hex')
  if (manifest.video_sha256 !== videoHash) {
    return { verified: false, reason: 'video hash mismatch' }
  }
  return { verified: true, reason: 'manifest + SHA-256 match' }
}

const proof = verifyProof()

const files = git(`git diff --name-only ${baseSha} ${headSha}`)
  .split('\n')
  .map((line) => line.trim())
  .filter(Boolean)

const numstat = git(`git diff --numstat ${baseSha} ${headSha}`)
const [additions, deletions] = numstat
  .split('\n')
  .filter(Boolean)
  .reduce(
    (sum, line) => {
      const [added, removed] = line.split('\t')
      return [sum[0] + (Number(added) || 0), sum[1] + (Number(removed) || 0)]
    },
    [0, 0],
  )

const diff = git(`git diff --unified=0 ${baseSha} ${headSha}`).slice(0, 12000)

const evaluated = evaluateAgentChange({
  id: `gh-pr-${prNumber}`,
  repo: process.env.GITHUB_REPOSITORY || '',
  prNumber,
  commitSha: headSha,
  title: meta.title || `PR #${prNumber}`,
  author: meta.author || 'github-user',
  branch: meta.branch || 'pr-branch',
  files,
  additions,
  deletions,
  testsPassed: checksPassed,
  buildPassed: checksPassed,
  // A failed run is already reported by the build/test checks; only assert a
  // verified pass when the CI step actually succeeded.
  ...(checksPassed ? { checkStatus: 'pass', checksVerified: true } : {}),
  proofVerified: proof.verified,
  diff,
  walkthrough: meta.body || '',
  summary: `CI gate evaluation for PR #${prNumber}.`,
})

const { review, status } = evaluated
const blockers = [
  review.stages.codeReview,
  review.stages.architect,
  review.stages.validation,
]
  .filter((stage) => stage.status === 'block')
  .map((stage) => stage.label)

const outputs = {
  status,
  score: String(review.score),
  tier: String(review.auditTier),
  action: review.action,
  decision: review.decision,
  floors: review.floorsTriggered.join('; ') || 'none',
  blockers: blockers.join('; ') || 'none',
  files: String(files.length),
  proof: proof.verified ? proof.reason : `blocked: ${proof.reason}`,
}

console.log('ReviewAgent CI gate:', JSON.stringify(outputs))
console.log(`Proof check: ${proof.verified ? 'passed' : 'failed'} (${proof.reason})`)

if (process.env.GITHUB_OUTPUT) {
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `${Object.entries(outputs)
      .map(([key, value]) => `${key}=${value}`)
      .join('\n')}\n`,
  )
}

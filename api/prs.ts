// Vercel injects process.env at runtime; this avoids a Node types dependency in the browser TS project.
declare const process: { env: Record<string, string | undefined> }

type CheckState = 'pass' | 'fail' | 'pending' | 'unknown'

interface CheckRun {
  status?: string
  conclusion?: string | null
}

const PASSING_CONCLUSIONS = new Set(['success', 'neutral', 'skipped'])

function runsState(runs: CheckRun[]): CheckState {
  if (runs.some((run) => run.status !== 'completed')) return 'pending'
  if (runs.some((run) => run.conclusion && !PASSING_CONCLUSIONS.has(run.conclusion))) {
    return 'fail'
  }
  return 'pass'
}

function combineStates(states: CheckState[]): CheckState {
  if (states.includes('fail')) return 'fail'
  if (states.includes('pending')) return 'pending'
  if (states.includes('unknown') || states.length === 0) return 'unknown'
  return states.every((state) => state === 'pass') ? 'pass' : 'unknown'
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const repo = url.searchParams.get('repo') || process.env.GITHUB_REPOSITORY || 'nagaraj75/taskflow'
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    return Response.json({ error: 'Invalid repo format. Use owner/name.' }, { status: 400 })
  }

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'ReviewAgent-Audit',
  }
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`
  }

  const prsRes = await fetch(`https://api.github.com/repos/${repo}/pulls?state=all&per_page=5`, {
    headers,
  })
  if (!prsRes.ok) {
    return Response.json(
      { error: `GitHub API returned ${prsRes.status}` },
      { status: prsRes.status },
    )
  }

  const prs = (await prsRes.json()) as Array<{
    number: number
    title: string
    body: string | null
    state: string
    user?: { login?: string }
    head?: { ref?: string; sha?: string }
  }>

  const detailed = await Promise.all(
    prs.map(async (pr) => {
      const sha = pr.head?.sha
      const [filesRes, checksRes, statusRes] = await Promise.all([
        fetch(`https://api.github.com/repos/${repo}/pulls/${pr.number}/files?per_page=30`, {
          headers,
        }),
        sha
          ? fetch(`https://api.github.com/repos/${repo}/commits/${sha}/check-runs?per_page=100`, {
              headers,
            })
          : Promise.resolve(null),
        sha
          ? fetch(`https://api.github.com/repos/${repo}/commits/${sha}/status`, { headers })
          : Promise.resolve(null),
      ])

      const filesJson = filesRes.ok
        ? ((await filesRes.json()) as Array<{
            filename: string
            additions: number
            deletions: number
            patch?: string
          }>)
        : []

      const runsReadable = Boolean(checksRes && checksRes.ok)
      const statusReadable = Boolean(statusRes && statusRes.ok)
      const runs =
        checksRes && checksRes.ok
          ? ((await checksRes.json()) as { check_runs?: CheckRun[] }).check_runs ?? []
          : null
      const combined =
        statusRes && statusRes.ok
          ? ((await statusRes.json()) as { state?: string; total_count?: number })
          : null

      const states: CheckState[] = []
      if (!sha || !runsReadable || !statusReadable) states.push('unknown')
      if (runs && runs.length > 0) states.push(runsState(runs))
      if (combined && (combined.total_count ?? 0) > 0) {
        if (combined.state === 'success') states.push('pass')
        else if (combined.state === 'failure' || combined.state === 'error') states.push('fail')
        else if (combined.state === 'pending') states.push('pending')
        else states.push('unknown')
      }

      // No readable checks, or any unreadable source, is unknown - never a pass.
      const checkStatus = states.length > 0 ? combineStates(states) : 'unknown'
      const checksVerified = checkStatus !== 'unknown'
      const checksPassed = checkStatus === 'pass'

      const additions = filesJson.reduce((sum, f) => sum + (f.additions || 0), 0)
      const deletions = filesJson.reduce((sum, f) => sum + (f.deletions || 0), 0)
      const diff = filesJson.map((f) => f.patch || '').join('\n').slice(0, 12000)

      return {
        id: `gh-${pr.number}`,
        repo,
        prNumber: pr.number,
        commitSha: sha || `pr-${pr.number}`,
        title: pr.title,
        author: pr.user?.login || 'github-user',
        branch: pr.head?.ref || `pr-${pr.number}`,
        files: filesJson.map((f) => f.filename),
        additions,
        deletions,
        testsPassed: checksPassed,
        buildPassed: checksPassed,
        checkStatus,
        checksVerified,
        diff,
        walkthrough: pr.body || '',
        summary: `Live GitHub PR #${pr.number} (${pr.state}) from ${repo} · checks ${checkStatus}.`,
      }
    }),
  )

  return Response.json({ repo, prs: detailed })
}

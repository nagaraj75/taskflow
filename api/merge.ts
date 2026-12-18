// Vercel injects process.env at runtime; this avoids a Node types dependency in the browser TS project.
declare const process: { env: Record<string, string | undefined> }

export async function POST(request: Request): Promise<Response> {
  const token = process.env.GITHUB_TOKEN
  if (!token) {
    return Response.json(
      { error: 'GITHUB_TOKEN is not configured in Vercel environment variables.' },
      { status: 401 },
    )
  }

  const body = (await request.json().catch(() => null)) as {
    repo?: string
    prNumber?: number
    commitTitle?: string
    sha?: string
  } | null

  const repo = body?.repo || process.env.GITHUB_REPOSITORY || 'nagaraj75/taskflow'
  const prNumber = body?.prNumber
  const sha = body?.sha
  const allowedRepos = (process.env.REVIEWAGENT_ALLOWED_REPOS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

  if (allowedRepos.length > 0 && !allowedRepos.includes(repo)) {
    return Response.json({ error: `Repository ${repo} is not allowlisted.` }, { status: 403 })
  }

  if (
    !prNumber ||
    !Number.isInteger(prNumber) ||
    prNumber < 1 ||
    !sha ||
    !/^[0-9a-f]{7,40}$/i.test(sha) ||
    !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)
  ) {
    return Response.json(
      { error: 'Missing or invalid repo, prNumber, or reviewed commit SHA.' },
      { status: 400 },
    )
  }

  // Passing the reviewed head SHA makes GitHub refuse the merge if the PR moved
  // after review, so a stale verdict can never merge newer commits.
  const mergeRes = await fetch(
    `https://api.github.com/repos/${repo}/pulls/${prNumber}/merge`,
    {
      method: 'PUT',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'ReviewAgent-Audit',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        merge_method: 'squash',
        commit_title: body?.commitTitle || `Audit Agent merge PR #${prNumber}`,
        sha,
      }),
    },
  )

  const payload = await mergeRes.json().catch(() => ({}))
  if (!mergeRes.ok) {
    return Response.json(
      { error: payload?.message || 'Merge failed' },
      { status: mergeRes.status },
    )
  }

  return Response.json({ merged: true, sha: payload?.sha })
}

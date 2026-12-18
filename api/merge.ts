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
  } | null

  const repo = body?.repo || process.env.GITHUB_REPOSITORY || 'nagaraj75/taskflow'
  const prNumber = body?.prNumber
  if (!prNumber || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    return Response.json({ error: 'Missing repo or prNumber.' }, { status: 400 })
  }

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
      }),
    },
  )

  const payload = await mergeRes.json().catch(() => ({}))
  if (!mergeRes.ok) {
    return Response.json({ error: payload?.message || 'Merge failed' }, { status: mergeRes.status })
  }

  return Response.json({ merged: true, sha: payload?.sha })
}

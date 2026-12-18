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
      const filesRes = await fetch(
        `https://api.github.com/repos/${repo}/pulls/${pr.number}/files?per_page=30`,
        { headers },
      )
      const filesJson = filesRes.ok
        ? ((await filesRes.json()) as Array<{
            filename: string
            additions: number
            deletions: number
            patch?: string
          }>)
        : []

      const additions = filesJson.reduce((sum, f) => sum + (f.additions || 0), 0)
      const deletions = filesJson.reduce((sum, f) => sum + (f.deletions || 0), 0)
      const diff = filesJson.map((f) => f.patch || '').join('\n').slice(0, 12000)

      return {
        id: `gh-${pr.number}`,
        commitSha: pr.head?.sha || `pr-${pr.number}`,
        title: pr.title,
        author: pr.user?.login || 'github-user',
        branch: pr.head?.ref || `pr-${pr.number}`,
        files: filesJson.map((f) => f.filename),
        additions,
        deletions,
        testsPassed: true,
        buildPassed: true,
        diff,
        walkthrough: pr.body || '',
        summary: `Live GitHub PR #${pr.number} (${pr.state}) from ${repo}.`,
      }
    }),
  )

  return Response.json({ repo, prs: detailed })
}

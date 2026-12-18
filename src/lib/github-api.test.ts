import { afterEach, describe, expect, it, vi } from 'vitest'
import { GET } from '../../api/prs'
import { POST } from '../../api/merge'

declare const process: { env: Record<string, string | undefined> }

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const originalToken = process.env.GITHUB_TOKEN
const originalAllowlist = process.env.REVIEWAGENT_ALLOWED_REPOS

afterEach(() => {
  vi.unstubAllGlobals()
  if (originalToken === undefined) delete process.env.GITHUB_TOKEN
  else process.env.GITHUB_TOKEN = originalToken
  if (originalAllowlist === undefined) delete process.env.REVIEWAGENT_ALLOWED_REPOS
  else process.env.REVIEWAGENT_ALLOWED_REPOS = originalAllowlist
})

function mockPrFetch(checksStatus: number) {
  const fetchMock = vi.fn(async (url: string | URL) => {
    const target = String(url)
    if (target.includes('/pulls?state=all')) {
      return jsonResponse([
        {
          number: 12,
          title: 'feat: add helper',
          body: '- VERIFIED: Vitest suite passes',
          state: 'open',
          user: { login: 'review-agent[bot]' },
          head: { ref: 'agent/helper', sha: 'abc1234def5678' },
        },
      ])
    }
    if (target.includes('/pulls/12/files')) {
      return jsonResponse([
        { filename: 'src/lib/helper.ts', additions: 12, deletions: 2, patch: '+ export const x = 1' },
      ])
    }
    if (target.includes('/commits/abc1234def5678/check-runs')) {
      if (checksStatus !== 200) return jsonResponse({ message: 'forbidden' }, checksStatus)
      return jsonResponse({
        check_runs: [{ status: 'completed', conclusion: 'success' }],
      })
    }
    if (target.includes('/commits/abc1234def5678/status')) {
      return jsonResponse({ state: 'success', total_count: 1 })
    }
    return jsonResponse({ message: 'unexpected url' }, 500)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('GET /api/prs', () => {
  it('returns authoritative check status when GitHub checks are readable', async () => {
    mockPrFetch(200)
    const res = await GET(new Request('http://localhost/api/prs?repo=owner/repo'))
    expect(res.status).toBe(200)
    const data = (await res.json()) as {
      prs: Array<{ checkStatus: string; checksVerified: boolean; testsPassed: boolean }>
    }
    expect(data.prs[0]).toMatchObject({
      checkStatus: 'pass',
      checksVerified: true,
      testsPassed: true,
    })
  })

  it('fails closed to unknown when check runs cannot be read', async () => {
    mockPrFetch(403)
    const res = await GET(new Request('http://localhost/api/prs?repo=owner/repo'))
    expect(res.status).toBe(200)
    const data = (await res.json()) as {
      prs: Array<{ checkStatus: string; checksVerified: boolean; testsPassed: boolean }>
    }
    expect(data.prs[0]).toMatchObject({
      checkStatus: 'unknown',
      checksVerified: false,
      testsPassed: false,
    })
  })

  it('rejects invalid repository formats', async () => {
    const res = await GET(new Request('http://localhost/api/prs?repo=not-a-repo'))
    expect(res.status).toBe(400)
  })
})

describe('POST /api/merge', () => {
  function mergeRequest(body: Record<string, unknown>): Request {
    return new Request('http://localhost/api/merge', {
      method: 'POST',
      body: JSON.stringify(body),
    })
  }

  it('requires GITHUB_TOKEN', async () => {
    delete process.env.GITHUB_TOKEN
    const res = await POST(
      mergeRequest({ repo: 'owner/repo', prNumber: 5, sha: 'abcdef1234567' }),
    )
    expect(res.status).toBe(401)
  })

  it('requires the reviewed commit SHA so stale verdicts cannot merge', async () => {
    process.env.GITHUB_TOKEN = 'token'
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const res = await POST(mergeRequest({ repo: 'owner/repo', prNumber: 5 }))
    expect(res.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('pins the reviewed SHA and enforces the repository allowlist', async () => {
    process.env.GITHUB_TOKEN = 'token'
    process.env.REVIEWAGENT_ALLOWED_REPOS = 'owner/repo'
    const fetchMock = vi.fn(async () => jsonResponse({ sha: 'mergedsha' }))
    vi.stubGlobal('fetch', fetchMock)

    const denied = await POST(
      mergeRequest({ repo: 'other/repo', prNumber: 5, sha: 'abcdef1234567' }),
    )
    expect(denied.status).toBe(403)

    const res = await POST(
      mergeRequest({ repo: 'owner/repo', prNumber: 5, sha: 'abcdef1234567' }),
    )
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toMatchObject({
      merge_method: 'squash',
      sha: 'abcdef1234567',
    })
  })
})

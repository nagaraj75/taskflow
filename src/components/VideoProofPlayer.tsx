import { useEffect, useRef, useState } from 'react'
import type { AgentChange } from '../lib/agent'

interface VideoProofPlayerProps {
  change: AgentChange
}

export function VideoProofPlayer({ change }: VideoProofPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false)
  const [stepIndex, setStepIndex] = useState(0)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const totalSteps = change.videoProofSteps.length
  const sha = (change.commitSha ?? change.id).slice(0, 8)

  useEffect(() => {
    setIsPlaying(false)
    setStepIndex(0)
  }, [change.id])

  useEffect(() => {
    if (!isPlaying || change.videoUrl) return
    const timer = setInterval(() => {
      setStepIndex((prev) => {
        if (prev + 1 >= totalSteps) {
          setIsPlaying(false)
          return prev
        }
        return prev + 1
      })
    }, 1100)
    return () => clearInterval(timer)
  }, [isPlaying, totalSteps, change.videoUrl])

  useEffect(() => {
    if (change.videoUrl || navigator.userAgent.includes('jsdom')) return
    const canvas = canvasRef.current
    if (!canvas) return
    let ctx: CanvasRenderingContext2D | null = null
    try {
      ctx = canvas.getContext('2d')
    } catch {
      ctx = null
    }
    if (!ctx) return

    const w = canvas.width
    const h = canvas.height
    ctx.fillStyle = '#090e1a'
    ctx.fillRect(0, 0, w, h)

    // Simulated browser chrome
    ctx.fillStyle = '#141c2f'
    ctx.fillRect(0, 0, w, 28)
    ctx.fillStyle = '#94a3b8'
    ctx.font = '11px monospace'
    ctx.fillText(`https://preview-${sha}.vercel.app  ·  ${change.branch}`, 12, 18)

    // Active step card
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(20, 44, w - 40, 74)
    ctx.fillStyle = '#f8fafc'
    ctx.font = 'bold 13px sans-serif'
    ctx.fillText(change.videoProofSteps[stepIndex] ?? '', 34, 72)
    ctx.fillStyle = '#a5b4fc'
    ctx.font = '12px monospace'
    ctx.fillText(
      `Assertions: ${change.criteriaProven}/${change.criteriaTotal}  |  Tier ${change.review.auditTier} (${change.review.action})`,
      34,
      98,
    )

    // SHA watermark bar at bottom
    ctx.fillStyle = '#0f172a'
    ctx.fillRect(0, h - 26, w, 26)
    ctx.fillStyle = '#34d399'
    ctx.font = 'bold 11px monospace'
    ctx.fillText(
      `[${sha}] step ${stepIndex + 1}/${totalSteps}  ·  ${isPlaying ? 'REC ● VERIFYING' : 'PROOF READY'}`,
      12,
      h - 9,
    )
  }, [change, isPlaying, sha, stepIndex, totalSteps])

  function handleTogglePlay() {
    if (!isPlaying && stepIndex >= totalSteps - 1) {
      setStepIndex(0)
    }
    setIsPlaying((prev) => !prev)
  }

  const progressPercent = Math.round(((stepIndex + 1) / totalSteps) * 100)

  return (
    <div className="agent-video-box">
      <div className="agent-video-head">
        <h4>Verification Video Proof ({change.videoProofDuration})</h4>
        <span className="demo-data-badge">
          {change.videoUrl ? 'CI video' : 'Simulated proof'}
        </span>
        {!change.videoUrl && (
          <div className="agent-video-controls">
            <button
              type="button"
              className="button button-secondary"
              onClick={handleTogglePlay}
            >
              {isPlaying ? 'Pause' : stepIndex >= totalSteps - 1 ? 'Replay Proof' : 'Play Video Proof'}
            </button>
          </div>
        )}
      </div>

      {change.videoUrl ? (
        <div className="agent-video-screen">
          <video
            src={change.videoUrl}
            controls
            playsInline
            className="agent-video-el"
            aria-label={`Verification video for ${change.title}`}
          />
        </div>
      ) : (
        <div className={`agent-video-screen ${isPlaying ? 'is-playing' : ''}`}>
          <div className="agent-video-topbar">
            <span className="agent-video-badge">
              {isPlaying ? 'REC ● PLAYING' : `FRAME ${stepIndex + 1}/${totalSteps}`}
            </span>
            <span className="agent-video-branch">{change.branch}</span>
          </div>

          <canvas
            ref={canvasRef}
            width={640}
            height={160}
            className="agent-video-canvas"
            aria-label="Playwright verification walkthrough preview"
          />

          <div className="agent-video-stage" aria-live="polite">
            <div className="agent-video-frame-title">
              {change.videoProofSteps[stepIndex]}
            </div>
            <div className="agent-video-meta">
              <span>
                SHA: {sha} · Assertions: {change.criteriaProven}/{change.criteriaTotal} proven
              </span>
              <span>
                Tier {change.review.auditTier} ({change.review.action})
              </span>
            </div>
          </div>

          <div
            className="agent-video-progress"
            role="progressbar"
            aria-label="Video proof playback"
            aria-valuenow={progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="agent-video-progress-fill" style={{ width: `${progressPercent}%` }} />
          </div>

          <ol className="agent-video-steps">
            {change.videoProofSteps.map((step, index) => (
              <li key={step} className={index === stepIndex ? 'is-current' : ''}>
                <button
                  type="button"
                  className="agent-step-btn"
                  onClick={() => {
                    setIsPlaying(false)
                    setStepIndex(index)
                  }}
                >
                  {step}
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}

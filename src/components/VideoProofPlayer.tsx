import { useEffect, useState } from 'react'
import type { AgentChange } from '../lib/agent'

interface VideoProofPlayerProps {
  change: AgentChange
}

export function VideoProofPlayer({ change }: VideoProofPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false)
  const [stepIndex, setStepIndex] = useState(0)

  const totalSteps = change.videoProofSteps.length

  useEffect(() => {
    setIsPlaying(false)
    setStepIndex(0)
  }, [change.id])

  useEffect(() => {
    if (!isPlaying) return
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
  }, [isPlaying, totalSteps])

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
        <div className="agent-video-controls">
          <button
            type="button"
            className="button button-secondary"
            onClick={handleTogglePlay}
          >
            {isPlaying ? 'Pause' : stepIndex >= totalSteps - 1 ? 'Replay Proof' : 'Play Video Proof'}
          </button>
        </div>
      </div>

      <div className={`agent-video-screen ${isPlaying ? 'is-playing' : ''}`}>
        <div className="agent-video-topbar">
          <span className="agent-video-badge">
            {isPlaying ? 'REC ● PLAYING' : `FRAME ${stepIndex + 1}/${totalSteps}`}
          </span>
          <span className="agent-video-branch">{change.branch}</span>
        </div>

        <div className="agent-video-stage" aria-live="polite">
          <div className="agent-video-frame-title">
            {change.videoProofSteps[stepIndex]}
          </div>
          <div className="agent-video-meta">
            <span>Files: {change.files.join(', ')}</span>
            <span>
              Decision:{' '}
              {change.status === 'auto-merged'
                ? 'AUTO-MERGED'
                : change.status === 'awaiting-human'
                  ? 'ESCALATED TO HUMAN'
                  : 'BLOCKED'}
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
    </div>
  )
}

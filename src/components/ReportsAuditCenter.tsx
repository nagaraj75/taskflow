import { useMemo, useState } from 'react'
import { AGENT_STATUS_LABELS, type AgentChange, type AuditEvent } from '../lib/agent'
import {
  REPORT_CATALOG,
  downloadReportFile,
  generateExecutiveSafetyReport,
  generateReportContent,
  type ReportKind,
} from '../lib/reports'

interface ReportsAuditCenterProps {
  changes: AgentChange[]
  auditEvents: AuditEvent[]
  initialSelectedId?: string
  onInspectChange?: (id: string) => void
}

export function ReportsAuditCenter({
  changes,
  auditEvents,
  initialSelectedId,
  onInspectChange,
}: ReportsAuditCenterProps) {
  const [selectedId, setSelectedId] = useState<string>(initialSelectedId || changes[0]?.id || '')
  const [previewTitle, setPreviewTitle] = useState<string | null>(null)
  const [previewContent, setPreviewContent] = useState<string>('')
  const [previewCopied, setPreviewCopied] = useState(false)
  const [eventQuery, setEventQuery] = useState('')
  const [actionFilter, setActionFilter] = useState<string>('all')
  const [downloadNote, setDownloadNote] = useState<string | null>(null)

  const active = changes.find((c) => c.id === selectedId) ?? changes[0]

  const actionTypes = useMemo(
    () => ['all', ...Array.from(new Set(auditEvents.map((e) => e.action)))],
    [auditEvents],
  )

  const filteredEvents = useMemo(() => {
    const q = eventQuery.trim().toLowerCase()
    return auditEvents.filter((evt) => {
      if (actionFilter !== 'all' && evt.action !== actionFilter) return false
      if (!q) return true
      return (
        evt.objectRef.toLowerCase().includes(q) ||
        evt.actor.toLowerCase().includes(q) ||
        evt.action.toLowerCase().includes(q) ||
        evt.reason.toLowerCase().includes(q)
      )
    })
  }, [actionFilter, auditEvents, eventQuery])

  function findChangeForRef(objectRef: string): AgentChange | undefined {
    return changes.find(
      (c) => `${c.repoLabel}#${c.prDisplayNumber ?? c.id}` === objectRef,
    )
  }

  function handleDownload(kind: ReportKind) {
    if (!active) return
    const desc = REPORT_CATALOG.find((r) => r.kind === kind)!
    const content = generateReportContent(kind, active, auditEvents)
    const prSlug = active.prDisplayNumber ? `pr-${active.prDisplayNumber}` : active.id
    const filename = `${desc.filenamePrefix}-${prSlug}.${desc.format}`
    downloadReportFile(
      filename,
      content,
      desc.format === 'json' ? 'application/json' : 'text/markdown',
    )
    setPreviewTitle(`${desc.title} (${filename})`)
    setPreviewContent(content)
    setPreviewCopied(false)
    setDownloadNote(`Generated and downloaded ${filename}`)
  }

  function handlePreview(kind: ReportKind) {
    if (!active) return
    const desc = REPORT_CATALOG.find((r) => r.kind === kind)!
    const content = generateReportContent(kind, active, auditEvents)
    setPreviewTitle(
      `${desc.title} — ${active.prDisplayNumber ? `#${active.prDisplayNumber}` : active.id}`,
    )
    setPreviewContent(content)
    setPreviewCopied(false)
  }

  async function handleCopyPreview() {
    try {
      await navigator.clipboard.writeText(previewContent)
    } catch {
      // Clipboard may be unavailable in restricted/test environments.
    }
    setPreviewCopied(true)
    setTimeout(() => setPreviewCopied(false), 2500)
  }

  function handleDownloadSafetyReport() {
    const content = generateExecutiveSafetyReport(changes, auditEvents)
    const filename = 'executive-safety-override-report.md'
    downloadReportFile(filename, content, 'text/markdown')
    setPreviewTitle(`Human Override & Executive Safety Report (${filename})`)
    setPreviewContent(content)
    setPreviewCopied(false)
    setDownloadNote(`Generated and downloaded ${filename}`)
  }

  function handleExportAuditLog() {
    const filename = 'reviewagent-audit-events.json'
    const payload = JSON.stringify(filteredEvents, null, 2)
    downloadReportFile(filename, payload, 'application/json')
    setDownloadNote(`Exported ${filteredEvents.length} audit event(s) to ${filename}`)
  }

  return (
    <div className="reports-center" aria-label="Reports and Audit Center">
      <div className="exec-banner">
        <div>
          <h2>Reports &amp; Audit Center</h2>
          <p>
            Downloadable verification reports, full Evidence Packs, Merge Receipts, and immutable
            Audit Events. Every artifact clearly separates observed records from targets and
            illustrative samples.
          </p>
        </div>
        <div className="exec-banner-controls">
          <button
            type="button"
            className="button button-primary"
            onClick={handleDownloadSafetyReport}
          >
            Download Executive Safety Report
          </button>
        </div>
      </div>

      {downloadNote && (
        <div className="demo-callout" role="status">
          {downloadNote}
        </div>
      )}

      {active && (
        <section className="exec-panel" aria-label="Per-PR Report Pack">
          <div className="exec-panel-head">
            <div>
              <h3>PR Artefact &amp; Report Pack</h3>
              <span className="exec-panel-sub">
                Select a PR to preview or download any of the 6 canonical ReviewAgent artefacts
              </span>
            </div>
            <label className="exec-repo-select">
              <span>Target PR</span>
              <select value={active.id} onChange={(e) => setSelectedId(e.target.value)}>
                {changes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.prDisplayNumber ? `#${c.prDisplayNumber}` : c.id} · {c.repoLabel} · {c.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="report-cards-grid">
            {REPORT_CATALOG.map((item) => (
              <article key={item.kind} className="report-card">
                <div className="report-card-head">
                  <h4>{item.title}</h4>
                  <span className="demo-data-badge">.{item.format.toUpperCase()}</span>
                </div>
                <p>{item.subtitle}</p>
                <div className="report-card-actions">
                  <button
                    type="button"
                    className="button button-secondary button-xs"
                    onClick={() => handlePreview(item.kind)}
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    className="button button-primary button-xs"
                    onClick={() => handleDownload(item.kind)}
                  >
                    Download
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {previewTitle && (
        <section className="exec-panel" aria-label="Report Preview">
          <div className="exec-panel-head">
            <h3>Preview: {previewTitle}</h3>
            <div className="exec-banner-controls">
              <button
                type="button"
                className="button button-secondary button-xs"
                onClick={handleCopyPreview}
              >
                {previewCopied ? 'Copied Preview' : 'Copy Report'}
              </button>
              <button
                type="button"
                className="button button-secondary button-xs"
                onClick={() => setPreviewTitle(null)}
              >
                Close Preview
              </button>
            </div>
          </div>
          <pre className="report-preview-pre">{previewContent}</pre>
        </section>
      )}

      <section className="exec-panel" aria-label="Report History Summary">
        <div className="exec-panel-head">
          <h3>Evidence Pack Availability ({changes.length} PRs)</h3>
          <span className="exec-panel-sub">Provenance-linked stored records</span>
        </div>
        <div className="exec-table-wrap">
          <table className="exec-table">
            <thead>
              <tr>
                <th>PR</th>
                <th>Repository</th>
                <th>Status</th>
                <th>Checks &amp; Proof</th>
                <th>Policy</th>
                <th>Quick Export</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((c) => (
                <tr key={c.id}>
                  <td>
                    <code>{c.prDisplayNumber ? `#${c.prDisplayNumber}` : c.id}</code>
                  </td>
                  <td>{c.repoLabel}</td>
                  <td>
                    <span className={`agent-status agent-status-${c.status}`}>
                      {AGENT_STATUS_LABELS[c.status]}
                    </span>
                  </td>
                  <td>
                    {c.checksVerified === false || c.proofVerified === false
                      ? 'Incomplete / Fail-closed'
                      : 'Complete (SHA-bound)'}
                  </td>
                  <td>policy.v1.1</td>
                  <td>
                    <button
                      type="button"
                      className="button button-secondary button-xs"
                      onClick={() => {
                        setSelectedId(c.id)
                        const content = generateReportContent('evidence-pack', c, auditEvents)
                        const prSlug = c.prDisplayNumber ? `pr-${c.prDisplayNumber}` : c.id
                        downloadReportFile(`evidence-pack-${prSlug}.md`, content, 'text/markdown')
                        setPreviewTitle(`Evidence Pack (${prSlug})`)
                        setPreviewContent(content)
                        setPreviewCopied(false)
                        setDownloadNote(`Downloaded evidence-pack-${prSlug}.md`)
                      }}
                    >
                      Download Pack
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="exec-panel" aria-label="Audit Event Trail">
        <div className="exec-panel-head">
          <div>
            <h3>Audit Event Trail ({filteredEvents.length})</h3>
            <span className="exec-panel-sub">
              Filter by action type or search; click a PR reference to jump directly to its audit
              detail
            </span>
          </div>
          <div className="exec-banner-controls">
            <input
              type="search"
              className="audit-filter-input"
              placeholder="Filter events by PR, actor, action, reason…"
              value={eventQuery}
              onChange={(e) => setEventQuery(e.target.value)}
              aria-label="Filter audit events"
            />
            <button
              type="button"
              className="button button-secondary button-xs"
              onClick={handleExportAuditLog}
            >
              Export Audit JSON
            </button>
          </div>
        </div>
        <div className="agent-filters" role="group" aria-label="Filter audit events by action">
          {actionTypes.map((action) => (
            <button
              key={action}
              type="button"
              className={`demo-tab ${actionFilter === action ? 'is-active' : ''}`}
              onClick={() => setActionFilter(action)}
            >
              {action === 'all' ? 'All Actions' : action}
            </button>
          ))}
        </div>
        <div className="exec-table-wrap">
          <table className="exec-table">
            <thead>
              <tr>
                <th>Event ID</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Object</th>
                <th>Transition</th>
                <th>Reason</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {filteredEvents.map((evt) => {
                const linkedChange = findChangeForRef(evt.objectRef)
                return (
                  <tr key={evt.eventId}>
                    <td>
                      <code>{evt.eventId}</code>
                    </td>
                    <td>{evt.actor}</td>
                    <td>
                      <code>{evt.action}</code>
                    </td>
                    <td>
                      {onInspectChange && linkedChange ? (
                        <button
                          type="button"
                          className="link-button"
                          onClick={() => onInspectChange(linkedChange.id)}
                        >
                          {evt.objectRef}
                        </button>
                      ) : (
                        evt.objectRef
                      )}
                    </td>
                    <td>
                      <code>
                        {evt.before} → {evt.after}
                      </code>
                    </td>
                    <td className="exec-table-title">{evt.reason}</td>
                    <td>{evt.timestamp.slice(0, 19).replace('T', ' ')}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Check, Copy, X } from 'lucide-react'
import { StatusBadge, STATUS_META, inr, toNum } from './lib/invoice'
import type { Invoice } from './lib/invoice'
import { FINDING_META, parseFinding } from './lib/findings'
import type { Finding } from './lib/findings'

const API = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'

type Detail = {
  id?: number | string
  vendor_name?: string | null
  gst_number?: string | null
  subtotal?: number | string | null
  gst_amount?: number | string | null
  total?: number | string | null
  status?: string | null
  reasons?: unknown[] | null
  file_path?: string | null
  invoice_date?: string | null
  due_date?: string | null
  issue_date?: string | null
  date?: string | null
}

type Phase = 'loading' | 'ready' | 'notfound' | 'error'
type Pane = 'queue' | 'document' | 'analysis'

const PANES: { key: Pane; label: string }[] = [
  { key: 'queue', label: 'Queue' },
  { key: 'document', label: 'Document' },
  { key: 'analysis', label: 'Analysis' },
]

const toneVar = (t: string) => ({ ['--c' as string]: `var(--${t === 'dim' ? 'mute' : t})` }) as CSSProperties
const money = (n: number) => Math.round(n * 100) / 100

function fileUrl(path: string) {
  if (/^https?:\/\//i.test(path)) return path
  return `${String(API).replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <button
      type="button"
      className="btn ghost sm fl-copy"
      aria-label={done ? 'Copied' : label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setDone(true)
          clearTimeout(timer.current)
          timer.current = setTimeout(() => setDone(false), 1500)
        } catch {}
      }}
    >
      {done ? <Check size={13} strokeWidth={2.2} aria-hidden /> : <Copy size={13} strokeWidth={1.8} aria-hidden />}
      <span>{done ? 'Copied' : 'Copy'}</span>
    </button>
  )
}

function ReconRow({
  label,
  kindTag,
  value,
  emphasis = 'normal',
  children,
}: {
  label: string
  kindTag: 'Extracted' | 'Calculated'
  value?: ReactNode
  emphasis?: 'normal' | 'total'
  children?: ReactNode
}) {
  return (
    <div className={`fl-recon-row${emphasis === 'total' ? ' is-total' : ''}`}>
      <div className="fl-recon-k">
        <span className="fl-recon-label">{label}</span>
        <span className={`fl-kind-pill is-${kindTag.toLowerCase()}`}>{kindTag}</span>
      </div>
      <div className="fl-recon-v">{children ?? value}</div>
    </div>
  )
}

function ThresholdComparison({ amount, limit }: { amount: number; limit: number }) {
  const safeMax = Math.max(amount, limit, 1) * 1.12
  const limitPct = Math.min(100, Math.max(0, (limit / safeMax) * 100))
  const amtPct = Math.min(100, Math.max(0, (amount / safeMax) * 100))
  const excess = money(amount - limit)
  const isOver = excess > 0

  return (
    <div className="fl-thresh">
      <div className="fl-thresh-grid">
        <div className="fl-thresh-metric">
          <span className="fl-micro-cap">Approval limit</span>
          <strong className="mono fl-thresh-num">{inr(limit, true)}</strong>
        </div>
        <div className="fl-thresh-metric is-center">
          <span className="fl-micro-cap">{isOver ? 'Over limit' : 'Headroom'}</span>
          <strong className={`mono fl-thresh-num ${isOver ? 'is-warn' : 'is-ok'}`}>
            {isOver ? `+${inr(excess)}` : inr(Math.abs(excess))}
          </strong>
        </div>
        <div className="fl-thresh-metric is-end">
          <span className="fl-micro-cap">Invoice total</span>
          <strong className="mono fl-thresh-num">{inr(amount)}</strong>
        </div>
      </div>

      <div
        className="ir-gauge"
        role="img"
        aria-label={`Invoice total ${inr(amount)} compared against approval limit ${inr(limit)}`}
      >
        <i className="fill" style={{ width: `${Math.min(limitPct, amtPct)}%` }} />
        {isOver && (
          <i
            className="over"
            style={{
              left: `${limitPct}%`,
              width: `${Math.max(0, amtPct - limitPct)}%`,
              animationDelay: '.25s',
            }}
          />
        )}
        <b className="mark" style={{ left: `${limitPct}%` }} />
      </div>

      <div className="fl-thresh-foot mono">
        <span>₹0</span>
        <span>Limit {inr(limit, true)}</span>
        <span>{isOver ? `${Math.round((amount / limit) * 100)}% of limit` : 'Within policy'}</span>
      </div>
    </div>
  )
}

function FindingItem({ f, index }: { f: Finding; index: number }) {
  const meta = FINDING_META[f.kind]
  const isThreshold = f.kind === 'threshold'

  return (
    <article
      className="fl-finding-item"
      style={{ ...toneVar(meta.tone), animationDelay: `${index * 60}ms` }}
    >
      <div className="fl-finding-top">
        <div className="fl-finding-title-wrap">
          <span className="fl-finding-dot" aria-hidden />
          <h3 className="fl-finding-title">{meta.title}</h3>
        </div>
        <span className="fl-epistemic-tag is-finding">
          {isThreshold ? 'Threshold Finding' : 'Finding'}
        </span>
      </div>

      {!isThreshold && meta.why && <p className="fl-finding-why">{meta.why}</p>}

      {isThreshold && <ThresholdComparison amount={f.amount} limit={f.limit} />}

      {f.kind === 'math' && (
        <div className="ir-eq">
          <div>
            <p className="cap">Subtotal + GST</p>
            <p className="v">{inr(money(f.subtotal + f.gst))}</p>
          </div>
          <div>
            <p className="cap">Stated total</p>
            <p className="v">{inr(f.total)}</p>
          </div>
          <div>
            <p className="cap">Difference</p>
            <p className="v" style={{ color: 'var(--warn)' }}>
              {inr(money(f.total - (f.subtotal + f.gst)))}
            </p>
          </div>
        </div>
      )}

      {!isThreshold && f.text && (
        <p className="ir-find-ev" title="Original finding text returned by backend">
          {f.text}
        </p>
      )}
    </article>
  )
}

function RejectDialog({
  id,
  busy,
  onConfirm,
  onCancel,
}: {
  id: string
  busy: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    cancelRef.current?.focus()
  }, [])
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onCancel, busy])
  return (
    <div className="scrim mid" onMouseDown={e => e.target === e.currentTarget && !busy && onCancel()}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="reject-title" className="dlg glass">
        <h3 id="reject-title" className="display h-sub">
          Reject invoice #{id}?
        </h3>
        <p className="mute">
          It will be marked Rejected, and a manual rejection note will be added above the rule findings. It can still be approved later.
        </p>
        <div className="dlg-actions">
          <button ref={cancelRef} type="button" onClick={onCancel} disabled={busy} className="btn">
            Cancel
          </button>
          <button type="button" onClick={onConfirm} disabled={busy} className="btn danger">
            {busy ? 'Rejecting…' : 'Reject invoice'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function InvoiceDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [invoice, setInvoice] = useState<Detail | null>(null)
  const [phase, setPhase] = useState<Phase>('loading')
  const [attempt, setAttempt] = useState(0)
  const [acting, setActing] = useState<'approve' | 'reject' | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [confirmReject, setConfirmReject] = useState(false)
  const [pane, setPane] = useState<Pane>('analysis')
  const [pdfLoaded, setPdfLoaded] = useState(false)

  const [rail, setRail] = useState<Invoice[]>([])
  const [railState, setRailState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [railQuery, setRailQuery] = useState('')
  const [railAttempt, setRailAttempt] = useState(0)

  useEffect(() => {
    setRailState('loading')
    const ctrl = new AbortController()
    ;(async () => {
      try {
        const res = await fetch(`${API}/invoices/list`, { signal: ctrl.signal })
        if (!res.ok) throw new Error(`status ${res.status}`)
        const data = await res.json()
        if (!Array.isArray(data)) throw new Error('Unexpected response')
        setRail(data)
        setRailState('ready')
      } catch {
        if (!ctrl.signal.aborted) setRailState('error')
      }
    })()
    return () => ctrl.abort()
  }, [railAttempt])

  useEffect(() => {
    setPhase('loading')
    setPdfLoaded(false)
    setActionError(null)
    setConfirmReject(false)
    const ctrl = new AbortController()
    ;(async () => {
      try {
        const res = await fetch(`${API}/invoices/${id}`, { signal: ctrl.signal })
        if (res.status === 404) {
          setPhase('notfound')
          return
        }
        if (!res.ok) throw new Error(`status ${res.status}`)
        const data = await res.json()
        if (ctrl.signal.aborted) return
        if (!data || typeof data !== 'object' || ('detail' in data && !('id' in data))) {
          setPhase('notfound')
          return
        }
        setInvoice(data as Detail)
        setPhase('ready')
      } catch (err) {
        if (ctrl.signal.aborted) return
        console.error(err)
        setPhase('error')
      }
    })()
    return () => ctrl.abort()
  }, [id, attempt])

  const retryLoad = () => {
    setPhase('loading')
    setAttempt(a => a + 1)
  }

  const handleAction = async (action: 'approve' | 'reject') => {
    if (acting) return
    setActing(action)
    setActionError(null)
    try {
      const res = await fetch(`${API}/invoices/${id}/${action}`, { method: 'POST' })
      if (!res.ok) throw new Error(`status ${res.status}`)
      navigate('/invoice', { state: { toast: action === 'approve' ? 'Invoice approved.' : 'Invoice rejected.' } })
    } catch {
      setActionError(`Couldn't ${action} this invoice. Please try again.`)
      setActing(null)
      setConfirmReject(false)
    }
  }

  const railVisible = useMemo(() => {
    const q = railQuery.trim().toLowerCase()
    if (!q) return rail
    return rail.filter(i => String(i.vendor ?? '').toLowerCase().includes(q) || String(i.id).includes(q))
  }, [rail, railQuery])

  const railPane = (
    <aside className="ir-pane ir-rail" data-on={pane === 'queue' ? '' : undefined} aria-label="Invoice queue">
      <div className="ir-ph">
        <span>Queue</span>
        <Link to="/invoice" className="link mute">
          Overview
        </Link>
      </div>
      <div className="ir-rail-search">
        <input
          type="search"
          value={railQuery}
          onChange={e => setRailQuery(e.target.value)}
          placeholder="Search vendor or invoice #"
          aria-label="Search the queue"
          className="field sm"
        />
      </div>
      <div className="ir-rail-list scroll">
        {railState === 'loading' && (
          <div role="status" aria-busy="true" aria-label="Loading queue">
            {[0, 1, 2, 3, 4].map(i => (
              <div key={i} className="skel" style={{ height: 80, margin: '8px 16px' }} />
            ))}
          </div>
        )}
        {railState === 'error' && (
          <div style={{ padding: 16 }}>
            <p role="alert" className="note bad">
              Couldn't load the queue.
            </p>
            <button type="button" className="btn sm" onClick={() => setRailAttempt(a => a + 1)}>
              Try again
            </button>
          </div>
        )}
        {railState === 'ready' && railVisible.length === 0 && (
          <p className="mute" style={{ padding: 16 }}>No invoices match.</p>
        )}
        {railState === 'ready' &&
          railVisible.map(inv => {
            const active = String(inv.id) === String(id)
            return (
              <Link
                key={inv.id}
                to={`/invoice/${inv.id}`}
                className="ir-ri"
                aria-current={active ? 'page' : undefined}
                onClick={() => setPane('analysis')}
                ref={el => {
                  if (active && el) el.scrollIntoView({ block: 'nearest' })
                }}
              >
                <div className="ir-ri-name">
                  {inv.vendor || 'Unknown vendor'}
                </div>
                
                <div className="ir-ri-amount-row">
                  <span className="ir-ri-amount">{inr(inv.total)}</span>
                  <span className="ir-ri-id">#{inv.id}</span>
                </div>

                <div className="ir-ri-status-row">
                  <span className={`status-pill ${(inv.status as string).toLowerCase()}`}>
                    <i className="status-dot" />
                    {STATUS_META[inv.status as keyof typeof STATUS_META]?.label || inv.status}
                  </span>
                </div>
              </Link>
            )
          })}
      </div>
    </aside>
  )

  const tabs = (
    <div role="tablist" aria-label="Workspace view" className="ir-ptabs">
      {PANES.map(p => (
        <button
          key={p.key}
          type="button"
          role="tab"
          aria-selected={pane === p.key}
          className="ir-ptab"
          onClick={() => setPane(p.key)}
        >
          {p.label}
        </button>
      ))}
    </div>
  )

  if (phase === 'loading') {
    return (
      <div className="ir-ws" role="status" aria-busy="true" aria-label="Loading invoice">
        {tabs}
        <div className="ir-panes">
          {railPane}
          <section className="ir-pane ir-doc" data-on={pane === 'document' ? '' : undefined}>
            <div className="skel" style={{ height: '100%', margin: 24 }} />
          </section>
          <section className="ir-pane ir-an" data-on={pane === 'analysis' ? '' : undefined}>
            <div className="ir-scroll">
              <div className="skel" style={{ height: 100, marginBottom: 16 }} />
              <div className="skel" style={{ height: 200, marginBottom: 16 }} />
              <div className="skel" style={{ height: 150 }} />
            </div>
          </section>
        </div>
      </div>
    )
  }

  if (phase !== 'ready' || !invoice) {
    const notFound = phase === 'notfound'
    return (
      <div className="state rise">
        <h2 className="display h-title">{notFound ? 'Invoice not found.' : 'The assistant is offline.'}</h2>
        <p className="mute">{notFound ? 'It may have been removed, or the link is incorrect.' : 'Start the backend, then try again.'}</p>
        {!notFound && (
          <p role="alert" className="note bad">
            Could not load invoice <span className="mono">#{id}</span> from <span className="mono">{API}</span>.
          </p>
        )}
        <div className="actions">
          {!notFound && (
            <button type="button" onClick={retryLoad} className="btn primary">
              Try again
            </button>
          )}
          <Link to="/invoice" className="btn">
            Back to queue
          </Link>
        </div>
      </div>
    )
  }

  const findings = (Array.isArray(invoice.reasons) ? invoice.reasons.map(r => String(r)) : []).map(parseFinding)
  const pdf = invoice.file_path ? fileUrl(invoice.file_path) : null
  const fileName = invoice.file_path ? invoice.file_path.split('/').pop() : null
  const gst = invoice.gst_number ? String(invoice.gst_number).trim() : ''
  const sub = toNum(invoice.subtotal)
  const tax = toNum(invoice.gst_amount)
  const tot = toNum(invoice.total)
  const canCheck = sub !== null && tax !== null && tot !== null
  const diff = canCheck ? money(tot - (sub + tax)) : null
  const computedSum = canCheck ? money((sub as number) + (tax as number)) : null
  const status = invoice.status ?? ''
  const threshold = findings.find((f): f is Extract<Finding, { kind: 'threshold' }> => f.kind === 'threshold') ?? null
  const decision = findings.find(f => f.kind === 'manual-approved' || f.kind === 'manual-rejected') ?? null

  const rawInvoiceDate = invoice.invoice_date ?? invoice.issue_date ?? invoice.date ?? null
  const rawDueDate = invoice.due_date ?? null
  const invoiceDateText = rawInvoiceDate ? String(rawInvoiceDate) : 'Not in record'
  const dueDateText = rawDueDate ? String(rawDueDate) : 'Not specified'

  const needsApproval = status === 'NEEDS_REVIEW' || (threshold !== null && decision === null)
  const canApprove = acting === null && status !== 'READY'
  const canReject = acting === null && status !== 'REJECTED'

  return (
    <div className="ir-ws">
      {tabs}
      <div className="ir-panes">
        {railPane}

        <section className="ir-pane ir-doc" data-on={pane === 'document' ? '' : undefined} aria-label="Invoice document">
          <div className="ir-ph">
            <span className="t mono mute">{fileName ?? 'No PDF attached'}</span>
            {pdf && (
              <a href={pdf} target="_blank" rel="noreferrer noopener" className="btn ghost sm">
                Open in new tab
              </a>
            )}
          </div>
          <div className="ir-frame">
            {pdf ? (
              <>
                {!pdfLoaded && <div className="skel" style={{ position: 'absolute', inset: 24 }} />}
                <iframe src={pdf} title="Invoice PDF" onLoad={() => setPdfLoaded(true)} />
              </>
            ) : (
              <div className="fl-empty-doc" role="region" aria-label="No attached PDF">
                <span className="mono fl-micro-cap">DOCUMENT STATUS · UNATTACHED</span>
                <h2 className="display fl-empty-doc-t">No PDF attached to this invoice</h2>
                <p className="mute fl-empty-doc-p">
                  This record (<span className="mono">#{invoice.id ?? id}</span>) has no source PDF file on record. Use the financial inspector on the right to verify extracted values and record a review decision.
                </p>
              </div>
            )}
          </div>
        </section>

        <section className="ir-pane ir-an" data-on={pane === 'analysis' ? '' : undefined} aria-label="Financial intelligence inspector">
          <div className="ir-scroll scroll">
            <header className="fl-insp-head rise" key={String(id)}>
              <div className="fl-id-bar">
                <span className="fl-inv-id mono">INV · #{invoice.id ?? id}</span>
                <StatusBadge status={invoice.status as string} />
              </div>

              <h1 className="ir-vendor">{invoice.vendor_name || 'Unknown vendor'}</h1>

              <div className="fl-hero-amt-wrap">
                <div className="ir-total">{inr(invoice.total)}</div>
                <span className="fl-micro-cap">Total amount · INR</span>
              </div>

              <dl className="fl-meta-strip" aria-label="Invoice dates">
                <div className="fl-meta-cell">
                  <dt className="fl-micro-cap">Invoice date</dt>
                  <dd className={`mono fl-meta-val${rawInvoiceDate ? '' : ' is-muted'}`}>{invoiceDateText}</dd>
                </div>
                <div className="fl-meta-cell">
                  <dt className="fl-micro-cap">Due date</dt>
                  <dd className={`mono fl-meta-val${rawDueDate ? '' : ' is-muted'}`}>{dueDateText}</dd>
                </div>
              </dl>
            </header>

            <section className="ir-sec" aria-label="AI and business intelligence findings">
              <div className="fl-sec-head">
                <div>
                  <span className="fl-micro-cap">INTELLIGENCE FINDINGS</span>
                  <h2 className="ir-sec-h">
                    {status === 'NEEDS_REVIEW' ? 'Detected review signals' : 'Review findings'}
                  </h2>
                </div>
                <span className="fl-sec-meta mono">
                  {findings.length > 0 ? `${findings.length} ${findings.length === 1 ? 'finding' : 'findings'}` : '0 findings'}
                </span>
              </div>

              {findings.length > 0 ? (
                <div className="fl-findings-stack">
                  {findings.map((f, i) => (
                    <FindingItem key={`${f.kind}-${i}`} f={f} index={i} />
                  ))}
                </div>
              ) : (
                <p className="fl-empty-note mute">No rule or AI findings were reported for this invoice.</p>
              )}

              {threshold && (
                <div className="fl-rule-callout" role="note" aria-label="Business approval rule">
                  <div className="fl-rule-head">
                    <span className="fl-epistemic-tag is-rule">Business Rule</span>
                    <span className="mono fl-rule-code">THRESHOLD_POLICY</span>
                  </div>
                  <p className="fl-rule-copy">
                    Policy requires manager sign-off above <strong className="mono">{inr(threshold.limit, true)}</strong> before disbursement.
                  </p>
                </div>
              )}
            </section>

            <section className="ir-sec" aria-label="Financial reconciliation">
              <div className="fl-sec-head">
                <div>
                  <span className="fl-micro-cap">FINANCIAL RECONCILIATION</span>
                  <h2 className="ir-sec-h">Extracted vs. calculated totals</h2>
                </div>
                <span className="fl-sec-meta mono">LEDGER CHECK</span>
              </div>

              <div className="fl-recon-box">
                <ReconRow label="Subtotal" kindTag="Extracted" value={<span className="mono">{inr(invoice.subtotal)}</span>} />
                <ReconRow label="GST amount" kindTag="Extracted" value={<span className="mono">{inr(invoice.gst_amount)}</span>} />
                <ReconRow
                  label="Subtotal + GST"
                  kindTag="Calculated"
                  value={<span className="mono">{computedSum !== null ? inr(computedSum) : '—'}</span>}
                />
                <ReconRow
                  label="Reported total"
                  kindTag="Extracted"
                  emphasis="total"
                  value={<span className="mono fl-total-inline">{inr(invoice.total)}</span>}
                />
                <ReconRow label="GSTIN" kindTag="Extracted">
                  <span className={`mono fl-gst-val${gst ? '' : ' is-muted'}`}>{gst || 'Not provided'}</span>
                  {gst && <CopyButton text={gst} label="Copy GST number" />}
                </ReconRow>
              </div>

              {canCheck && diff !== null ? (
                <div className="fl-verdict" style={toneVar(diff === 0 ? 'ok' : 'warn')} role="status">
                  <i aria-hidden />
                  <span>
                    {diff === 0
                      ? 'Reconciled: subtotal + GST matches reported total.'
                      : `Variance of ${inr(Math.abs(diff))}: reported total is ${diff > 0 ? 'above' : 'below'} subtotal + GST.`}
                  </span>
                </div>
              ) : (
                <p className="fl-verdict-muted cap">
                  Reconciliation requires numeric subtotal, GST amount, and total values.
                </p>
              )}
            </section>
          </div>

          <footer className="ir-foot" aria-label="Human approval">
            <div className="fl-foot-top">
              <div>
                <span className="fl-micro-cap">APPROVAL REQUIREMENT</span>
                <h2 className="ir-sec-h">
                  {needsApproval ? 'Manager approval needed' : 'Reviewer decision'}
                </h2>
              </div>
              <span className="fl-sec-meta mono">
                {needsApproval ? 'REQUIRED' : 'READY FOR ACTION'}
              </span>
            </div>

            {decision && (
              <p className="ir-decision">
                {decision.kind === 'manual-approved'
                  ? 'Recorded decision: approved manually.'
                  : 'Recorded decision: rejected manually.'}
              </p>
            )}

            {actionError && (
              <p role="alert" className="note bad pop">
                {actionError}
              </p>
            )}

            <div className="actions">
              <button
                type="button"
                className="btn fl-approve"
                onClick={() => handleAction('approve')}
                disabled={!canApprove}
                title={status === 'READY' ? 'This invoice is already Ready' : 'Approve this invoice'}
              >
                <Check size={15} strokeWidth={2.2} aria-hidden />
                <span>{acting === 'approve' ? 'Approving…' : status === 'READY' ? 'Approved' : 'Approve'}</span>
              </button>
              <button
                type="button"
                className="btn fl-reject"
                onClick={() => setConfirmReject(true)}
                disabled={!canReject}
                title={status === 'REJECTED' ? 'This invoice is already Rejected' : 'Reject this invoice'}
              >
                <X size={15} strokeWidth={2} aria-hidden />
                <span>{acting === 'reject' ? 'Rejecting…' : status === 'REJECTED' ? 'Rejected' : 'Reject'}</span>
              </button>
            </div>

            <p className="fl-foot-note cap">
              Action replaces prior rule findings with a manual note and returns to the queue.
            </p>
          </footer>
        </section>
      </div>

      {confirmReject && (
        <RejectDialog
          id={String(invoice.id ?? id)}
          busy={acting === 'reject'}
          onCancel={() => setConfirmReject(false)}
          onConfirm={() => handleAction('reject')}
        />
      )}
    </div>
  )
}
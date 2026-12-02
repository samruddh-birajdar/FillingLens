import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Check } from 'lucide-react'
import { StatusBadge, inr, toNum } from './lib/invoice'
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
      className="btn ghost sm"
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
      {done ? 'Copied' : 'Copy'}
    </button>
  )
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="line">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/** Amount against the limit, both read from the backend's own sentence. The overage is simple subtraction. */
function Gauge({ amount, limit }: { amount: number; limit: number }) {
  const max = Math.max(amount, limit) * 1.08
  const lp = (limit / max) * 100
  const ap = (amount / max) * 100
  const over = money(amount - limit)
  return (
    <>
      <div className="ir-gauge" role="img" aria-label={`Amount ${inr(amount)} against a limit of ${inr(limit)}`}>
        <i className="fill" style={{ width: `${Math.min(lp, ap)}%` }} />
        {over > 0 && <i className="over" style={{ left: `${lp}%`, width: `${ap - lp}%`, animationDelay: '.3s' }} />}
        <b className="mark" style={{ left: `${lp}%` }} />
      </div>
      <div className="ir-gauge-l">
        <span>Limit {inr(limit, true)}</span>
        {over > 0 ? <b>{inr(over)} over</b> : <span>Within limit</span>}
        <span>Invoice {inr(amount)}</span>
      </div>
    </>
  )
}

function FindingCard({ f, index }: { f: Finding; index: number }) {
  const meta = FINDING_META[f.kind]
  return (
    <article className="ir-find" style={{ ...toneVar(meta.tone), animationDelay: `${index * 70}ms` }}>
      <h3 className="ir-find-t">{meta.title}</h3>
      {meta.why && <p className="ir-find-why">{meta.why}</p>}
      {f.kind === 'threshold' && <Gauge amount={f.amount} limit={f.limit} />}
      {f.kind === 'math' && (
        <div className="ir-eq">
          <div><p className="cap">Subtotal + GST</p><p className="v">{inr(money(f.subtotal + f.gst))}</p></div>
          <div><p className="cap">Stated total</p><p className="v">{inr(f.total)}</p></div>
          <div><p className="cap">Difference</p><p className="v" style={{ color: 'var(--warn)' }}>{inr(money(f.total - (f.subtotal + f.gst)))}</p></div>
        </div>
      )}
      <p className="ir-find-ev" title="The backend's original sentence">{f.text}</p>
    </article>
  )
}

function RejectDialog({ id, busy, onConfirm, onCancel }: { id: string; busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { cancelRef.current?.focus() }, [])
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onCancel() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onCancel, busy])
  return (
    <div className="scrim mid" onMouseDown={e => e.target === e.currentTarget && !busy && onCancel()}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="reject-title" className="dlg glass">
        <h3 id="reject-title" className="display h-sub">Reject invoice #{id}?</h3>
        <p className="mute" style={{ marginTop: 10 }}>
          It will be marked Rejected, and the rule findings shown here will be replaced by a manual rejection note. It can still be approved later.
        </p>
        <div className="dlg-actions">
          <button ref={cancelRef} type="button" onClick={onCancel} disabled={busy} className="btn">Cancel</button>
          <button type="button" onClick={onConfirm} disabled={busy} className="btn danger">{busy ? 'Rejecting…' : 'Reject invoice'}</button>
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

  // Queue rail: the same list endpoint the overview uses, so you can switch invoices without going back.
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
    // A new id or a retry starts clean, so nothing from the previous invoice lingers.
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
      // Go back to the list; the queue shows the toast.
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
        <Link to="/invoice" className="link mute" style={{ fontSize: 13 }}>Overview</Link>
      </div>
      <div className="ir-rail-search">
        <input type="search" value={railQuery} onChange={e => setRailQuery(e.target.value)} placeholder="Search vendor or invoice #" aria-label="Search the queue" className="field sm" style={{ width: '100%' }} />
      </div>
      <div className="ir-rail-list scroll">
        {railState === 'loading' && (
          <div role="status" aria-busy="true" aria-label="Loading queue" style={{ padding: 12 }}>
            {[0, 1, 2, 3, 4].map(i => <div key={i} className="skel" style={{ height: 56, marginBottom: 8 }} />)}
          </div>
        )}
        {railState === 'error' && (
          <div style={{ padding: 16 }}>
            <p role="alert" className="note bad">Couldn't load the queue.</p>
            <button type="button" className="btn sm" style={{ marginTop: 12 }} onClick={() => setRailAttempt(a => a + 1)}>Try again</button>
          </div>
        )}
        {railState === 'ready' && railVisible.length === 0 && <p className="mute" style={{ padding: 16 }}>No invoices match.</p>}
        {railState === 'ready' && railVisible.map(inv => {
          const active = String(inv.id) === String(id)
          return (
            <Link key={inv.id} to={`/invoice/${inv.id}`} className="ir-ri" aria-current={active ? 'page' : undefined} onClick={() => setPane('analysis')} ref={el => { if (active && el) el.scrollIntoView({ block: 'nearest' }) }}>
              <span className="nm">{inv.vendor || 'Unknown vendor'}</span>
              <span className="am">{inr(inv.total, true)}</span>
              <span className="sub"><span className="mono">#{inv.id}</span><StatusBadge status={inv.status} size="sm" /></span>
            </Link>
          )
        })}
      </div>
    </aside>
  )

  const tabs = (
    <div role="tablist" aria-label="Workspace view" className="ir-ptabs">
      {PANES.map(p => (
        <button key={p.key} type="button" role="tab" aria-selected={pane === p.key} className="ir-ptab" onClick={() => setPane(p.key)}>{p.label}</button>
      ))}
    </div>
  )

  /* ───── loading ───── */
  if (phase === 'loading') {
    return (
      <div className="ir-ws" role="status" aria-busy="true" aria-label="Loading invoice">
        {tabs}
        <div className="ir-panes">
          {railPane}
          <section className="ir-pane ir-doc" data-on={pane === 'document' ? '' : undefined}>
            <div className="skel" style={{ flex: 1, margin: 12, borderRadius: 10 }} />
          </section>
          <section className="ir-pane ir-an" data-on={pane === 'analysis' ? '' : undefined}>
            <div className="ir-scroll">
              <div className="skel" style={{ height: 14, width: 120 }} />
              <div className="skel" style={{ height: 30, width: '70%', marginTop: 18 }} />
              <div className="skel" style={{ height: 48, width: '50%', marginTop: 22 }} />
              <div className="skel" style={{ height: 140, marginTop: 30 }} />
            </div>
          </section>
        </div>
      </div>
    )
  }

  /* ───── not found / error ───── */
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
        <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
          {!notFound && <button type="button" onClick={retryLoad} className="btn primary">Try again</button>}
          <Link to="/invoice" className="btn">Back to queue</Link>
        </div>
      </div>
    )
  }

  /* ───── ready ───── */
  const findings = (Array.isArray(invoice.reasons) ? invoice.reasons.map(r => String(r)) : []).map(parseFinding)
  const pdf = invoice.file_path ? fileUrl(invoice.file_path) : null
  const fileName = invoice.file_path ? invoice.file_path.split('/').pop() : null
  const gst = invoice.gst_number ? String(invoice.gst_number) : ''
  const sub = toNum(invoice.subtotal)
  const tax = toNum(invoice.gst_amount)
  const tot = toNum(invoice.total)
  const canCheck = sub !== null && tax !== null && tot !== null
  const diff = canCheck ? money(tot - (sub + tax)) : null
  const status = invoice.status ?? ''
  const threshold = findings.find((f): f is Extract<Finding, { kind: 'threshold' }> => f.kind === 'threshold') ?? null
  const decision = findings.find(f => f.kind === 'manual-approved' || f.kind === 'manual-rejected') ?? null

  return (
    <div className="ir-ws">
      {tabs}
      <div className="ir-panes">
        {railPane}

        {/* Document */}
        <section className="ir-pane ir-doc" data-on={pane === 'document' ? '' : undefined} aria-label="Invoice document">
          <div className="ir-ph">
            <span className="t mono mute">{fileName ?? 'Invoice PDF'}</span>
            {pdf && <a href={pdf} target="_blank" rel="noreferrer noopener" className="btn ghost sm">Open in new tab</a>}
          </div>
          <div className="ir-frame">
            {pdf ? (
              <>
                {!pdfLoaded && <div className="skel" aria-hidden style={{ position: 'absolute', inset: 12, borderRadius: 10 }} />}
                <iframe src={pdf} title="Invoice PDF" onLoad={() => setPdfLoaded(true)} />
              </>
            ) : (
              <div className="state" style={{ alignItems: 'center', textAlign: 'center' }}>
                <p className="mute">No PDF attached to this invoice.</p>
              </div>
            )}
          </div>
          <div className="ir-extract" aria-label="Fields extracted from the document">
            {[
              ['Vendor', invoice.vendor_name || 'Not provided'],
              ['GST number', gst || 'Not provided'],
              ['Subtotal', inr(invoice.subtotal)],
              ['GST amount', inr(invoice.gst_amount)],
              ['Total', inr(invoice.total)],
            ].map(([k, v]) => (
              <div key={k} className="ir-ex">
                <p className="cap">{k}</p>
                <p className="v">{v}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Analysis */}
        <section className="ir-pane ir-an" data-on={pane === 'analysis' ? '' : undefined} aria-label="Invoice analysis">
          <div className="ir-scroll scroll">
            <div className="rise" key={String(id)}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 16px' }}>
                <span className="mono mute">#{invoice.id ?? id}</span>
                <StatusBadge status={invoice.status} />
              </div>
              <h1 className="ir-vendor">{invoice.vendor_name || 'Unknown vendor'}</h1>
              <div className="ir-total">{inr(invoice.total)}</div>
              <p className="cap" style={{ marginTop: 6 }}>Total including GST</p>
            </div>

            <section className="ir-sec" aria-label="Rule findings">
              <h2 className="ir-sec-h">
                {status === 'NEEDS_REVIEW' ? 'Why this needs a person' : 'Rule findings'}
                <span className="ir-src">rules engine{findings.length > 0 ? `, ${findings.length}` : ''}</span>
              </h2>
              {findings.length > 0 ? (
                findings.map((f, i) => <FindingCard key={i} f={f} index={i} />)
              ) : (
                <p className="mute" style={{ marginTop: 12 }}>No rule findings were returned for this invoice.</p>
              )}
            </section>

            {threshold && (
              <section className="ir-sec" aria-label="Approval rule">
                <h2 className="ir-sec-h">Approval rule<span className="ir-src">business rule</span></h2>
                <div className="ir-rule">
                  <p>
                    Invoices above <strong className="mono">{inr(threshold.limit, true)}</strong> need manager approval. This invoice is{' '}
                    <strong className="mono">{inr(money(threshold.amount - threshold.limit))}</strong> over the limit.
                  </p>
                </div>
              </section>
            )}

            <section className="ir-sec" aria-label="Calculations">
              <h2 className="ir-sec-h">Calculations<span className="ir-src">calculated here</span></h2>
              <dl className="recon">
                <Line label="Subtotal">{inr(invoice.subtotal)}</Line>
                <Line label="GST amount">{inr(invoice.gst_amount)}</Line>
                <Line label="Subtotal plus GST">{canCheck ? inr(money((sub as number) + (tax as number))) : '—'}</Line>
                <Line label="Reported total">{inr(invoice.total)}</Line>
              </dl>
              {canCheck && diff !== null && (
                <p className="recon-verdict" style={toneVar(diff === 0 ? 'ok' : 'warn')}>
                  <i aria-hidden />
                  {diff === 0 ? 'Subtotal plus GST equals the reported total.' : `Reported total is ${inr(Math.abs(diff))} ${diff > 0 ? 'above' : 'below'} subtotal plus GST.`}
                </p>
              )}
              <p className="cap" style={{ marginTop: 6 }}>Worked out in your browser from the extracted figures. It is not a rule or AI finding.</p>
            </section>

            <section className="ir-sec" aria-label="Extracted data">
              <h2 className="ir-sec-h">Extracted invoice data<span className="ir-src">read from the PDF</span></h2>
              <dl className="recon">
                <Line label="Vendor">{invoice.vendor_name || 'Not provided'}</Line>
                <Line label="GST number">
                  <span className="mono">{gst || 'Not provided'}</span>
                  {gst && <CopyButton text={gst} label="Copy GST number" />}
                </Line>
              </dl>
              <p className="cap" style={{ marginTop: 6 }}>Compare these with the document, and the figures under the PDF.</p>
            </section>
          </div>

          <div className="ir-foot">
            <p className="ir-sec-h" style={{ marginBottom: 10 }}>Human review<span className="ir-src">your decision</span></p>
            {decision && <p className="ir-decision">{decision.kind === 'manual-approved' ? 'A person approved this invoice.' : 'A person rejected this invoice.'}</p>}
            {actionError && <p role="alert" className="note bad pop" style={{ marginBottom: 12 }}>{actionError}</p>}
            <div className="actions">
              <button type="button" className="btn approve" onClick={() => handleAction('approve')} disabled={acting !== null || status === 'READY'} title={status === 'READY' ? 'This invoice is already Ready' : 'Approve this invoice'}>
                <Check size={16} strokeWidth={2.4} aria-hidden />
                {acting === 'approve' ? 'Approving…' : status === 'READY' ? 'Already ready' : 'Approve'}
              </button>
              <button type="button" className="btn danger" onClick={() => setConfirmReject(true)} disabled={acting !== null || status === 'REJECTED'}>
                {acting === 'reject' ? 'Rejecting…' : 'Reject'}
              </button>
            </div>
            <p className="cap" style={{ marginTop: 10, textAlign: 'center' }}>
              Either action replaces the rule findings with a manual note and returns you to the queue.
            </p>
          </div>
        </section>
      </div>

      {confirmReject && (
        <RejectDialog id={String(invoice.id ?? id)} busy={acting === 'reject'} onCancel={() => setConfirmReject(false)} onConfirm={() => handleAction('reject')} />
      )}
    </div>
  )
}
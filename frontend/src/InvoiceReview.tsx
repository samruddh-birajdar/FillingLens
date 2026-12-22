import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowRight, ArrowUp, RefreshCw } from 'lucide-react'
import { StatusBadge, STATUS_META, STATUS_ORDER, inr, toNum } from './lib/invoice'
import type { Invoice, InvoiceStatus } from './lib/invoice'
import { summarize } from './lib/findings'
import { DeskLayer, DeskNotices, UploadActions, computeStats, useInvoiceDesk, API } from './lib/desk'
import { Toast, glow } from './ui'
import Dashboard from './Dashboard.tsx'

type Filter = 'ALL' | InvoiceStatus
type SortKey = 'queue' | 'high' | 'low' | 'vendor'

const PAGE = 50

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'queue', label: 'Newest first' },
  { key: 'high', label: 'Amount: high to low' },
  { key: 'low', label: 'Amount: low to high' },
  { key: 'vendor', label: 'Vendor A–Z' },
]

const TABS: { key: Filter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  ...STATUS_ORDER.map(s => ({ key: s as Filter, label: STATUS_META[s].label })),
]

const TONE: Record<InvoiceStatus, 'ok' | 'warn' | 'bad'> = { READY: 'ok', NEEDS_REVIEW: 'warn', REJECTED: 'bad' }
const LAST_KEY = 'filinglens:last-invoice'
const remember = (id: number | string) => { try { sessionStorage.setItem(LAST_KEY, String(id)) } catch {} }
const recall = () => { try { return sessionStorage.getItem(LAST_KEY) } catch { return null } }

function Row({ inv, selected }: { inv: Invoice; selected: boolean }) {
  const vendor = (inv.vendor ?? '').toString().trim()
  const sm = summarize(inv.reasons)
  const reason = sm.findings[0]?.text ?? ''
  const n = sm.findings.length
  return (
    <li
      className="row ir-tr"
      data-tone={inv.status in TONE ? TONE[inv.status] : 'dim'}
      data-flag={inv.status === 'NEEDS_REVIEW' ? '' : undefined}
      data-selected={selected ? '' : undefined}
      onMouseMove={glow}
    >
      <div className="c c-id">
        <span className="idv mono">#{inv.id}</span>
        <span className="sub">{n === 0 ? 'No findings' : `${n} ${n === 1 ? 'finding' : 'findings'}`}</span>
      </div>
      <div className="c c-vendor">
        <Link to={`/invoice/${inv.id}`} className="vn ir-link" onClick={() => remember(inv.id)} aria-current={selected ? 'true' : undefined}>
          {vendor || 'Unknown vendor'}
        </Link>
        <span className="sub" title={reason}>{reason || '\u00a0'}</span>
      </div>
      <div className="c c-amt">
        <span className="av">{inr(inv.total)}</span>
        <span className="sub over">{sm.over !== null && sm.over > 0 ? `+${inr(sm.over)} over limit` : '\u00a0'}</span>
      </div>
      <div className="c c-st">
        <StatusBadge status={inv.status} size="sm" />
        <span className="sub">{sm.requirement ?? '\u00a0'}</span>
      </div>
      <div className="c c-act">
        <Link to={`/invoice/${inv.id}`} className="btn ghost sm ir-inspect" onClick={() => remember(inv.id)} tabIndex={-1} aria-hidden>
          Inspect <ArrowRight size={14} strokeWidth={1.8} />
        </Link>
      </div>
    </li>
  )
}

function Th({ label, sort, asc, desc, onClick, right }: { label: string; sort: SortKey; asc?: SortKey; desc?: SortKey; onClick: () => void; right?: boolean }) {
  const active = sort === asc || sort === desc
  return (
    <button type="button" className={`th${right ? ' r' : ''}`} onClick={onClick} aria-sort={active ? (sort === desc ? 'descending' : 'ascending') : 'none'} data-active={active ? '' : undefined}>
      {label}
      {active && (sort === desc ? <ArrowDown size={12} strokeWidth={2} /> : <ArrowUp size={12} strokeWidth={2} />)}
    </button>
  )
}

function InvoiceReviewSkeleton() {
  return (
    <div className="ir-tbl ir-rise" role="status" aria-busy="true" aria-label="Loading invoices">
      <div className="ir-card-h">
        <div className="skel" style={{ width: 120, height: 20 }} />
        <div className="skel" style={{ width: 80, height: 16 }} />
      </div>
      <div className="queue-bar">
        <div style={{ display: 'flex', gap: 22 }}>
          {[1, 2, 3].map(i => <div key={i} className="skel" style={{ width: 60, height: 28 }} />)}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <div className="skel" style={{ width: 200, height: 36 }} />
          <div className="skel" style={{ width: 140, height: 36 }} />
        </div>
      </div>
      <ul className="ledger" style={{ borderTop: 0 }}>
        {[0, 1, 2, 3, 4, 5].map(i => (
          <li key={i} className="ir-tr" style={{ opacity: 0.6 }}>
            <div className="c c-id"><div className="skel" style={{ width: 60, height: 14 }} /><div className="skel" style={{ width: 80, height: 12, marginTop: 4 }} /></div>
            <div className="c c-vendor"><div className="skel" style={{ width: '60%', height: 16 }} /><div className="skel" style={{ width: '80%', height: 12, marginTop: 4 }} /></div>
            <div className="c c-amt"><div className="skel" style={{ width: 80, height: 16 }} /><div className="skel" style={{ width: 60, height: 12, marginTop: 4 }} /></div>
            <div className="c c-st"><div className="skel" style={{ width: 80, height: 20 }} /><div className="skel" style={{ width: 100, height: 12, marginTop: 4 }} /></div>
            <div className="c c-act" />
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function InvoiceReview() {
  const desk = useInvoiceDesk()
  const { invoices, listState } = desk
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('queue')
  const [selected] = useState(recall)

  const raw = params.get('status')
  const filter: Filter = raw && (STATUS_ORDER as string[]).includes(raw) ? (raw as InvoiceStatus) : 'ALL'
  const reviewAll = () => {
    setFilter('NEEDS_REVIEW')
    setQuery('')
    document.getElementById('register')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const setFilter = (f: Filter) => setParams(f === 'ALL' ? {} : { status: f }, { replace: true })

  const stats = useMemo(() => computeStats(invoices), [invoices])
  const counts: Record<Filter, number> = { ALL: stats.n, READY: stats.by.READY.n, NEEDS_REVIEW: stats.by.NEEDS_REVIEW.n, REJECTED: stats.by.REJECTED.n }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = invoices.filter(inv => {
      if (filter !== 'ALL' && inv.status !== filter) return false
      if (!q) return true
      return String(inv.vendor ?? '').toLowerCase().includes(q) || String(inv.id).includes(q)
    })
    if (sort === 'vendor') list.sort((a, b) => String(a.vendor ?? '').localeCompare(String(b.vendor ?? '')))
    else if (sort === 'high') list.sort((a, b) => (toNum(b.total) ?? 0) - (toNum(a.total) ?? 0))
    else if (sort === 'low') list.sort((a, b) => (toNum(a.total) ?? 0) - (toNum(b.total) ?? 0))
    return list
  }, [invoices, filter, query, sort])

  // Only draw one page of rows at a time. Totals and search still cover every invoice.
  const [limit, setLimit] = useState(PAGE)
  useEffect(() => setLimit(PAGE), [filter, query, sort])
  const selectedAt = selected ? visible.findIndex(inv => String(inv.id) === selected) : -1
  const rows = visible.slice(0, Math.max(limit, selectedAt + 1))

  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    if (scrolled || !selected || visible.length === 0) return
    document.querySelector('.ir-tr[data-selected]')?.scrollIntoView({ block: 'center' })
    setScrolled(true)
  }, [visible, selected, scrolled])

  const filtering = filter !== 'ALL' || query.trim() !== ''
  const loading = listState === 'loading'
  const offline = listState === 'error' && invoices.length === 0
  const empty = listState === 'ready' && invoices.length === 0

  return (
    <div className="ir scroll" {...desk.dropProps}>
      <DeskLayer desk={desk} />
      <div className="ir-wrap">
        <header className="ir-head">
          <div>
            <h1 className="display ir-title">Invoice review</h1>
            <p className="mono mute" style={{ marginTop: 4 }}>
              {loading ? 'Loading the queue…' : offline ? 'Queue unavailable' : `${stats.n} ${stats.n === 1 ? 'invoice' : 'invoices'}, ${stats.by.NEEDS_REVIEW.n} awaiting review`}
            </p>
          </div>
          {!offline && <UploadActions desk={desk} />}
        </header>

        <DeskNotices desk={desk} />

        {offline && (
          <div style={{ marginTop: 32, maxWidth: 520 }}>
            <h2 className="display h-sub">The assistant is offline.</h2>
            <p className="mute" style={{ marginTop: 8 }}>Start the backend, then try again.</p>
            <p role="alert" className="note bad" style={{ marginTop: 16 }}>
              Could not reach the backend at <span className="mono">{API}</span>.
            </p>
            <button type="button" className="btn" style={{ marginTop: 16 }} onClick={desk.retry}>Try again</button>
          </div>
        )}

        {loading && <InvoiceReviewSkeleton />}

        {empty && (
          <div className="ir-panel" style={{ marginTop: 24, maxWidth: 560 }}>
            <h2 className="display h-sub">No invoices yet.</h2>
            <p className="mute" style={{ marginTop: 8 }}>Upload a PDF, or drop one anywhere on this page. Load the sample invoice to see how review works.</p>
          </div>
        )}

        {listState === 'ready' && invoices.length > 0 && <Dashboard invoices={invoices} onReviewAll={reviewAll} />}

        {!offline && !loading && !empty && (
          <section id="register" className="ir-tbl" aria-label="Invoice register" style={{ marginTop: 16, scrollMarginTop: 12 }}>
            <div className="ir-card-h">
              <h2>Invoice register</h2>
              <span className="mono mute">{rows.length} of {visible.length} shown</span>
            </div>
            <div className="queue-bar">
              <div className="ftabs" role="group" aria-label="Filter by status">
                {TABS.map(t => (
                  <button key={t.key} type="button" className="ftab" aria-pressed={filter === t.key} onClick={() => setFilter(t.key)}>
                    {t.label}
                    <span className="mono">{counts[t.key]}</span>
                  </button>
                ))}
              </div>
              <div className="queue-tools">
                <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search vendor or invoice #" aria-label="Search invoices" className="field sm" />
                <select value={sort} onChange={e => setSort(e.target.value as SortKey)} aria-label="Sort invoices" className="field sm">
                  {SORTS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
                <button type="button" onClick={desk.refresh} disabled={desk.refreshing} aria-label="Refresh queue" aria-busy={desk.refreshing} title="Refresh queue" className="btn icon sm">
                  <RefreshCw size={15} strokeWidth={1.8} className={desk.refreshing ? 'spin' : undefined} />
                </button>
              </div>
            </div>

            <p className="sr-only" aria-live="polite">{`${rows.length} of ${visible.length} invoices shown`}</p>

            {visible.length === 0 ? (
              <div style={{ padding: '36px 20px' }}>
                <p className="display h-sub">No invoices match.</p>
                <p className="mute" style={{ marginTop: 8 }}>Try a different search or status.</p>
                {filtering && (
                  <button type="button" className="link" style={{ marginTop: 16 }} onClick={() => { setFilter('ALL'); setQuery('') }}>
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="ir-cols">
                  <Th label="Invoice" sort={sort} asc="queue" onClick={() => setSort('queue')} />
                  <Th label="Vendor" sort={sort} asc="vendor" onClick={() => setSort('vendor')} />
                  <Th label="Amount" sort={sort} asc="low" desc="high" right onClick={() => setSort(sort === 'high' ? 'low' : 'high')} />
                  <span className="th">Status</span>
                  <span className="th" aria-hidden />
                </div>
                <ul className="ledger" style={{ borderTop: 0 }}>
                  {rows.map(inv => <Row key={inv.id} inv={inv} selected={String(inv.id) === selected} />)}
                </ul>
                {rows.length < visible.length && (
                  <div style={{ padding: 16, textAlign: 'center' }}>
                    <button type="button" className="btn" onClick={() => setLimit(rows.length + PAGE)}>
                      Show {Math.min(PAGE, visible.length - rows.length)} more
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        )}
      </div>

      <Toast text={desk.notice && !desk.notice.error ? desk.notice.text : null} />
    </div>
  )
}
import { useMemo } from 'react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, RefreshCw } from 'lucide-react'
import { STATUS_META, STATUS_ORDER, inr, toNum } from './lib/invoice'
import type { InvoiceStatus } from './lib/invoice'
import { FINDING_META, summarize } from './lib/findings'
import { DeskLayer, DeskNotices, UploadActions, computeStats, useInvoiceDesk, API } from './lib/desk'
import { CountUp, Toast } from './ui'

type BarTone = 'ok' | 'warn' | 'bad'
const TONE: Record<InvoiceStatus, BarTone> = { READY: 'ok', NEEDS_REVIEW: 'warn', REJECTED: 'bad' }
const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0)
const hhmm = (d: Date) => d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })

export default function Overview() {
  const desk = useInvoiceDesk()
  const { invoices, listState } = desk
  const stats = useMemo(() => computeStats(invoices), [invoices])

  // Largest first, so the biggest decision sits at the top.
  const attention = useMemo(
    () => invoices.filter(i => i.status === 'NEEDS_REVIEW').sort((a, b) => (toNum(b.total) ?? 0) - (toNum(a.total) ?? 0)),
    [invoices],
  )
  const groups = useMemo(
    () =>
      STATUS_ORDER.map(s => {
        const items = invoices.filter(i => i.status === s).sort((a, b) => (toNum(b.total) ?? 0) - (toNum(a.total) ?? 0))
        return { s, items, sum: stats.by[s].sum }
      }).filter(g => g.items.length > 0 && g.sum > 0),
    [invoices, stats],
  )

  const loading = listState === 'loading'
  const offline = listState === 'error' && invoices.length === 0
  const empty = listState === 'ready' && invoices.length === 0
  const waiting = stats.by.NEEDS_REVIEW
  const shown = attention.slice(0, 5)

  return (
    <div className="ir scroll" {...desk.dropProps}>
      <DeskLayer desk={desk} />
      <div className="ir-wrap">
        <header className="ir-head">
          <div>
            <h1 className="display ir-title">Financial intelligence</h1>
            <p className="mono mute" style={{ marginTop: 4 }}>
              {loading ? 'Loading invoice operations…' : offline ? 'Queue unavailable' : `Invoice operations, ${desk.updatedAt ? `live as of ${hhmm(desk.updatedAt)}` : 'live'}`}
            </p>
          </div>
          {!offline && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn icon" onClick={desk.refresh} disabled={desk.refreshing || loading} aria-label="Refresh" aria-busy={desk.refreshing} title="Refresh">
                <RefreshCw size={15} strokeWidth={1.8} />
              </button>
              <UploadActions desk={desk} />
            </div>
          )}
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

        {loading && (
          <div role="status" aria-busy="true" aria-label="Loading overview" style={{ marginTop: 24 }}>
            <div className="skel" style={{ height: 88 }} />
            <div className="skel" style={{ height: 230, marginTop: 16 }} />
            <div className="skel" style={{ height: 150, marginTop: 16 }} />
          </div>
        )}

        {empty && (
          <div className="ir-panel" style={{ marginTop: 24, maxWidth: 560 }}>
            <h2 className="display h-sub">No invoices yet.</h2>
            <p className="mute" style={{ marginTop: 8 }}>
              Upload a PDF, or drop one anywhere on this page. Load the sample invoice to see how review works.
            </p>
          </div>
        )}

        {listState === 'ready' && invoices.length > 0 && (
          <>
            {/* Financial summary: one horizontal data strip */}
            <section className="ir-strip rise" aria-label="Financial summary">
              <div className="ir-stat">
                <p className="cap">Invoices processed</p>
                <p className="ir-stat-v"><CountUp value={stats.n} /></p>
              </div>
              <div className="ir-stat" data-tone="accent">
                <p className="cap">Total invoice value</p>
                <p className="ir-stat-v">{inr(stats.sum, true)}</p>
              </div>
              <div className="ir-stat" data-tone={waiting.n > 0 ? 'warn' : undefined}>
                <p className="cap">Awaiting review</p>
                <p className="ir-stat-v"><CountUp value={waiting.n} /></p>
                <p className="cap num" style={{ marginTop: 2 }}>{waiting.n > 0 ? `${inr(waiting.sum, true)} waiting` : 'Nothing waiting'}</p>
              </div>
              <div className="ir-stat" data-tone="ok">
                <p className="cap">Ready</p>
                <p className="ir-stat-v"><CountUp value={stats.by.READY.n} /></p>
                <p className="cap" style={{ marginTop: 2 }}>{stats.manualOk} approved manually</p>
              </div>
              <div className="ir-stat" data-tone="bad">
                <p className="cap">Rejected</p>
                <p className="ir-stat-v"><CountUp value={stats.by.REJECTED.n} /></p>
                <p className="cap" style={{ marginTop: 2 }}>{stats.manualNo} rejected manually</p>
              </div>
            </section>

            {/* Requires attention */}
            <section className="ir-attn" data-empty={attention.length === 0 ? '' : undefined} aria-label="Requires attention">
              <div className="ir-attn-h">
                <div>
                  <h2 className="display">Requires attention</h2>
                  <p className="cap" style={{ marginTop: 2 }}>
                    {attention.length > 0 ? `${attention.length} ${attention.length === 1 ? 'invoice is' : 'invoices are'} waiting for a person, largest first.` : 'Nothing is waiting for a person.'}
                  </p>
                </div>
                {attention.length > 0 && <span className="at-total num">{inr(waiting.sum, true)}</span>}
              </div>
              {shown.map((inv, i) => {
                const sm = summarize(inv.reasons)
                const reason = (Array.isArray(inv.reasons) && inv.reasons[0]) || 'Needs review.'
                return (
                  <div key={inv.id} className="at-row" style={{ animationDelay: `${i * 60}ms` }}>
                    <span className="mono mute">#{inv.id}</span>
                    <div className="at-v">
                      <p className="at-name">{inv.vendor || 'Unknown vendor'}</p>
                      {sm.requirement && <span className="chip" data-tone="warn">{sm.requirement}</span>}
                    </div>
                    <p className="at-reason" title={String(reason)}>{String(reason)}</p>
                    <div className="at-amt">
                      <span className="mono">{inr(inv.total)}</span>
                      {sm.over !== null && sm.over > 0 && <span className="mono" style={{ color: 'var(--warn)', fontSize: '.75rem' }}>+{inr(sm.over)} over limit</span>}
                    </div>
                    <Link to={`/invoice/${inv.id}`} className="btn sm">Inspect <ArrowRight size={14} strokeWidth={1.8} aria-hidden /></Link>
                  </div>
                )
              })}
              {attention.length > shown.length && (
                <Link to="/invoice?status=NEEDS_REVIEW" className="at-more link">View all {attention.length} in the register</Link>
              )}
            </section>

            {/* Financial activity: every invoice as a slice sized by its value */}
            <div className="ir-viz">
              <section className="ir-panel" aria-label="Invoice value by status">
                <div className="ir-panel-h">
                  <h2>Invoice value by status</h2>
                  <span className="mono mute">each slice is one invoice</span>
                </div>
                {groups.length > 0 ? (
                  <div className="ribbon">
                    {groups.map((g, gi) => (
                      <div key={g.s} className="rg" data-tone={TONE[g.s]} style={{ flexGrow: g.sum }}>
                        <div className="rg-bar">
                          {g.items.map((inv, i) => (
                            <Link
                              key={inv.id}
                              to={`/invoice/${inv.id}`}
                              className="slice"
                              style={{ flexGrow: toNum(inv.total) ?? 0, animationDelay: `${gi * 120 + i * 30}ms` } as CSSProperties}
                              title={`#${inv.id} ${inv.vendor || 'Unknown vendor'}: ${inr(inv.total)}`}
                              aria-label={`Invoice ${inv.id}, ${inv.vendor || 'unknown vendor'}, ${inr(inv.total)}, ${STATUS_META[g.s].label}`}
                            />
                          ))}
                        </div>
                        <p className="rg-cap">
                          <span className="truncate">{STATUS_META[g.s].label}</span>
                          <span className="mono">{inr(g.sum, true)}</span>
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mute">No invoice values to chart yet.</p>
                )}
                <div className="vleg">
                  <div className="vrow head"><span>Status</span><span className="r">Count</span><span className="r">Value</span><span className="r">Share</span></div>
                  {STATUS_ORDER.map(s => (
                    <div key={s} className="vrow" data-tone={TONE[s]}>
                      <span><i className="sw" />{STATUS_META[s].label}</span>
                      <span className="r mono">{stats.by[s].n}</span>
                      <span className="r mono">{inr(stats.by[s].sum, true)}</span>
                      <span className="r mono mute">{Math.round(pct(stats.by[s].sum, stats.sum))}%</span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="ir-panel" aria-label="Findings behind the queue" style={{ alignSelf: 'start' }}>
                <div className="ir-panel-h">
                  <h2>Rule findings</h2>
                  <span className="mono mute">{waiting.n + stats.by.REJECTED.n} not ready</span>
                </div>
                {stats.issues.length > 0 ? (
                  stats.issues.map(({ kind, n }) => (
                    <div key={kind} className="issue" data-tone={FINDING_META[kind].tone}>
                      <span>{FINDING_META[kind].title}</span>
                      <span className="n">{n}</span>
                    </div>
                  ))
                ) : (
                  <p className="mute">No rule findings are open. Every invoice either passed or was decided by a person.</p>
                )}
                <Link to="/invoice" className="btn block" style={{ marginTop: 20 }}>Open the invoice register</Link>
              </section>
            </div>
          </>
        )}
      </div>

      <Toast text={desk.notice && !desk.notice.error ? desk.notice.text : null} />
    </div>
  )
}
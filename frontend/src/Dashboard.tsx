import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, FileText, IndianRupee, Clock, CheckCircle2, XCircle } from 'lucide-react'
import { STATUS_META, STATUS_ORDER, inr, toNum } from './lib/invoice'
import type { Invoice, InvoiceStatus } from './lib/invoice'
import { FINDING_META, summarize } from './lib/findings'
import { computeStats } from './lib/desk'
import { CountUp } from './ui'

const TONE: Record<InvoiceStatus, 'ok' | 'warn' | 'bad'> = { 
  READY: 'ok', 
  NEEDS_REVIEW: 'warn', 
  REJECTED: 'bad' 
}
const SHOWN = 3
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function shares(values: number[]) {
  const total = values.reduce((a, b) => a + b, 0)
  const raw = values.map(v => (total > 0 ? (v / total) * 100 : 0))
  const ints = raw.map(Math.floor)
  let left = total > 0 ? 100 - ints.reduce((a, b) => a + b, 0) : 0
  raw
    .map((r, i) => ({ i, f: r - Math.floor(r) }))
    .sort((a, b) => b.f - a.f)
    .forEach(({ i }) => {
      if (left > 0 && raw[i] > 0) {
        ints[i] += 1
        left -= 1
      }
    })
  const label = raw.map((r, i) => (total === 0 ? '—' : r === 0 ? '0%' : r < 0.5 ? '<1%' : `${ints[i]}%`))
  return { raw, label }
}

function Donut({ parts }: { parts: { n: number; tone: 'ok' | 'bad' | 'warn' }[] }) {
  const R = 17
  const C = 2 * Math.PI * R
  const total = parts.reduce((a, p) => a + p.n, 0)
  let offset = 0
  return (
    <svg width="48" height="48" viewBox="0 0 44 44" aria-label="Status distribution" className="att-donut">
      <circle cx="22" cy="22" r={R} fill="none" stroke="var(--line)" strokeWidth="3" />
      {total > 0 &&
        parts.filter(p => p.n > 0).map((p, i) => {
          const len = (p.n / total) * C
          const el = (
            <circle
              key={i}
              cx="22" cy="22" r={R} fill="none"
              stroke={`var(--${p.tone})`} strokeWidth="3"
              strokeDasharray={`${Math.max(len - 1.5, 0.5)} ${C}`} strokeDashoffset={-offset}
              transform="rotate(-90 22 22)"
            />
          )
          offset += len
          return el
        })}
    </svg>
  )
}

export default function Dashboard({ invoices, onReviewAll }: { invoices: Invoice[]; onReviewAll?: () => void }) {
  const stats = useMemo(() => computeStats(invoices), [invoices])

  const attention = useMemo(
    () => invoices
      .filter(i => i.status === 'NEEDS_REVIEW')
      .sort((a, b) => (toNum(b.total) ?? 0) - (toNum(a.total) ?? 0)),
    [invoices],
  )

  const rows = useMemo(() => {
    const base = STATUS_ORDER.map(s => ({
      s,
      n: stats.by[s].n,
      sum: stats.by[s].sum,
      items: invoices.filter(i => i.status === s).sort((a, b) => (toNum(b.total) ?? 0) - (toNum(a.total) ?? 0)),
    }))
    const sh = shares(base.map(r => r.sum))
    return base.map((r, i) => ({ ...r, raw: sh.raw[i], label: sh.label[i] }))
  }, [invoices, stats])

  const waiting = stats.by.NEEDS_REVIEW
  const ready = stats.by.READY
  const rejected = stats.by.REJECTED
  const shown = attention.slice(0, SHOWN)
  const byPerson = stats.manualOk + stats.manualNo
  const byRules = stats.n - waiting.n - byPerson

  return (
    <>
      {/* ─────────────────────────────────────────────────────────────
          PREMIUM KPI STRIP (With Icon Containers)
          ───────────────────────────────────────────────────────────── */}
      <section className="ir-strip rise" aria-label="Financial summary">
        <div className="ir-stat">
          <div className="ir-stat-header">
            <div className="ir-stat-icon" data-tone="accent"><FileText size={16} /></div>
            <p className="cap">Invoices processed</p>
          </div>
          <p className="ir-stat-v"><CountUp value={stats.n} /></p>
          <p className="sub">in the register</p>
        </div>
        
        <div className="ir-stat" data-tone="accent">
          <div className="ir-stat-header">
            <div className="ir-stat-icon" data-tone="accent"><IndianRupee size={16} /></div>
            <p className="cap">Total invoice value</p>
          </div>
          <p className="ir-stat-v">
            <CountUp value={stats.sum} format={(n) => inr(n, true)} />
          </p>
          <p className="sub">across all statuses</p>
        </div>
        
        <div className="ir-stat" data-tone={waiting.n > 0 ? 'warn' : undefined}>
          <div className="ir-stat-header">
            <div className="ir-stat-icon" data-tone="warn"><Clock size={16} /></div>
            <p className="cap">Awaiting review</p>
          </div>
          <p className="ir-stat-v"><CountUp value={waiting.n} /></p>
          <p className="sub num">
            {waiting.n > 0 ? `${inr(waiting.sum, true)} waiting` : 'Nothing waiting'}
          </p>
        </div>
        
        <div className="ir-stat" data-tone="ok">
          <div className="ir-stat-header">
            <div className="ir-stat-icon" data-tone="ok"><CheckCircle2 size={16} /></div>
            <p className="cap">Ready</p>
          </div>
          <p className="ir-stat-v"><CountUp value={ready.n} /></p>
          <p className="sub">
            {stats.manualOk} approved by a person, {ready.n - stats.manualOk} by rules
          </p>
        </div>
        
        <div className="ir-stat" data-tone="bad">
          <div className="ir-stat-header">
            <div className="ir-stat-icon" data-tone="bad"><XCircle size={16} /></div>
            <p className="cap">Rejected</p>
          </div>
          <p className="ir-stat-v"><CountUp value={rejected.n} /></p>
          <p className="sub">
            {stats.manualNo} by a person, {rejected.n - stats.manualNo} by rules
          </p>
        </div>
      </section>

      {/* ─────────────────────────────────────────────────────────────
          2-COLUMN VISUALIZATION
          ───────────────────────────────────────────────────────────── */}
      <div className="ir-viz">
        
        {/* LEFT: Financial Activity Chart */}
        <section className="ir-card" aria-label="Financial activity">
          <div className="ir-card-h">
            <h2>Financial activity</h2>
            <span className="mono mute">
              {inr(stats.sum, true)} across {plural(stats.n, 'invoice', 'invoices')}
            </span>
          </div>
          
          <div className="ir-card-b">
            <div className="dv" role="group" aria-label="Share of invoice value by status">
              <div className="dv-axis" aria-hidden>
                <span /> 
                <div className="dv-ticks">
                  <i>0%</i><i>50%</i><i>100%</i>
                </div> 
                <span /> 
                <span />
              </div>
              
              {rows.map((r, ri) => {
                const zero = r.sum <= 0
                return (
                  <div key={r.s} className="dv-row" data-tone={TONE[r.s]} data-zero={zero ? '' : undefined}>
                    <div className="dv-l">
                      <span className="dv-name">
                        <i className="sw" />{STATUS_META[r.s].label}
                      </span>
                      <span className="dv-sub mono">{plural(r.n, 'invoice', 'invoices')}</span>
                    </div>
                    
                    <div className="dv-track">
                      {!zero && (
                        <>
                          <div className="dv-bar" style={{ width: `${Math.max(r.raw, 0.6)}%` }}>
                            <div className="dv-fill" style={{ animationDelay: `${ri * 110}ms` }}>
                              {r.items.map(inv => {
                                const v = toNum(inv.total) ?? 0
                                return (
                                  <Link
                                    key={inv.id}
                                    to={`/invoice/${inv.id}`}
                                    className="dv-seg"
                                    style={{ flexGrow: v }}
                                    title={`#${inv.id} ${inv.vendor || 'Unknown vendor'}: ${inr(inv.total)}`}
                                    aria-label={`Invoice ${inv.id}, ${inv.vendor || 'unknown vendor'}, ${inr(inv.total)}, ${STATUS_META[r.s].label}`}
                                  />
                                )
                              })}
                            </div>
                          </div>
                          <i className="dv-dot" style={{ left: `${Math.min(Math.max(r.raw, 0.6), 100)}%` }} />
                        </>
                      )}
                    </div>
                    
                    <span className="dv-v mono">
                      {zero && r.n === 0 ? '—' : inr(r.sum, true)}
                    </span>
                    <span className="dv-p mono">{r.label}</span>
                  </div>
                )
              })}
            </div>

            {stats.sum <= 0 && (
              <p className="cap" style={{ marginTop: 10 }}>
                These invoices have no amounts to chart.
              </p>
            )}

            {stats.issues.length > 0 && (
              <div className="ir-chips">
                <span className="cap">Open rule findings</span>
                {stats.issues.map(({ kind, n }) => (
                  <span key={kind} className="chip" data-tone={FINDING_META[kind].tone}>
                    {FINDING_META[kind].title}
                    <b className="mono">{n}</b>
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT: Requires Attention */}
        <section className="ir-card ir-att" data-empty={attention.length === 0 ? '' : undefined} aria-label="Requires attention">
          <div className="ir-card-h">
            <h2>Requires attention</h2>
            {attention.length > 0 ? (
              <span className="mono" style={{ color: 'var(--warn)' }}>
                {plural(attention.length, 'invoice', 'invoices')}, {inr(waiting.sum, true)}
              </span>
            ) : (
              <span className="mono mute">0 waiting</span>
            )}
          </div>

          {attention.length === 0 ? (
            <div className="att-empty">
              <div className="att-top-row">
                <Donut parts={[{ n: ready.n, tone: 'ok' }, { n: rejected.n, tone: 'bad' }]} />
                <div>
                  <p className="att-et">Review queue is clear</p>
                  <p className="cap">All {plural(stats.n, 'invoice has', 'invoices have')} a decision.</p>
                </div>
              </div>
              <dl className="att-stats">
                <div>
                  <dt>Ready for payment</dt>
                  <dd className="mono">{inr(ready.sum, true)}<small>{plural(ready.n, 'invoice', 'invoices')}</small></dd>
                </div>
                <div>
                  <dt>Decided by rules</dt>
                  <dd className="mono">{byRules}<small>of {stats.n}</small></dd>
                </div>
                <div>
                  <dt>Decided by a person</dt>
                  <dd className="mono">{byPerson}<small>of {stats.n}</small></dd>
                </div>
              </dl>
            </div>
          ) : (
            <>
              <ul className="att-list">
                {shown.map((inv, i) => {
                  const sm = summarize(inv.reasons)
                  const reason = sm.findings[0]?.text || 'This invoice needs review.'
                  return (
                    <li key={inv.id} className="att" style={{ animationDelay: `${i * 60}ms` }}>
                      <div className="att-main">
                        <Link to={`/invoice/${inv.id}`} className="att-name">
                          {inv.vendor || 'Unknown vendor'}
                        </Link>
                        <div className="att-meta">
                          <span className="mono mute">#{inv.id}</span>
                          {sm.requirement && (
                            <span className="chip" data-tone="warn">{sm.requirement}</span>
                          )}
                        </div>
                        <p className="att-reason" title={reason}>{reason}</p>
                      </div>
                      <div className="att-side">
                        <span className="att-amt mono">{inr(inv.total)}</span>
                        {sm.over !== null && sm.over > 0 && (
                          <span className="mono att-over">+{inr(sm.over)} over</span>
                        )}
                        <Link to={`/invoice/${inv.id}`} className="btn sm att-btn">
                          Inspect <ArrowRight size={14} strokeWidth={1.8} aria-hidden />
                        </Link>
                      </div>
                    </li>
                  )
                })}
              </ul>
              {attention.length > shown.length && (
                <div className="att-foot">
                  {onReviewAll ? (
                    <button type="button" className="link" onClick={onReviewAll}>
                      Show all {attention.length} in the register
                    </button>
                  ) : (
                    <Link to="/invoice?status=NEEDS_REVIEW" className="link">
                      Show all {attention.length} in the register
                    </Link>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </>
  )
}
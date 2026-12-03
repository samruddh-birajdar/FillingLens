import { RefreshCw } from 'lucide-react'
import Dashboard from './Dashboard.tsx'
import { DeskLayer, DeskNotices, UploadActions, useInvoiceDesk, API } from './lib/desk'
import { Toast } from './ui'

const hhmm = (d: Date) => d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })

// ─────────────────────────────────────────────────────────────
// 1. THE SKELETON COMPONENT (Mirrors the real layout)
// ─────────────────────────────────────────────────────────────
function DashboardSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading overview" className="ir-wrap" style={{ marginTop: 24 }}>
      {/* KPI Strip Skeleton */}
      <div className="ir-strip" style={{ opacity: 0.5 }}>
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="ir-stat" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div className="skel" style={{ height: 14, width: '60%' }} />
            <div className="skel" style={{ height: 36, width: '40%' }} />
            <div className="skel" style={{ height: 12, width: '30%' }} />
          </div>
        ))}
      </div>

      {/* 2-Column Dashboard Skeleton */}
      <div className="ir-viz" style={{ marginTop: 16 }}>
        <div className="skel" style={{ height: 320, borderRadius: 8 }} />
        <div className="skel" style={{ height: 320, borderRadius: 8 }} />
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// 2. THE EMPTY STATE
// ─────────────────────────────────────────────────────────────
function EmptyState() {
  return (
    <div className="ir-panel" style={{ marginTop: 24, maxWidth: 560, padding: '32px' }}>
      <h2 className="display h-sub" style={{ marginBottom: 8 }}>No invoices yet.</h2>
      <p className="mute" style={{ fontSize: '14px', lineHeight: 1.6 }}>
        Upload a PDF, or drop one anywhere on this page. Load the sample invoice to see how review works.
      </p>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// 3. THE OFFLINE STATE (Error as Hero)
// ─────────────────────────────────────────────────────────────
function OfflineState({ onRetry }: { onRetry: () => void }) {
  return (
    <div style={{ marginTop: 40, maxWidth: 520 }}>
      <div className="note bad" style={{ padding: '16px 20px', marginBottom: 20 }}>
        <p className="mono mute" style={{ marginBottom: 4, fontSize: '11px', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
          Connection Error
        </p>
        <h2 className="display" style={{ fontSize: '1.4rem', color: 'var(--fg)', margin: 0 }}>
          The assistant is offline.
        </h2>
      </div>
      <p className="mute" style={{ marginBottom: 16, fontSize: '14px' }}>
        Could not reach the backend at <code className="mono" style={{ background: 'var(--wash2)', padding: '2px 6px', borderRadius: 4 }}>{API}</code>.
      </p>
      <button type="button" className="btn primary" onClick={onRetry}>
        Try again
      </button>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// 4. THE MAIN COMPONENT
// ─────────────────────────────────────────────────────────────
export default function Overview() {
  const desk = useInvoiceDesk()
  const { invoices, listState } = desk
  const loading = listState === 'loading'
  const offline = listState === 'error' && invoices.length === 0
  const empty = listState === 'ready' && invoices.length === 0
  const hasData = listState === 'ready' && invoices.length > 0

  return (
    <div className="ir scroll" {...desk.dropProps}>
      <DeskLayer desk={desk} />
      
      <div className="ir-wrap">
        {/* Header - Always Visible */}
        <header className="ir-head">
          <div>
            <h1 className="display ir-title">Financial intelligence</h1>
            <p className="mono mute" style={{ marginTop: 4 }}>
              {loading
                ? 'Loading invoice operations…'
                : offline
                ? 'Queue unavailable'
                : `Invoice operations, ${desk.updatedAt ? `live as of ${hhmm(desk.updatedAt)}` : 'live'}`}
            </p>
          </div>
          {!offline && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn icon"
                onClick={desk.refresh}
                disabled={desk.refreshing || loading}
                aria-label="Refresh"
                aria-busy={desk.refreshing}
                title="Refresh"
              >
                <RefreshCw size={15} strokeWidth={1.8} className={desk.refreshing ? 'spin' : undefined} />
              </button>
              <UploadActions desk={desk} />
            </div>
          )}
        </header>

        <DeskNotices desk={desk} />

        {/* State Machine */}
        {offline ? (
          <OfflineState onRetry={desk.retry} />
        ) : loading ? (
          <DashboardSkeleton />
        ) : empty ? (
          <EmptyState />
        ) : hasData ? (
          <Dashboard invoices={invoices} />
        ) : null}
      </div>

      <Toast 
  text={desk.notice && !desk.notice.error ? desk.notice.text : null} 
  lift={invoices.length > 0} 
/>
    </div>
  )
}
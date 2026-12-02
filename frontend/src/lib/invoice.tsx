export type InvoiceStatus = 'READY' | 'NEEDS_REVIEW' | 'REJECTED'

export type Invoice = {
  id: number
  vendor: string
  total: number
  status: InvoiceStatus
  reasons: string[]
}

/** ok = emerald (ready), flag = amber (needs a person), bad = red (rejected), dim = muted (unknown status). */
export type Tone = 'ok' | 'flag' | 'bad' | 'dim'

export type StatusMeta = {
  label: string
  tone: Tone
  dot: string
}

export const STATUS_ORDER: InvoiceStatus[] = ['READY', 'NEEDS_REVIEW', 'REJECTED']

export const STATUS_META: Record<InvoiceStatus, StatusMeta> = {
  READY: { label: 'Ready', tone: 'ok', dot: 'bg-emerald-500' },
  NEEDS_REVIEW: { label: 'Needs review', tone: 'flag', dot: 'bg-amber-500' },
  REJECTED: { label: 'Rejected', tone: 'bad', dot: 'bg-red-500' },
}

/** Known statuses get their own tone; any other value the backend sends is shown neutrally, never hidden. */
export function statusMeta(status?: string | null): StatusMeta | null {
  if (!status) return null
  if (Object.prototype.hasOwnProperty.call(STATUS_META, status)) return STATUS_META[status as InvoiceStatus]
  const spaced = status.replace(/[_-]+/g, ' ').toLowerCase()
  return { label: spaced.charAt(0).toUpperCase() + spaced.slice(1), tone: 'dim', dot: 'bg-gray-400' }
}

/** Filled mark for ready and rejected, hollow amber mark for anything that needs a person. */
export function StatusBadge({ status, size = 'md' }: { status?: string | null; size?: 'sm' | 'md' }) {
  const m = statusMeta(status)
  if (!m) return null
  return (
    <span className={`status ${m.tone} ${size}`}>
      <i className="status-mark" aria-hidden />
      {m.label}
    </span>
  )
}

const inrFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
const inrWhole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

export function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

/** ₹ with Indian digit grouping. A value that isn't numeric is shown as received, never dropped. */
export function inr(v: unknown, whole = false): string {
  if (v === null || v === undefined || v === '') return '—'
  const n = toNum(v)
  if (n === null) return `₹${String(v)}`
  return (whole ? inrWhole : inrFmt).format(n)
}
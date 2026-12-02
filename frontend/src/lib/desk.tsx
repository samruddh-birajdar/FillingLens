import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { STATUS_META, STATUS_ORDER, toNum } from './invoice'
import type { Invoice, InvoiceStatus } from './invoice'
import { DISCREPANCY_KINDS, parseFinding } from './findings'
import type { FindingKind } from './findings'

export const API = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'
const UPLOAD_TIMEOUT_MS = 2 * 60 * 1000 // give up on an invoice upload after two minutes

export type Notice = { text: string; error: boolean }
export type Bucket = { n: number; sum: number }

/**
 * One place for everything the Overview and the Register share: the list request, upload,
 * sample loading, drag-and-drop and notices. The endpoints, timeout and messages are unchanged.
 */
export function useInvoiceDesk() {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [listState, setListState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [busy, setBusy] = useState<'upload' | 'sample' | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [drag, setDrag] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const dragDepth = useRef(0)
  const location = useLocation()
  const navigate = useNavigate()

  const fetchInvoices = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch(`${API}/invoices/list`)
      if (!res.ok) throw new Error(`status ${res.status}`)
      const data = await res.json()
      if (!Array.isArray(data)) throw new Error('Unexpected response')
      setInvoices(data)
      setUpdatedAt(new Date())
      setListState('ready')
      return true
    } catch (err) {
      console.error(err)
      setListState(s => (s === 'loading' ? 'error' : s))
      return false
    }
  }, [])

  useEffect(() => {
    fetchInvoices()
  }, [fetchInvoices])

  // The detail page passes "Invoice approved." or "Invoice rejected." through router state; show it once, then clear it.
  useEffect(() => {
    const t = (location.state as { toast?: string } | null)?.toast
    if (!t) return
    setNotice({ text: t, error: false })
    navigate(location.pathname + location.search, { replace: true, state: null })
  }, [location, navigate])

  // Success messages clear themselves; errors stay until dismissed.
  useEffect(() => {
    if (!notice || notice.error) return
    const t = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(t)
  }, [notice])

  const retry = () => {
    setListState('loading')
    fetchInvoices()
  }

  const refresh = async () => {
    setRefreshing(true)
    const ok = await fetchInvoices()
    setRefreshing(false)
    if (!ok) setNotice({ text: "Couldn't refresh the queue.", error: true })
  }

  const loadSample = async () => {
    if (busy) return
    setBusy('sample')
    setNotice(null)
    try {
      const res = await fetch(`${API}/invoices/load-sample`, { method: 'POST' })
      if (!res.ok) throw new Error('Failed to load sample')
      const refreshed = await fetchInvoices()
      setNotice(
        refreshed
          ? { text: 'Sample invoice loaded.', error: false }
          : { text: 'Sample invoice loaded, but the queue did not refresh. Select Refresh.', error: true },
      )
    } catch {
      setNotice({ text: 'Failed to load sample.', error: true })
    } finally {
      setBusy(null)
    }
  }

  const uploadFile = async (file: File) => {
    if (busy) return
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      setNotice({ text: 'Only PDF invoices are supported.', error: true })
      return
    }
    setBusy('upload')
    setNotice(null)
    const formData = new FormData()
    formData.append('file', file)
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), UPLOAD_TIMEOUT_MS)
    try {
      const res = await fetch(`${API}/invoices/upload`, { method: 'POST', body: formData, signal: ctrl.signal })
      const data = await res.json().catch(() => ({}))
      if (ctrl.signal.aborted) throw new Error('timeout')
      if (!res.ok) throw new Error(typeof data?.detail === 'string' && data.detail ? data.detail : 'Upload failed')
      const refreshed = await fetchInvoices()
      const label = data?.status ? (STATUS_META[data.status as InvoiceStatus]?.label ?? String(data.status)) : null
      setNotice(
        refreshed
          ? { text: label ? `Invoice processed: ${label}` : 'Invoice processed.', error: false }
          : { text: 'Invoice processed, but the queue did not refresh. Select Refresh.', error: true },
      )
    } catch (err) {
      if (ctrl.signal.aborted) {
        setNotice({ text: 'Processing took longer than two minutes. Check the backend, then try again.', error: true })
      } else {
        setNotice({ text: err instanceof Error && err.message ? err.message : 'Upload failed', error: true })
      }
    } finally {
      clearTimeout(timer)
      setBusy(null)
    }
  }

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // lets you pick the same file again after a failure
    if (file) uploadFile(file)
  }

  // The whole page is the drop target, so a PDF dropped anywhere uploads instead of opening in the tab.
  const dropProps = {
    onDragEnter: (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      dragDepth.current += 1
      setDrag(true)
    },
    onDragOver: (e: DragEvent<HTMLDivElement>) => e.preventDefault(),
    onDragLeave: (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (dragDepth.current === 0) setDrag(false)
    },
    onDrop: (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      dragDepth.current = 0
      setDrag(false)
      const file = e.dataTransfer.files?.[0]
      if (file) uploadFile(file)
    },
  }

  return {
    invoices, listState, updatedAt, refreshing, busy, notice, setNotice, drag, inputRef, dropProps,
    refresh, retry, loadSample, onPick, pickFile: () => inputRef.current?.click(),
  }
}

export type Desk = ReturnType<typeof useInvoiceDesk>

/** Hidden file input and the page-wide drop veil. */
export function DeskLayer({ desk }: { desk: Desk }) {
  return (
    <>
      <input ref={desk.inputRef} type="file" accept=".pdf,application/pdf" onChange={desk.onPick} className="hidden" aria-label="Choose an invoice PDF" />
      {desk.drag && (
        <div className="dropveil" aria-hidden>
          <p className="display h-title">Drop the PDF to upload.</p>
        </div>
      )}
    </>
  )
}

export function UploadActions({ desk }: { desk: Desk }) {
  return (
    <div className="ir-head-actions">
      <button type="button" className="btn primary" onClick={desk.pickFile} disabled={desk.busy !== null}>
        {desk.busy === 'upload' ? 'Processing…' : 'Upload invoice'}
      </button>
      <button type="button" className="btn" onClick={desk.loadSample} disabled={desk.busy !== null}>
        {desk.busy === 'sample' ? 'Loading…' : 'Load sample invoice'}
      </button>
    </div>
  )
}

/** Working indicator and dismissible error. */
export function DeskNotices({ desk }: { desk: Desk }) {
  return (
    <>
      {desk.busy && (
        <p className="working note pop" role="status" aria-live="polite" style={{ marginTop: 16 }}>
          <i className="ping" aria-hidden />
          {desk.busy === 'upload' ? 'Reading the PDF and running your rules.' : 'Loading the sample invoice.'}
        </p>
      )}
      {desk.notice?.error && (
        <div role="alert" className="note bad pop" style={{ marginTop: 16 }}>
          <p style={{ margin: 0 }}>{desk.notice.text}</p>
          <button type="button" className="link" style={{ marginTop: 8 }} onClick={() => desk.setNotice(null)}>Dismiss</button>
        </div>
      )}
    </>
  )
}

/** Counts and ₹ totals from the real list response, plus how many invoices carry each rule finding. */
export function computeStats(invoices: Invoice[]) {
  const by: Record<InvoiceStatus, Bucket> = {
    READY: { n: 0, sum: 0 }, NEEDS_REVIEW: { n: 0, sum: 0 }, REJECTED: { n: 0, sum: 0 },
  }
  let n = 0
  let sum = 0
  let manualOk = 0
  let manualNo = 0
  const issues = new Map<FindingKind, number>()
  for (const inv of invoices) {
    const t = toNum(inv.total) ?? 0
    n += 1
    sum += t
    if (inv.status in by) {
      by[inv.status].n += 1
      by[inv.status].sum += t
    }
    const kinds = new Set<FindingKind>()
    for (const r of Array.isArray(inv.reasons) ? inv.reasons : []) kinds.add(parseFinding(String(r)).kind)
    if (inv.status === 'READY' && kinds.has('manual-approved')) manualOk += 1
    if (inv.status === 'REJECTED' && kinds.has('manual-rejected')) manualNo += 1
    if (inv.status !== 'READY') kinds.forEach(k => DISCREPANCY_KINDS.includes(k) && issues.set(k, (issues.get(k) ?? 0) + 1))
  }
  return {
    by, n, sum, manualOk, manualNo,
    issues: DISCREPANCY_KINDS.filter(k => issues.has(k)).map(k => ({ kind: k, n: issues.get(k) ?? 0 })),
  }
}

export { STATUS_ORDER }
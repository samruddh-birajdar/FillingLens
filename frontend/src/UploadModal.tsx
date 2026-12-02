import { useEffect, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { X } from 'lucide-react'

const ALLOWED = ['.pdf', '.htm', '.html', '.txt']
const MAX_MB = 25
const FOCUSABLE = 'button:not([disabled]), a[href], textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

type Props = {
  isOpen: boolean
  uploading: boolean
  progress?: { done: number; total: number } | null
  fileLabel?: string // name of a file that was dropped outside the dialog
  error: string | null
  onUpload: (file: File) => void
  onClose: () => void
}

export default function UploadModal({ isOpen, uploading, progress, error, fileLabel, onUpload, onClose }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const browseRef = useRef<HTMLButtonElement>(null)
  const dragDepth = useRef(0)
  const latest = useRef({ uploading, onClose })
  const [drag, setDrag] = useState(false)
  const [fileName, setFileName] = useState('')
  const [localErr, setLocalErr] = useState<string | null>(null)

  // Always read the newest props from key handlers without re-subscribing on every parent render.
  useEffect(() => { latest.current = { uploading, onClose } })

  useEffect(() => {
    if (!isOpen) return
    setLocalErr(null)
    setDrag(false)
    dragDepth.current = 0
  }, [isOpen])

  // Escape to close (blocked while uploading), Tab stays inside the dialog, page doesn't scroll behind it.
  useEffect(() => {
    if (!isOpen) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!latest.current.uploading) latest.current.onClose()
        return
      }
      if (e.key !== 'Tab') return
      const nodes = dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE)
      if (!nodes || nodes.length === 0) {
        e.preventDefault()
        dialogRef.current?.focus()
        return
      }
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      const active = document.activeElement
      if (e.shiftKey && (active === first || active === dialogRef.current)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      previouslyFocused?.focus?.()
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    if (uploading) dialogRef.current?.focus()
    else browseRef.current?.focus()
  }, [isOpen, uploading])

  if (!isOpen) return null

  const pick = (file?: File | null) => {
    if (!file || uploading) return
    const ext = '.' + (file.name.split('.').pop() ?? '').toLowerCase()
    if (!ALLOWED.includes(ext)) return setLocalErr(`That file type isn't supported. Use ${ALLOWED.join(', ')}.`)
    if (file.size > MAX_MB * 1024 * 1024) return setLocalErr(`That file is over ${MAX_MB} MB.`)
    setLocalErr(null)
    setFileName(file.name)
    onUpload(file)
  }

  const onDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    dragDepth.current += 1
    setDrag(true)
  }
  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDrag(false)
  }
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    dragDepth.current = 0
    setDrag(false)
    pick(e.dataTransfer.files?.[0])
  }

  const shownError = localErr ?? error
  const pct = progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : null

  return (
    <div className="scrim mid" onMouseDown={e => e.target === e.currentTarget && !uploading && onClose()}>
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="upload-title" className="dlg glass">
        <div className="dlg-head">
          <div>
            <h3 id="upload-title" className="display h-sub">Add a document</h3>
            <p className="mute" style={{ marginTop: 8 }}>
              Upload a filing and ask questions about it. Every answer points back to the passage it used.
            </p>
          </div>
          {!uploading && (
            <button type="button" onClick={onClose} aria-label="Close" className="btn ghost icon sm">
              <X size={16} strokeWidth={1.8} />
            </button>
          )}
        </div>

        <input
          ref={inputRef}
          type="file"
          accept={ALLOWED.join(',')}
          className="hidden"
          aria-label="Choose a document"
          onChange={e => {
            pick(e.target.files?.[0])
            e.target.value = '' // lets you re-pick the same file after a failure
          }}
        />

        <div
          onDragEnter={onDragEnter}
          onDragOver={e => e.preventDefault()}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          className="drop"
          data-drag={drag ? '' : undefined}
        >
          {uploading ? (
            <div role="status" aria-live="polite" style={{ width: '100%' }}>
              <p className="working" style={{ color: 'var(--fg)' }}>
                <i className="ping" aria-hidden />
                Reading and indexing
              </p>
              <p className="mono mute" style={{ marginTop: 8, overflowWrap: 'anywhere' }}>{fileName || fileLabel}</p>
              {pct !== null && progress ? (
                <div style={{ marginTop: 20 }}>
                  <div role="progressbar" aria-label="Indexing progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="bar">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mono mute" style={{ marginTop: 10 }}>Embedded {progress.done} of {progress.total} sections</p>
                </div>
              ) : (
                <div style={{ marginTop: 20 }}>
                  <div className="skel" style={{ height: 2 }} />
                  <p className="mono mute" style={{ marginTop: 10 }}>Extracting text…</p>
                </div>
              )}
            </div>
          ) : (
            <>
              <p className="display h-sub">{drag ? 'Drop it here' : 'Drop a file here'}</p>
              <p className="mute">or choose one from your computer.</p>
              <button ref={browseRef} type="button" onClick={() => inputRef.current?.click()} className="btn primary" style={{ marginTop: 8 }}>
                Choose a file
              </button>
              <p className="mono mute" style={{ marginTop: 6 }}>PDF, HTML or TXT, up to {MAX_MB} MB</p>
            </>
          )}
        </div>

        {shownError && (
          <p role="alert" className="note pop" style={{ marginTop: 16 }}>
            {shownError}
          </p>
        )}
      </div>
    </div>
  )
}
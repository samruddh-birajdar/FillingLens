import { useCallback, useEffect, useRef, useState } from 'react'
import type { DragEvent, ReactNode, RefObject } from 'react'
import type { Session } from '@supabase/supabase-js'
import ReactMarkdown from 'react-markdown'
import { ArrowUp, ChevronDown, LogOut, Square, Trash2, X, Mic, Volume2 } from 'lucide-react'
import UploadModal from './UploadModal'
import { supabase } from './lib/supabase'
import { Reveal, Toast, glow } from './ui'
import { useVoice } from './hooks/useVoice'

const API = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'
const UPLOAD_LIMIT_MS = 5 * 60 * 1000
const ALLOWED = ['.pdf', '.htm', '.html', '.txt']
const MAX_MB = 25

type Doc = { id: number; name: string }
type ChatMessage = {
  role: 'user' | 'assistant'
  content: string
  sources?: number[]
  error?: boolean
  stopped?: boolean
  query?: string
  fresh?: boolean
}

const SUGGESTIONS = [
  'Summarize this document in five points.',
  'What are the main risks it mentions?',
  'Which financial figures matter most here?',
]
const STAGES = ['Searching the filing', 'Reading the relevant passages', 'Drafting the answer']

const stoppedMsg = (q: string): ChatMessage => ({ role: 'assistant', content: 'Response stopped.', stopped: true, query: q })

const mdComponents = {
  a: ({ href, children }: { href?: string; children?: ReactNode }) => (
    <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>
  ),
  table: ({ children }: { children?: ReactNode }) => (
    <div className="md-table scroll"><table>{children}</table></div>
  ),
}

/* ───────────── small pieces ───────────── */

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <button
      type="button"
      className="btn ghost sm"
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

function Sources({ ids }: { ids: number[] }) {
  return (
    <p className="mono cites">
      <span className="mute">Sources</span>
      {Array.from(new Set(ids)).map(id => (
        <span key={id} title="Passage used for this answer" className="cite">chunk {id}</span>
      ))}
    </p>
  )
}

function ThinkingIndicator() {
  const [i, setI] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setI(n => Math.min(n + 1, STAGES.length - 1)), 2800)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="amsg fade" role="status" aria-live="polite">
      <p className="mono alabel">FilingLens</p>
      <p className="working">
        <i className="ping" aria-hidden />
        <span key={i} className="fade">{STAGES[i]}…</span>
      </p>
      <div aria-hidden style={{ marginTop: 20, display: 'grid', gap: 10 }}>
        <div className="skel" style={{ height: 12, width: '75%' }} />
        <div className="skel" style={{ height: 12, width: '100%' }} />
        <div className="skel" style={{ height: 12, width: '50%' }} />
      </div>
    </div>
  )
}

function ConfirmDialog({ title, body, confirmLabel, busy, onConfirm, onCancel }: {
  title: string; body: string; confirmLabel: string; busy: boolean; onConfirm: () => void; onCancel: () => void
}) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { cancelRef.current?.focus() }, [])
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onCancel])
  return (
    <div className="scrim mid" onMouseDown={e => e.target === e.currentTarget && onCancel()}>
      <div role="alertdialog" aria-modal="true" aria-label={title} className="dlg glass">
        <h3 className="display h-sub">{title}</h3>
        <p className="mute" style={{ marginTop: 10, overflowWrap: 'anywhere' }}>{body}</p>
        <div className="dlg-actions">
          <button ref={cancelRef} onClick={onCancel} className="btn">Cancel</button>
          <button onClick={onConfirm} disabled={busy} className="btn primary">{busy ? 'Deleting…' : confirmLabel}</button>
        </div>
      </div>
    </div>
  )
}

/* ───────────── composer (with voice) ───────────── */

function Composer({ disabled, loading, onSend, onStop, inputRef, voice }: {
  disabled: boolean; loading: boolean; onSend: (t: string) => void; onStop: () => void
  inputRef?: RefObject<HTMLTextAreaElement | null>
  voice: ReturnType<typeof useVoice>
}) {
  const [value, setValue] = useState('')
  const local = useRef<HTMLTextAreaElement>(null)
  const ref = inputRef ?? local

  useEffect(() => {
    if (voice.transcript) {
      setValue(voice.transcript)
    }
  }, [voice.transcript])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 180) + 'px'
  }, [value])

  const submit = () => {
    const t = value.trim()
    if (!t || loading || disabled) return
    onSend(t)
    setValue('')
  }

  return (
    <form onSubmit={e => { e.preventDefault(); submit() }} className="composer glass">
      <textarea
        ref={ref}
        rows={1}
        value={value}
        disabled={disabled || voice.isListening}
        aria-label="Ask a question"
        onChange={e => setValue(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit() }
        }}
        placeholder={disabled ? 'Upload a document first' : voice.isListening ? 'Listening…' : 'Ask about this document…'}
        className="scroll"
      />
      <div className="composer-foot">
        <button 
          type="button" 
          onClick={voice.isListening ? voice.stopListening : voice.startListening} 
          className={`btn icon ${voice.isListening ? 'primary' : 'ghost'}`}
          title={voice.isListening ? 'Stop recording' : 'Start recording'}
          disabled={disabled || loading}
        >
          {voice.isListening ? <Square size={16} fill="currentColor" /> : <Mic size={16} strokeWidth={2} />}
        </button>
        
        {voice.isListening ? (
           <button type="button" onClick={() => { voice.stopListening(); submit(); }} className="btn primary icon" title="Send voice message">
             <ArrowUp size={16} strokeWidth={1.8} />
           </button>
        ) : loading ? (
          <button type="button" onClick={onStop} aria-label="Stop generating" className="btn">
            <Square size={11} fill="currentColor" strokeWidth={1.8} /> Stop
          </button>
        ) : (
          <button type="submit" aria-label="Send" disabled={!value.trim() || disabled} className="btn primary icon">
            <ArrowUp size={16} strokeWidth={1.8} />
          </button>
        )}
      </div>
    </form>
  )
}

/* ───────────── documents list ───────────── */

function DocList({ docs, loading, error, activeId, onSelect, onDelete, onRetry }: {
  docs: Doc[]; loading: boolean; error: boolean; activeId: number | null
  onSelect: (d: Doc) => void; onDelete: (d: Doc) => void; onRetry: () => void
}) {
  if (loading && docs.length === 0) {
    return (
      <div aria-busy="true" aria-label="Loading documents" role="status">
        {[0, 1, 2].map(i => <div key={i} className="skel" style={{ height: 44, marginBottom: 10 }} />)}
      </div>
    )
  }
  if (error && docs.length === 0) {
    return (
      <div>
        <p role="alert" className="note">Could not reach the backend, so your documents did not load.</p>
        <button type="button" className="btn sm" style={{ marginTop: 14 }} onClick={onRetry}>Try again</button>
      </div>
    )
  }
  if (docs.length === 0) {
    return (
      <div style={{ paddingTop: 8 }}>
        <p className="display h-sub" style={{ fontSize: '1rem' }}>No documents yet.</p>
        <p className="mute" style={{ marginTop: 4, fontSize: '13px' }}>Upload a filing to start.</p>
      </div>
    )
  }
  return (
    <ul className="ledger">
      {docs.map(doc => {
        const active = doc.id === activeId
        return (
          <li key={doc.id} className="row drow" onMouseMove={glow}>
            <button type="button" className="pick" onClick={() => onSelect(doc)} aria-current={active ? 'true' : undefined}>
              <i className="dot" aria-hidden />
              <span className="name">{doc.name}</span>
            </button>
            <button type="button" className="btn ghost icon sm del" onClick={() => onDelete(doc)} aria-label={`Delete ${doc.name}`} title="Delete document">
              <Trash2 size={15} strokeWidth={1.8} />
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/* ───────────── main ───────────── */

export default function Chat({ session }: { session: Session }) {
  const voice = useVoice()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [loading, setLoading] = useState(false)
  const [docs, setDocs] = useState<Doc[]>([])
  const [docsLoading, setDocsLoading] = useState(true)
  const [docsError, setDocsError] = useState(false)
  const [activeDoc, setActiveDoc] = useState<Doc | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<Doc | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const [dropName, setDropName] = useState('')
  const dragDepth = useRef(0)

  const chats = useRef<Record<number, ChatMessage[]>>({})
  // One id per document chat. The backend uses it to keep each conversation's memory separate.
  const conversations = useRef<Record<number, string>>({})
  const conversationId = (docId: number) => (conversations.current[docId] ??= crypto.randomUUID())
  const abortRef = useRef<AbortController | null>(null)
  const pendingQuery = useRef('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const sheetRef = useRef<HTMLElement>(null)
  const composerRef = useRef<HTMLTextAreaElement>(null)
  const aliveRef = useRef(true)
  const live = useRef({ activeDoc, messages, loading })
  useEffect(() => { live.current = { activeDoc, messages, loading } })
  useEffect(() => {
    aliveRef.current = true
    return () => { aliveRef.current = false }
  }, [])

  const authHeaders = (): Record<string, string> =>
    session ? { Authorization: `Bearer ${session.access_token}` } : {}

  useEffect(() => {
    const last = messages[messages.length - 1]
    if (last?.role === 'assistant' && !loading) {
      scrollRef.current?.querySelector('[data-answer-start="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } else {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }
  }, [messages, loading])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    if (!drawerOpen || pendingDelete) return
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawerOpen(false) }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [drawerOpen, pendingDelete])

  useEffect(() => {
    if (!drawerOpen) return
    const prev = document.activeElement as HTMLElement | null
    sheetRef.current?.focus()
    return () => prev?.focus?.()
  }, [drawerOpen])

  const fetchDocs = async () => {
    try {
      const res = await fetch(`${API}/documents`, { headers: authHeaders() })
      if (!res.ok) throw new Error()
      const data: Doc[] = await res.json()
      setDocs(data)
      setDocsError(false)
      setActiveDoc(prev => prev ?? data[0] ?? null)
      if (data.length === 0) setIsUploadModalOpen(true)
    } catch (e) {
      console.error('Failed to fetch docs', e)
      setDocsError(true)
    } finally {
      setDocsLoading(false)
    }
  }

  useEffect(() => {
    if (session) fetchDocs()
  }, [session?.user.id])

  const retryDocs = () => {
    setDocsError(false)
    setDocsLoading(true)
    fetchDocs()
  }

  const cancelInflight = () => {
    abortRef.current?.abort()
    abortRef.current = null
    setLoading(false)
  }

  const settle = (): ChatMessage[] => {
    const { messages: m, loading: l } = live.current
    return l ? [...m, stoppedMsg(pendingQuery.current)] : m
  }

  const switchTo = (doc: Doc | null) => {
    const cur = live.current.activeDoc
    if (cur) chats.current[cur.id] = settle().map(m => (m.fresh ? { ...m, fresh: false } : m))
    cancelInflight()
    setActiveDoc(doc)
    setMessages(doc ? chats.current[doc.id] ?? [] : [])
  }

  const selectDoc = (doc: Doc) => {
    setDrawerOpen(false)
    if (doc.id !== activeDoc?.id) switchTo(doc)
  }

  const newChat = () => {
    setDrawerOpen(false)
    cancelInflight()
    if (activeDoc) delete conversations.current[activeDoc.id]
    setMessages([])
    setToast('New chat started.')
    composerRef.current?.focus()
  }

  const openUpload = () => {
    setDrawerOpen(false)
    setIsUploadModalOpen(true)
  }

  const closeDelete = useCallback(() => setPendingDelete(null), [])

  const confirmDelete = async () => {
    const doc = pendingDelete
    if (!doc) return
    setDeleting(true)
    try {
      const res = await fetch(`${API}/documents/${doc.id}`, { method: 'DELETE', headers: authHeaders() })
      if (!res.ok) throw new Error('Failed to delete')
      delete chats.current[doc.id]
      delete conversations.current[doc.id]
      const rest = docs.filter(d => d.id !== doc.id)
      setDocs(rest)
      if (live.current.activeDoc?.id === doc.id) {
        cancelInflight()
        setActiveDoc(rest[0] ?? null)
        setMessages(rest[0] ? chats.current[rest[0].id] ?? [] : [])
      }
      setToast('Document deleted.')
    } catch {
      setToast("Couldn't delete that document. Please try again.")
    } finally {
      setDeleting(false)
      setPendingDelete(null)
    }
  }

  const handleFileUpload = async (file: File) => {
    setUploading(true)
    setUploadError(null)
    setProgress(null)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const res = await fetch(`${API}/upload`, { method: 'POST', headers: authHeaders(), body: formData })
      if (!res.ok) throw new Error(`status ${res.status}`)
      const { job_id } = await res.json()

      const started = Date.now()
      for (;;) {
        await new Promise(r => setTimeout(r, 1500))
        if (!aliveRef.current) return
        if (Date.now() - started > UPLOAD_LIMIT_MS) throw new Error('Indexing is taking longer than five minutes. Check the backend, then upload again.')
        const pr = await fetch(`${API}/upload/${job_id}`, { headers: authHeaders() })
        if (!pr.ok) throw new Error(`status ${pr.status}`)
        const job = await pr.json()
        if (job.total) setProgress({ done: job.done, total: job.total })
        if (job.status === 'error') throw new Error(job.error)
        if (job.status === 'done') {
          await fetchDocs()
          switchTo({ id: job.filing_id, name: job.filename })
          setIsUploadModalOpen(false)
          setToast('Document uploaded.')
          break
        }
      }
    } catch (err) {
      setUploadError(err instanceof Error && err.message && !err.message.startsWith('status') ? err.message : 'Upload failed.')
    } finally {
      setUploading(false)
      setProgress(null)
    }
  }

  const dropFile = (file: File) => {
    const ext = '.' + (file.name.split('.').pop() ?? '').toLowerCase()
    setUploadError(null)
    setIsUploadModalOpen(true)
    if (!ALLOWED.includes(ext)) return setUploadError(`That file type isn't supported. Use ${ALLOWED.join(', ')}.`)
    if (file.size > MAX_MB * 1024 * 1024) return setUploadError(`That file is over ${MAX_MB} MB.`)
    setDropName(file.name)
    handleFileUpload(file)
  }

  const hasFiles = (e: DragEvent<HTMLDivElement>) => e.dataTransfer.types.includes('Files')
  const onDragEnter = (e: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(e) || isUploadModalOpen || uploading) return
    e.preventDefault()
    dragDepth.current += 1
    setDrag(true)
  }
  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(e)) return
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDrag(false)
  }
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    dragDepth.current = 0
    setDrag(false)
    if (isUploadModalOpen || uploading) return
    const file = e.dataTransfer.files?.[0]
    if (file) dropFile(file)
  }

  const ask = async (text: string) => {
    const q = text.trim()
    if (!q || loading || !activeDoc) return

    pendingQuery.current = q
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setMessages(prev => [...prev, { role: 'user', content: q }])
    setLoading(true)

    const fail = (content: string) =>
      setMessages(prev => [...prev, { role: 'assistant', content, error: true, query: q }])

    try {
      const res = await fetch(`${API}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ query: q, filing_id: activeDoc.id, conversation_id: conversationId(activeDoc.id) }),
        signal: ctrl.signal,
      })
      if (!res.ok) return fail(`The server returned an error (${res.status}).`)
      const data = await res.json().catch(() => null)
      if (ctrl.signal.aborted) return
      if (!data || typeof data.answer !== 'string') return fail('The server sent a response that could not be read.')
      setMessages(prev => [...prev, { role: 'assistant', content: data.answer, sources: data.sources, fresh: true }])
    } catch {
      if (ctrl.signal.aborted) return
      fail('Could not reach the backend.')
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null
        setLoading(false)
      }
    }
  }

  const stop = () => {
    const q = pendingQuery.current
    cancelInflight()
    setMessages(prev => [...prev, stoppedMsg(q)])
  }

  const retry = (i: number, q: string) => {
    setMessages(prev => prev.slice(0, i - 1))
    ask(q)
  }

  const sideBody = (
    <>
      <div className="side-actions">
        <button type="button" className="btn primary" onClick={newChat}>New chat</button>
        <button type="button" className="btn" onClick={openUpload} disabled={uploading}>
          {uploading ? 'Uploading…' : 'Upload document'}
        </button>
        <p className="mono mute" style={{ marginTop: 4, fontSize: '11px' }}>or drop a file anywhere</p>
      </div>
      <div className="side-head">
        <span>Documents</span>
        {docs.length > 0 && <span className="mono">{docs.length}</span>}
      </div>
      <div className="side-list scroll">
        <DocList docs={docs} loading={docsLoading} error={docsError} activeId={activeDoc?.id ?? null} onSelect={selectDoc} onDelete={setPendingDelete} onRetry={retryDocs} />
      </div>
      <div className="side-foot">
        <p className="mute truncate" title={session.user.email ?? 'Guest session'}>{session.user.email ?? 'Guest session'}</p>
        <button type="button" className="btn icon sm" onClick={() => supabase.auth.signOut()} aria-label="Sign out" title="Sign out">
          <LogOut size={15} strokeWidth={1.8} />
        </button>
      </div>
    </>
  )

  return (
    <div className="chat" onDragEnter={onDragEnter} onDragOver={e => { if (hasFiles(e)) e.preventDefault() }} onDragLeave={onDragLeave} onDrop={onDrop}>
      {drag && (
        <div className="dropveil" aria-hidden>
          <p className="display h-title">Drop the file to upload.</p>
        </div>
      )}
      <UploadModal
        fileLabel={dropName}
        isOpen={isUploadModalOpen}
        error={uploadError}
        uploading={uploading}
        progress={progress}
        onUpload={handleFileUpload}
        onClose={() => {
          setIsUploadModalOpen(false)
          setUploadError(null)
        }}
      />

      <aside className="side" aria-label="Documents">{sideBody}</aside>

      <div className="chat-main">
      <div ref={scrollRef} className="chat-scroll scroll">
        <div className="chat-col">
          <div className="chat-top">
            <span className="mono mute truncate not-sm">{activeDoc ? activeDoc.name : 'No document selected'}</span>
            <button type="button" className="docline only-sm" onClick={() => setDrawerOpen(true)} aria-haspopup="dialog" aria-expanded={drawerOpen} aria-label="Open documents">
              <span>{activeDoc ? activeDoc.name : 'No document selected'}</span>
              <ChevronDown size={15} strokeWidth={1.8} />
            </button>
          </div>

          {!activeDoc ? (
            docsLoading ? (
              <div aria-busy="true" role="status" aria-label="Loading documents">
                <div className="skel" style={{ height: 52, width: '70%' }} />
                <div className="skel" style={{ height: 18, width: '40%', marginTop: 20 }} />
              </div>
            ) : docsError ? (
              <div className="rise">
                <h2 className="display h-title">The assistant is offline.</h2>
                <p className="mute" style={{ marginTop: 14 }}>Start the backend, then try again.</p>
                <p role="alert" className="note" style={{ marginTop: 24 }}>
                  Could not reach the backend at <span className="mono">{API}</span>.
                </p>
                <button type="button" className="btn" style={{ marginTop: 16 }} onClick={retryDocs}>Try again</button>
              </div>
            ) : (
              <div className="rise">
                <h2 className="display h-title">No documents yet.</h2>
                <p className="mute" style={{ marginTop: 14 }}>Upload a filing to start researching.</p>
                <button type="button" className="btn primary" style={{ marginTop: 24 }} onClick={openUpload}>Upload document</button>
              </div>
            )
          ) : messages.length === 0 ? (
            <div className="chat-empty rise">
              <h2 className="display" style={{ fontSize: 'clamp(1.8rem, 3vw, 2.4rem)', letterSpacing: '-0.03em', marginBottom: 32 }}>
                What do you want to know?
              </h2>
              <div className="chat-suggestions">
                {SUGGESTIONS.map((s, i) => (
                  <button
                    key={s}
                    type="button"
                    className="sugg-row"
                    onMouseMove={glow}
                    onClick={() => ask(s)}
                    style={{ ['--d' as string]: `${120 + i * 80}ms` }}
                  >
                    <span>{s}</span>
                    <span className="sugg-arrow">→</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div role="log" aria-live="polite" className="thread">
              {messages.map((msg, i) => {
                const isLast = i === messages.length - 1
                if (msg.role === 'user') {
                  return <div key={i} className="umsg pop">{msg.content}</div>
                }
                return (
                  <div key={i} data-answer-start={isLast ? 'true' : undefined} className="amsg fade">
                    <p className="mono alabel">FilingLens</p>
                    {msg.error || msg.stopped ? (
                      <div role={msg.error ? 'alert' : 'status'} className={`note${msg.error ? '' : ' quiet'}`}>
                        <p style={{ margin: 0 }}>{msg.content}</p>
                        {msg.query && (
                          <button type="button" onClick={() => retry(i, msg.query!)} className="link" style={{ marginTop: 8 }}>
                            {msg.error ? 'Try again' : 'Ask again'}
                          </button>
                        )}
                      </div>
                    ) : (
                      <>
                        <div aria-hidden={msg.fresh ? true : undefined}>
                          <Reveal text={msg.content} animate={!!msg.fresh}>
                            {shown => (
                              <div className="md">
                                <ReactMarkdown components={mdComponents}>{shown}</ReactMarkdown>
                              </div>
                            )}
                          </Reveal>
                        </div>
                        {msg.fresh && <p className="sr-only">{msg.content}</p>}
                        <div className="meta">
                          {msg.sources && msg.sources.length > 0 && <Sources ids={msg.sources} />}
                          <div className="meta-actions">
                            {isLast && !loading && messages[i - 1]?.role === 'user' && (
                              <button type="button" onClick={() => retry(i, messages[i - 1].content)} className="btn ghost sm">Regenerate</button>
                            )}
                            
                            <button 
                              type="button" 
                              onClick={() => voice.isSpeaking ? voice.stopSpeaking() : voice.speak(msg.content)} 
                              className={`btn ghost sm ${voice.isSpeaking ? 'primary' : ''}`}
                              title={voice.isSpeaking ? 'Stop speaking' : 'Listen to this answer'}
                            >
                              {voice.isSpeaking ? <Square size={13} fill="currentColor" /> : <Volume2 size={14} />}
                            </button>

                            <CopyButton text={msg.content} />
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )
              })}
              {loading && <ThinkingIndicator />}
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      <div className="dock">
        <div className="dock-in">
          <Composer 
            disabled={!activeDoc} 
            loading={loading} 
            onSend={ask} 
            onStop={stop} 
            inputRef={composerRef} 
            voice={voice}
          />
          <p className="cap" style={{ marginTop: 10, textAlign: 'center' }}>
            Answers can contain errors. Check the cited passages before relying on a figure.
          </p>
        </div>
      </div>
      </div>

      {drawerOpen && (
        <div className="sheet-scrim" onMouseDown={e => e.target === e.currentTarget && setDrawerOpen(false)}>
          <aside ref={sheetRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Documents" className="sheet left glass">
            <div className="sheet-head">
              <button type="button" className="btn ghost icon sm" onClick={() => setDrawerOpen(false)} aria-label="Close documents">
                <X size={16} strokeWidth={1.8} />
              </button>
            </div>
            <div className="sheet-body">{sideBody}</div>
          </aside>
        </div>
      )}

      {pendingDelete && (
        <ConfirmDialog
          title="Delete this document?"
          body={`"${pendingDelete.name}" and its chat history will be removed.`}
          confirmLabel="Delete document"
          busy={deleting}
          onConfirm={confirmDelete}
          onCancel={closeDelete}
        />
      )}

      <Toast text={toast} lift />
    </div>
  )
} // Chat.tsx
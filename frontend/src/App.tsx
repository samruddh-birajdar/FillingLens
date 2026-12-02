import { Component, Suspense, lazy, useEffect, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation, Link } from 'react-router-dom'
import { supabase } from './lib/supabase'
import type { Session } from '@supabase/supabase-js'
import { Eye, EyeOff, LogOut } from 'lucide-react'

// Code-split: each page loads on demand, so first paint stays small.
const Chat = lazy(() => import('./Chat'))
const Overview = lazy(() => import('./Overview'))
const InvoiceReview = lazy(() => import('./InvoiceReview'))
const InvoiceDetail = lazy(() => import('./InvoiceDetail'))

const BRAND = 'FilingLens'

const TABS = [
  { key: 'overview', to: '/overview', long: 'Overview', short: 'Overview' },
  { key: 'chat', to: '/chat', long: 'Document chat', short: 'Chat' },
  { key: 'invoice', to: '/invoice', long: 'Invoice review', short: 'Invoices' },
] as const

const delay = (ms: number) => ({ ['--d' as string]: `${ms}ms` }) as CSSProperties

/** A lens ring with a reading line: the filing under inspection. */
function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 32 32" fill="none" style={{ flex: 'none' }}>
      <rect x=".75" y=".75" width="30.5" height="30.5" rx="8" fill="#0D2030" stroke="#20394A" strokeWidth="1.5" />
      <circle cx="16" cy="16" r="7" stroke="#48D6E8" strokeWidth="2" />
      <path d="M11 16h10" stroke="#80BDE0" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

/* ───────────────────────── Login ───────────────────────── */

function Login() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null)
  const [loading, setLoading] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setMsg(null)
    try {
      const { error } =
        mode === 'signup'
          ? await supabase.auth.signUp({ email, password })
          : await supabase.auth.signInWithPassword({ email, password })
      if (error) setMsg({ text: error.message, error: true })
      else if (mode === 'signup') setMsg({ text: 'Account created. Confirm your email, then sign in.', error: false })
    } finally {
      setLoading(false)
    }
  }

  // Each visitor gets their own temporary user.
  // Requires "Allow anonymous sign-ins" enabled in the Supabase dashboard.
  const guestLogin = async () => {
    setLoading(true)
    setMsg(null)
    try {
      const { error } = await supabase.auth.signInAnonymously()
      if (error) setMsg({ text: error.message, error: true })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login">
      <main className="login-grid">
        <section className="login-hero">
          <div className="login-brand rise">
            <BrandMark size={36} />
            <span className="display h-sub">{BRAND}</span>
          </div>
          <h1 className="display h-login rise" style={delay(80)}>
            Read the filing the way an analyst would.
          </h1>
          <p className="read mute login-lede rise" style={delay(160)}>
            Ask in plain language. Every answer shows the passage it came from.
          </p>

          <div className="sample rise" style={delay(260)}>
            <p className="mono mute">Illustrative example</p>
            <p className="q">What changed in operating margin versus last year?</p>
            <p className="read">
              Margin narrowed as cost of revenue grew faster than net sales, with the filing pointing to input costs and mix.
            </p>
            <p className="mono">
              <span className="cite">chunk 14</span>
              <span className="cite">chunk 15</span>
            </p>
          </div>
        </section>

        <div className="auth rise" style={delay(120)}>
          <div role="tablist" aria-label="Authentication mode" className="tabs" data-i={mode === 'signin' ? 0 : 1}>
            {(['signin', 'signup'] as const).map(m => (
              <button
                key={m}
                id={`tab-${m}`}
                type="button"
                role="tab"
                aria-selected={mode === m}
                aria-controls="auth-panel"
                onClick={() => {
                  setMode(m)
                  setMsg(null)
                }}
                className="tab"
              >
                {m === 'signin' ? 'Sign in' : 'Create account'}
              </button>
            ))}
            <span aria-hidden className="tab-line" />
          </div>

          <div id="auth-panel" role="tabpanel" aria-labelledby={`tab-${mode}`}>
            <div key={mode} className="rise" style={{ marginTop: 28 }}>
              <h2 className="display h-sub">{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h2>
              <p className="mute" style={{ marginTop: 8 }}>
                {mode === 'signin' ? 'Sign in to continue your research.' : 'Takes ten seconds. No card needed.'}
              </p>
            </div>

            <form className="mt-6 space-y-4" onSubmit={submit}>
              <div>
                <label htmlFor="email" className="label">Email</label>
                <input id="email" type="email" required autoComplete="email" placeholder="you@company.com" value={email} onChange={e => setEmail(e.target.value)} className="field" />
              </div>
              <div>
                <label htmlFor="password" className="label">Password</label>
                <div className="pw">
                  <input id="password" type={show ? 'text' : 'password'} required autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} placeholder="At least 6 characters" value={password} onChange={e => setPassword(e.target.value)} className="field" />
                  <button type="button" className="btn ghost icon sm" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} onClick={() => setShow(s => !s)}>
                    {show ? <EyeOff size={15} strokeWidth={1.8} /> : <Eye size={15} strokeWidth={1.8} />}
                  </button>
                </div>
              </div>

              {msg && (
                <p role={msg.error ? 'alert' : 'status'} className={`note pop${msg.error ? '' : ' ok'}`}>
                  {msg.text}
                </p>
              )}

              <button type="submit" disabled={loading} className="btn primary block">
                {loading ? (mode === 'signin' ? 'Signing in…' : 'Creating account…') : mode === 'signin' ? 'Sign in' : 'Create account'}
              </button>
            </form>

            <div className="or mono" aria-hidden>or</div>

            <button type="button" onClick={guestLogin} disabled={loading} className="btn block">
              Try guest mode, no signup
            </button>
            <p className="cap" style={{ marginTop: 14 }}>Demo data is temporary. Please don't upload real personal documents.</p>
          </div>
        </div>
      </main>
    </div>
  )
}

/* ───────────────────────── Shell ───────────────────────── */

function PageSkeleton() {
  return (
    <div className="page" role="status" aria-busy="true" aria-label="Loading">
      <div className="skel" style={{ height: 40, width: 'min(420px, 70%)' }} />
      <div style={{ marginTop: 32 }}>
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="skel" style={{ height: 64, marginBottom: 10 }} />
        ))}
      </div>
    </div>
  )
}

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: unknown) { console.error('UI error', error) }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="state" role="alert">
        <h2 className="display h-title">Something broke.</h2>
        <p className="mute">This page hit an unexpected error. Reloading usually clears it.</p>
        <button onClick={() => window.location.reload()} className="btn primary">Reload page</button>
      </div>
    )
  }
}

function AppShell({ session }: { session: Session }) {
  const { pathname } = useLocation()
  const onChat = /^\/chat(\/|$)/.test(pathname)

  // Keep Chat mounted after the first visit so conversations survive tab switches.
  const [chatVisited, setChatVisited] = useState(onChat)
  useEffect(() => { if (onChat) setChatVisited(true) }, [onChat])
  const showChat = chatVisited || onChat

  const email = session.user.email
  const activeKey = onChat ? 'chat' : /^\/invoice(\/|$)/.test(pathname) ? 'invoice' : 'overview'

  return (
    <div className="shell">
      <header className="topbar">
        <Link to="/" className="brand" aria-label={`${BRAND} home`}>
          <BrandMark size={28} />
          <span className="not-sm">{BRAND}</span>
        </Link>
        <nav aria-label="Primary" className="topnav">
          {TABS.map(t => (
            <Link key={t.key} to={t.to} className="navlink" aria-current={activeKey === t.key ? 'page' : undefined}>
              <span className="not-sm">{t.long}</span>
              <span className="only-sm">{t.short}</span>
            </Link>
          ))}
        </nav>
        <div className="top-right">
          <span className="who mono not-sm" title={email ?? 'Guest session'}>
            <span>{session.user.is_anonymous ? 'guest session' : email}</span>
          </span>
          <button type="button" className="btn ghost icon sm" onClick={() => supabase.auth.signOut()} aria-label="Sign out" title={`Sign out ${email ?? 'of guest session'}`}>
            <LogOut size={15} strokeWidth={1.8} />
          </button>
        </div>
      </header>

      <main className="relative min-h-0 flex-1">
        {showChat && (
          <div className={onChat ? 'h-full' : 'hidden'}>
            <ErrorBoundary>
              <Suspense fallback={<PageSkeleton />}>
                <Chat session={session} />
              </Suspense>
            </ErrorBoundary>
          </div>
        )}
        {!onChat && (
          <ErrorBoundary key={pathname}>
            <Suspense fallback={<PageSkeleton />}>
              {/* Each invoice page owns its own scrolling, so it gets a full-height box here. */}
              <div className="fade h-full">
                <Routes>
                  <Route path="/overview" element={<Overview />} />
                  <Route path="/invoice" element={<InvoiceReview />} />
                  <Route path="/invoice/:id" element={<InvoiceDetail />} />
                  <Route path="*" element={<Navigate to="/overview" replace />} />
                </Routes>
              </div>
            </Suspense>
          </ErrorBoundary>
        )}
      </main>
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data: { session } }) => setSession(session))
      .catch(() => setSession(null)) // a failed lookup falls through to the login screen instead of an unhandled rejection
      .finally(() => setReady(true))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setSession(session))
    return () => subscription.unsubscribe()
  }, [])

  if (!ready) {
    return (
      <div className="boot">
        <BrandMark size={44} />
      </div>
    )
  }
  if (!session) return <Login />

  // The whole shell sits inside BrowserRouter so routes and nav links share one router.
  return (
    <BrowserRouter>
      <AppShell session={session} />
    </BrowserRouter>
  )
} // App.tsx
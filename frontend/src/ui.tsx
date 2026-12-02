import { useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Cursor-following spotlight for hairline rows. Writes CSS variables only, so nothing ever shifts layout. */
export function glow(e: MouseEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
}

/** Counts up to `value` once on mount, then from the last shown number when `value` changes. */
export function CountUp({ value, format }: { value: number; format?: (n: number) => string }) {
  const [v, setV] = useState(() => (reduced() ? value : 0))
  const shown = useRef(v)

  useEffect(() => {
    if (reduced()) {
      shown.current = value
      setV(value)
      return
    }
    const from = shown.current
    const t0 = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 900)
      const n = Math.round(from + (value - from) * (1 - Math.pow(1 - p, 3)))
      shown.current = n
      setV(n)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value])

  return <>{format ? format(v) : v}</>
}

export type SignalPart = { n: number; tone: 'ok' | 'flag' | 'dim' }

/** A 48-tick bar. Tick counts are the real proportions of `parts`, so the bar carries data, not decoration. */
export function Signal({ parts, label, ticks = 48 }: { parts: SignalPart[]; label: string; ticks?: number }) {
  const total = parts.reduce((s, p) => s + p.n, 0)
  const cells: string[] = []

  if (total > 0) {
    const raw = parts.map(p => (p.n / total) * ticks)
    const counts = raw.map(r => Math.floor(r))
    let left = ticks - counts.reduce((a, b) => a + b, 0)
    raw
      .map((r, i) => ({ i, f: r - Math.floor(r) }))
      .sort((a, b) => b.f - a.f)
      .forEach(({ i }) => {
        if (left > 0 && parts[i].n > 0) {
          counts[i] += 1
          left -= 1
        }
      })
    parts.forEach((p, i) => {
      for (let k = 0; k < counts[i]; k++) cells.push(p.tone)
    })
  }
  while (cells.length < ticks) cells.push('none')

  return (
    <div className="signal" role="img" aria-label={label}>
      {cells.map((tone, k) => (
        <i key={k} className={`tick ${tone}`} style={{ ['--d' as string]: `${k * 14}ms` }} />
      ))}
    </div>
  )
}

/**
 * Word-by-word reveal. Pass the full text and render the visible slice through `children`
 * (for example into ReactMarkdown). With `animate` false, or reduced motion, everything shows at once.
 */
export function Reveal({ text, animate, children }: { text: string; animate: boolean; children: (shown: string) => ReactNode }) {
  const tokens = useMemo(() => text.split(/(\s+)/), [text])
  const instant = !animate || reduced()
  const [n, setN] = useState(instant ? tokens.length : 0)

  useEffect(() => {
    if (instant) {
      setN(tokens.length)
      return
    }
    const step = Math.max(2, Math.ceil(tokens.length / 100)) // word + space per tick, capped near 2.4s total
    let k = 0
    const t = setInterval(() => {
      k = Math.min(tokens.length, k + step)
      setN(k)
      if (k >= tokens.length) clearInterval(t)
    }, 24)
    return () => clearInterval(t)
  }, [tokens, instant])

  return <>{children(tokens.slice(0, n).join(''))}</>
}

/** Bottom-centre glass toast. The live region stays mounted so screen readers announce new text. */
export function Toast({ text, lift = false }: { text: string | null; lift?: boolean }) {
  return (
    <div className={`toast-wrap${lift ? ' lift' : ''}`} aria-live="polite">
      {text && (
        <div key={text} className="toast glass">
          {text}
        </div>
      )}
    </div>
  )
}
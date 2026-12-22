/**
 * Turns the backend's `reasons` strings (backend/app/invoice_rules.py) into typed findings.
 * Nothing is invented: every finding keeps the original sentence in `text`, and numbers are
 * only extracted when the sentence matches the backend's exact wording. When it doesn't,
 * the finding falls back to kind "other" and is shown as plain text.
 */

export type Finding =
  | { kind: 'threshold'; text: string; amount: number; limit: number }
  | { kind: 'math'; text: string; subtotal: number; gst: number; total: number }
  | { kind: 'vendor'; text: string }
  | { kind: 'gst'; text: string }
  | { kind: 'manual-approved'; text: string }
  | { kind: 'manual-rejected'; text: string }
  | { kind: 'pass'; text: string }
  | { kind: 'other'; text: string }

export type FindingKind = Finding['kind']

const NUM = '([\\d,]+(?:\\.\\d+)?)'
const THRESHOLD = new RegExp(`₹\\s*${NUM}\\s+exceeds the\\s+₹\\s*${NUM}\\s+threshold`, 'i')
const MATH = new RegExp(`Subtotal\\s*\\(${NUM}\\)\\s*\\+\\s*GST\\s*\\(${NUM}\\)\\s*does not equal Total\\s*\\(${NUM}\\)`, 'i')

const n = (s: string) => Number(s.replace(/,/g, ''))

export function parseFinding(text: string): Finding {
  const t = THRESHOLD.exec(text)
  if (t) {
    const amount = n(t[1])
    const limit = n(t[2])
    if (Number.isFinite(amount) && Number.isFinite(limit) && limit > 0) return { kind: 'threshold', text, amount, limit }
  }
  const m = MATH.exec(text)
  if (m) {
    const [subtotal, gst, total] = [n(m[1]), n(m[2]), n(m[3])]
    if ([subtotal, gst, total].every(Number.isFinite)) return { kind: 'math', text, subtotal, gst, total }
  }
  if (/^Unknown vendor/i.test(text)) return { kind: 'vendor', text }
  if (/^Invalid GST/i.test(text)) return { kind: 'gst', text }
  if (/^Manually approved/i.test(text)) return { kind: 'manual-approved', text }
  if (/^Manually rejected/i.test(text)) return { kind: 'manual-rejected', text }
  if (/checks passed/i.test(text)) return { kind: 'pass', text }
  return { kind: 'other', text }
}

export type FindingTone = 'ok' | 'warn' | 'bad' | 'dim'

/** Plain-language titles and the reason a person is (or is not) involved. Wording follows the backend rules table. */
export const FINDING_META: Record<FindingKind, { title: string; tone: FindingTone; why: string | null }> = {
  threshold: { title: 'Over the approval threshold', tone: 'warn', why: 'Invoices above the limit need manager approval before payment.' },
  math: { title: 'Subtotal and GST do not add up to the total', tone: 'warn', why: 'The extracted figures disagree, so a person should check them against the document.' },
  vendor: { title: 'Vendor is not approved', tone: 'bad', why: 'The vendor is not on the approved list, so the rules rejected this invoice automatically.' },
  gst: { title: 'GST number is invalid', tone: 'bad', why: 'The GST number failed validation, so the rules rejected this invoice automatically.' },
  'manual-approved': { title: 'Approved manually', tone: 'ok', why: 'A person approved this invoice. The rule findings are kept for reference.' },
  'manual-rejected': { title: 'Rejected manually', tone: 'bad', why: 'A person rejected this invoice. The rule findings are kept for reference.' },
  pass: { title: 'All rule checks passed', tone: 'ok', why: null },
  other: { title: 'Finding', tone: 'dim', why: null },
}

/** Kinds that count as discrepancies in the overview. */
export const DISCREPANCY_KINDS: FindingKind[] = ['threshold', 'math', 'vendor', 'gst']

/* ───────── Row-level summary (register, attention panel) ───────── */

const PRIORITY: FindingKind[] = ['threshold', 'math', 'vendor', 'gst', 'manual-rejected', 'manual-approved', 'pass', 'other']

const REQUIREMENT: Record<FindingKind, string | null> = {
  threshold: 'Manager approval required',
  math: 'Figures need checking',
  vendor: 'Rejected by rules',
  gst: 'Rejected by rules',
  'manual-rejected': 'Rejected by a person',
  'manual-approved': 'Approved by a person',
  pass: 'Passed all rules',
  other: null,
}

const ACTION: Record<FindingKind, string> = {
  threshold: 'Get manager approval, then approve or reject',
  math: 'Check the figures against the PDF, then decide',
  vendor: 'Confirm the vendor, or leave it rejected',
  gst: 'Confirm the GST number, or leave it rejected',
  'manual-rejected': 'No action needed',
  'manual-approved': 'No action needed',
  pass: 'No action needed',
  other: 'Review the invoice and decide',
}

export type Summary = {
  /** What the reviewer should do next. */
  action: string
  findings: Finding[]
  primary: Finding | null
  requirement: string | null
  /** Amount above the limit, only when the backend's threshold sentence was parsed. */
  over: number | null
}

export function summarize(reasons: unknown): Summary {
  const findings = (Array.isArray(reasons) ? reasons : []).map(r => parseFinding(String(r)))
  // A person's decision settles the invoice, so it outranks the rule findings kept beside it.
  const decision = findings.find(f => f.kind === 'manual-approved' || f.kind === 'manual-rejected')
  const primary = decision ?? [...findings].sort((a, b) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind))[0] ?? null
  const t = findings.find((f): f is Extract<Finding, { kind: 'threshold' }> => f.kind === 'threshold')
  return {
    findings,
    primary,
    action: primary ? ACTION[primary.kind] : ACTION.other,
    requirement: primary ? REQUIREMENT[primary.kind] : null,
    over: t ? Math.round((t.amount - t.limit) * 100) / 100 : null,
  }
}
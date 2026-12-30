import { useCallback, useEffect, useState } from 'react'

// Status colour is never the only cue: every badge also has an icon and the word.
export const STATUS = {
  APPROVED: { color: '#0ca30c', icon: '✓', cls: 'bg-green-100 text-green-900' },
  PENDING: { color: '#fab219', icon: '◷', cls: 'bg-amber-100 text-amber-900' },
  REJECTED: { color: '#d03b3b', icon: '✕', cls: 'bg-red-100 text-red-900' },
  ERROR: { color: '#64748b', icon: '!', cls: 'bg-slate-200 text-slate-800' },
  RUNNING: { color: '#64748b', icon: '…', cls: 'bg-slate-200 text-slate-800' },
}

export function Badge({ status }) {
  const s = STATUS[status] || STATUS.ERROR
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${s.cls}`}>
      <span aria-hidden="true">{s.icon}</span>{status}
    </span>
  )
}

const PATHS = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  upload: 'M12 16V4m0 0L7 9m5-5l5 5M4 16v4h16v-4',
  file: 'M14 3H6v18h12V7zM14 3v4h4',
  check: 'M5 13l4 4L19 7',
  x: 'M6 6l12 12M18 6L6 18',
  clock: 'M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z',
  alert: 'M12 8v5m0 3v.5M12 3l10 18H2z',
  inbox: 'M4 13l3-9h10l3 9v7H4zM4 13h5l1 3h4l1-3h5',
  bolt: 'M13 3L5 14h6l-1 7 9-12h-6z',
  stop: 'M8 3h8l5 5v8l-5 5H8l-5-5V8zM9 9l6 6m0-6l-6 6',
}

export const Icon = ({ name, size = 20, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true"><path d={PATHS[name]} /></svg>
)

export const Logo = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" className="shrink-0">
    <path d="M20 2l15 5v11c0 9.5-6.2 16.8-15 20C11.200 34.800 5 27.500 5 18V7z" fill="#4f46e5" />
    <path d="M13 20l5 5 10-11" fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

// A decision in plain words: what happened and what happens next.
export const VERDICT = {
  APPROVED: { title: 'Approved', next: 'Every check passed. This vendor is now on file.', icon: 'check', box: 'border-emerald-200 bg-emerald-50', dot: 'bg-emerald-600' },
  PENDING: { title: 'Pending', next: 'Something needs fixing or a second look before payment.', icon: 'clock', box: 'border-amber-200 bg-amber-50', dot: 'bg-amber-600' },
  REJECTED: { title: 'Rejected', next: 'A risk signal. Do not pay this vendor until a person has looked.', icon: 'x', box: 'border-red-200 bg-red-50', dot: 'bg-red-600' },
  ERROR: { title: 'Could not finish', next: 'A stage failed. Open the case to see why, then run it again.', icon: 'alert', box: 'border-slate-200 bg-slate-100', dot: 'bg-slate-500' },
}

export const RiskRing = ({ score }) => (
  <div className="relative size-20 shrink-0" role="img" aria-label={`Risk ${score} out of 100`}>
    <svg viewBox="0 0 36 36" className="size-20 -rotate-90" aria-hidden="true">
      <circle cx="18" cy="18" r="15.9" fill="none" stroke="#e2e8f0" strokeWidth="3.5" />
      <circle cx="18" cy="18" r="15.9" fill="none" stroke={score >= 60 ? '#d03b3b' : score > 0 ? '#d97706' : '#059669'} strokeWidth="3.5"
        strokeDasharray={`${score} 100`} strokeLinecap="round" />
    </svg>
    <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
      <b className="text-xl">{score}</b><span className="text-[10px] text-slate-500">risk</span>
    </span>
  </div>
)

// What still needs a person, riskiest first.
export const needsReview = list => list
  .filter(c => !c.reviewed && ['PENDING', 'REJECTED', 'ERROR'].includes(c.status) && !list.some(k => k.parent_case_id === c.id))
  .sort((a, b) => b.score - a.score)

export const label = key => key.replaceAll('_', ' ').replace(/^./, c => c.toUpperCase()).replace(/\bid\b/i, 'ID')

export const Title = ({ title, sub, children }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="text-2xl font-bold">{title}</h1>{sub && <p className="mt-1 text-sm text-slate-600">{sub}</p>}</div>
    {children}
  </div>
)

export const Problem = ({ error }) =>
  error ? <p role="alert" className="my-3 rounded-lg bg-red-50 p-3 text-sm text-red-900">{error}</p> : null

export function useLoad(fn, deps) {
  const [state, setState] = useState({ data: null, error: '' })
  const reload = useCallback(
    () => fn().then(data => setState({ data, error: '' })).catch(e => setState({ data: null, error: e.message })),
    deps) // eslint-disable-line
  useEffect(() => { setState({ data: null, error: '' }); reload() }, [reload])
  return { ...state, reload }
}

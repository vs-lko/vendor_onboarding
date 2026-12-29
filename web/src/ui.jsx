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

// What still needs a person, riskiest first.
export const needsReview = list => list
  .filter(c => !c.reviewed && ['PENDING', 'REJECTED'].includes(c.status) && !list.some(k => k.parent_case_id === c.id))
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

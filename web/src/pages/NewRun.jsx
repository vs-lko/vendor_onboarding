import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, runSubmission } from '../api'
import { Badge, Problem, Title, useLoad } from '../ui'
import VendorForm from '../VendorForm'

const STAGES = ['Intake', 'Document extraction', 'Field validation', 'Cross-reference', 'Risk checks', 'Decision', 'Communication']
const DOT = { done: 'bg-green-600 text-white', error: 'bg-red-600 text-white', running: 'bg-blue-700 text-white animate-pulse' }

export default function NewRun() {
  const [params] = useSearchParams()
  const samples = useLoad(() => api('/samples'), [])
  const cases = useLoad(() => api('/cases'), [])
  const [sample, setSample] = useState('01_happy_path')
  const [parent, setParent] = useState(params.get('parent') || '')
  const [mode, setMode] = useState('sample')
  const [run, setRun] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function start(body) {
    if (parent) body.append('parent_case_id', parent)
    setBusy(true); setError(''); setRun({ stages: {} })
    try {
      await runSubmission(body, async ev => {
        // Cached documents finish instantly; a short pause keeps each stage readable on screen.
        if (ev.state) await new Promise(r => setTimeout(r, 250))
        setRun(r => ev.stage ? { ...r, stages: { ...r.stages, [ev.stage]: ev } } : { ...r, ...ev })
      })
      cases.reload()
    } catch (e) { setError(e.message); setRun(null) }
    setBusy(false)
  }

  const note = samples.data?.find(s => s.name === sample)
  return (
    <>
      <Title title="New vendor" sub="Run a sample, or type a vendor in and attach their documents (PDF or photo)." />
      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
        <section className="card space-y-4 self-start">
          <div className="grid grid-cols-2 gap-2">
            <button className={mode === 'sample' ? 'btn' : 'btn-2'} onClick={() => setMode('sample')}>Sample</button>
            <button className={mode === 'form' ? 'btn' : 'btn-2'} onClick={() => setMode('form')}>Fill a form</button>
          </div>
          {mode === 'sample' && <><label className="block text-sm font-medium">Sample submission
            <select className="input mt-1" value={sample} onChange={e => setSample(e.target.value)}>
              {samples.data?.map(s => <option key={s.name}>{s.name}</option>)}
            </select>
          </label>
          {note && <p className="text-sm text-slate-600">{note.note}</p>}
          </>}
          <label className="block text-sm font-medium">Resubmission of (needs the reviewer password)
            <select className="input mt-1" value={parent} onChange={e => setParent(e.target.value)}>
              <option value="">No, new vendor</option>
              {cases.data?.filter(c => c.status === 'PENDING').map(c => <option key={c.id} value={c.id}>Case #{c.id} · {c.vendor_name}</option>)}
            </select>
          </label>
          {mode === 'sample'
            ? <button className="btn w-full" disabled={busy} onClick={() => { const b = new FormData(); b.append('sample', sample); start(b) }}>{busy ? 'Running…' : 'Run onboarding'}</button>
            : <VendorForm samples={samples.data || []} busy={busy} onSubmit={start} />}
          <Problem error={error || samples.error} />
        </section>
        <section className="card" aria-live="polite">
          <h2 className="h2">Live run</h2>
          <ol className="space-y-3">
            {STAGES.map((name, i) => {
              const s = run?.stages[name]
              return (
                <li key={name} className="flex gap-3">
                  <span className={`flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${DOT[s?.state] || 'bg-slate-200 text-slate-500'}`}>
                    {s?.state === 'done' ? '✓' : s?.state === 'error' ? '✕' : i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold leading-8">{name}</div>
                    {s?.output && (
                      <details className="text-xs text-slate-600">
                        <summary className="cursor-pointer">What this stage found</summary>
                        <pre className="mt-1 max-h-60 overflow-auto rounded-lg bg-slate-100 p-3">{JSON.stringify(s.output, null, 2)}</pre>
                      </details>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
          {run?.final && (
            <div className="mt-5 flex items-center gap-4 border-t border-slate-200 pt-4">
              <Badge status={run.status} />
              <Link className="btn" to={`/cases/${run.case_id}`}>Open case #{run.case_id}</Link>
            </div>
          )}
        </section>
      </div>
    </>
  )
}

import { useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, runSubmission } from '../api'
import { Icon, Problem, Title, useLoad, VERDICT } from '../ui'
import VendorForm from '../VendorForm'

const STAGES = ['Intake', 'Document extraction', 'Field validation', 'Cross-reference', 'Risk checks', 'Decision', 'Communication']
const DOT = { done: 'bg-emerald-600 text-white', error: 'bg-red-600 text-white', running: 'bg-indigo-600 text-white animate-pulse' }

function Result({ run }) {
  const { data } = useLoad(() => api(`/cases/${run.case_id}`), [run.case_id])
  const v = VERDICT[run.status] || VERDICT.ERROR
  return (
    <div className={`rounded-2xl border p-5 ${v.box}`} role="status">
      <div className="flex items-center gap-4">
        <span className={`flex size-14 shrink-0 items-center justify-center rounded-full text-white ${v.dot}`}><Icon name={v.icon} size={30} /></span>
        <div>
          <div className="text-xl font-bold">{v.title}</div>
          <div className="text-sm">{v.next}</div>
        </div>
      </div>
      {data?.hits.length > 0 && (
        <ul className="mt-4 space-y-1 text-sm">
          {data.hits.map((h, i) => <li key={i} className="flex gap-2"><span aria-hidden="true">•</span>{h.message}</li>)}
        </ul>
      )}
      <Link className="btn mt-4" to={`/cases/${run.case_id}`}>Open case #{run.case_id}</Link>
    </div>
  )
}

export default function NewRun() {
  const [params] = useSearchParams()
  const samples = useLoad(() => api('/samples'), [])
  const cases = useLoad(() => api('/cases'), [])
  const [sample, setSample] = useState('01_happy_path')
  const [parent, setParent] = useState(params.get('parent') || '')
  const [mode, setMode] = useState('form')
  const [run, setRun] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const progress = useRef(null)

  async function start(body) {
    if (parent) body.append('parent_case_id', parent)
    setBusy(true); setError(''); setRun({ stages: {} })
    setTimeout(() => progress.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))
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
  const tab = (id, name) => (
    <button type="button" className={`cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold ${mode === id ? 'bg-white shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
      aria-pressed={mode === id} onClick={() => setMode(id)}>{name}</button>
  )
  return (
    <>
      <Title title="New vendor" sub="Drop the documents and we fill the form. You check it and submit.">
        <div className="flex gap-1 rounded-xl bg-slate-200/70 p-1">{tab('form', 'Upload documents')}{tab('sample', 'Sample')}</div>
      </Title>
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          {/* both stay mounted so switching tabs never loses what was typed */}
          <div hidden={mode !== 'form'}><VendorForm samples={samples.data || []} busy={busy} onSubmit={start} /></div>
          {mode === 'sample' && (
            <section className="card space-y-4">
              <label className="block text-sm font-medium">Sample submission
                <select className="input mt-1" value={sample} onChange={e => setSample(e.target.value)}>
                  {samples.data?.map(s => <option key={s.name}>{s.name}</option>)}
                </select>
              </label>
              {note && <p className="rounded-lg bg-slate-100 p-3 text-sm text-slate-700">{note.note}</p>}
              <button className="btn w-full" disabled={busy} onClick={() => { const b = new FormData(); b.append('sample', sample); start(b) }}>{busy ? 'Running…' : 'Run onboarding'}</button>
            </section>
          )}
          <label className="block text-sm font-medium text-slate-600">Is this a resubmission?
            <select className="input mt-1" value={parent} onChange={e => setParent(e.target.value)}>
              <option value="">No, new vendor</option>
              {cases.data?.filter(c => c.status === 'PENDING').map(c => <option key={c.id} value={c.id}>Case #{c.id} · {c.vendor_name}</option>)}
            </select>
          </label>
          <Problem error={error || samples.error} />
        </div>
        <section ref={progress} className="card space-y-5 xl:sticky xl:top-5" aria-live="polite">
          {run?.final && <Result run={run} />}
          <div>
            <h2 className="h2">{run ? 'Live run' : 'What happens next'}</h2>
            <ol>
              {STAGES.map((name, i) => {
                const s = run?.stages[name]
                return (
                  <li key={name} className="relative flex gap-3 pb-4 last:pb-0">
                    {i < STAGES.length - 1 && <span className={`absolute left-4 top-8 h-full w-0.5 ${s?.state === 'done' ? 'bg-emerald-500' : 'bg-slate-200'}`} />}
                    <span className={`relative flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${DOT[s?.state] || 'bg-slate-100 text-slate-500'}`}>
                      {s?.state === 'done' ? <Icon name="check" size={16} /> : s?.state === 'error' ? <Icon name="x" size={16} /> : i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className={`text-sm leading-8 ${s ? 'font-semibold' : 'text-slate-500'}`}>{name}</div>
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
          </div>
        </section>
      </div>
    </>
  )
}

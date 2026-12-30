import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { Badge, label, Logo, Problem, useLoad } from '../ui'

export default function Portal() {
  const { token } = useParams()
  const navigate = useNavigate()
  const { data, error } = useLoad(() => api(`/portal/${token}`), [token])
  const [fields, setFields] = useState({})
  const [files, setFiles] = useState({})
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  useEffect(() => { setFields(data?.form || {}); setFiles({}) }, [data])

  async function send(e) {
    e.preventDefault()
    const body = new FormData()
    body.append('fields', JSON.stringify(fields))
    Object.entries(files).forEach(([slot, f]) => f && body.append(slot, f))
    setBusy(true); setProblem('')
    try {
      const { token: next } = await api(`/portal/${token}`, { method: 'POST', body })
      navigate(`/portal/${next}`)
    } catch (err) { setProblem(err.message) }
    setBusy(false)
  }

  return (
    <main className="mx-auto max-w-2xl p-4 md:p-8">
      <h1 className="mb-1 flex items-center gap-3 text-2xl font-bold"><Logo />Vendor onboarding</h1>
      <p className="mb-5 text-sm text-slate-600">Demo system. Upload test data only.</p>
      <Problem error={error} />
      {data && (
        <>
          <section className="card mb-4">
            <div className="mb-3 flex items-center justify-between gap-3"><b>{data.vendor}</b><Badge status={data.status} /></div>
            <p className="mb-3 text-xs text-slate-500">Reference {data.reference}. Keep this page's address to check back.</p>
            <pre className="whitespace-pre-wrap font-sans text-sm">{data.message}</pre>
            {data.next_token && <button className="btn-2 mt-3" onClick={() => navigate(`/portal/${data.next_token}`)}>See your latest submission</button>}
          </section>
          {data.can_resubmit && (
            <form className="card space-y-3" onSubmit={send}>
              <h2 className="h2">Fix and resubmit</h2>
              {Object.keys(fields).map(k => (
                <label key={k} className="block text-sm font-medium">{label(k)}
                  <input className="input mt-1" value={fields[k]} onChange={e => setFields({ ...fields, [k]: e.target.value })} />
                </label>
              ))}
              {data.documents.map(slot => (
                <label key={slot} className="drop !py-5 focus-within:border-indigo-500"
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => { e.preventDefault(); setFiles({ ...files, [slot]: e.dataTransfer.files[0] }) }}>
                  <span className="text-sm font-semibold">{label(slot)}</span>
                  <span className={`text-xs ${files[slot] ? 'text-emerald-800' : 'text-slate-500'}`}>
                    {files[slot] ? `✓ ${files[slot].name}` : 'Drop a new PDF or photo, or click. Leave empty to keep the previous file.'}
                  </span>
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="sr-only" onChange={e => setFiles({ ...files, [slot]: e.target.files[0] })} />
                </label>
              ))}
              <button className="btn" disabled={busy}>{busy ? 'Checking…' : 'Submit'}</button>
              <Problem error={problem} />
            </form>
          )}
        </>
      )}
    </main>
  )
}

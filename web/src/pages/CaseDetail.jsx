import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, password } from '../api'
import { Badge, label, Problem, Title, useLoad } from '../ui'

function Evidence({ id, data }) {
  const [slot, setSlot] = useState(data.documents[0]?.slot)
  const [page, setPage] = useState(0)
  const doc = data.documents.find(d => d.slot === slot)
  if (!doc) return null
  return (
    <section className="card print:hidden">
      <h2 className="h2">Evidence in the documents</h2>
      <div className="mb-3 flex flex-wrap gap-2">
        {data.documents.map(d => (
          <button key={d.slot} className={d.slot === slot ? 'btn' : 'btn-2'} onClick={() => { setSlot(d.slot); setPage(0) }}>{label(d.slot)}</button>
        ))}
        {doc.pages > 1 && [...Array(doc.pages).keys()].map(p => <button key={p} className={p === page ? 'btn' : 'btn-2'} onClick={() => setPage(p)}>Page {p + 1}</button>)}
      </div>
      <p className="mb-2 text-xs text-slate-600">Green box: the value the AI read. Red box: it does not match the form. Read by {data.read_by[slot]}.</p>
      {Object.values(data.evidence[slot] || {}).every(e => !e.found) &&
        <p className="mb-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">This looks like a photo or scan, so nothing could be checked automatically. Compare the values with the image before you approve.</p>}
      <ul className="mb-3 flex flex-wrap gap-2 text-xs">
        {Object.entries(data.evidence[slot] || {}).map(([key, e]) => (
          <li key={key} className={`rounded-md px-2 py-1 ${e.found ? 'bg-green-50 text-green-900' : 'bg-amber-100 text-amber-900'}`}>
            {e.found ? '✓ found in text' : '! not found'}: {label(key)}
          </li>
        ))}
      </ul>
      <img className="w-full rounded-lg border border-slate-200" alt={`${label(slot)}, page ${page + 1}, with the values read highlighted`}
        src={`/api/cases/${id}/pages/${slot}?page=${page}`} />
    </section>
  )
}

function ReviewForm({ id, onDone }) {
  const [form, setForm] = useState({ reviewer: '', reason: '' })
  const [error, setError] = useState('')
  const set = k => e => setForm({ ...form, [k]: e.target.value })
  async function send(action) {
    try {
      await api(`/cases/${id}/review`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, action }) })
      setError(''); setForm({ reviewer: form.reviewer, reason: '' }); onDone()
    } catch (e) { setError(e.message) }
  }
  const ready = form.reviewer.trim().length >= 2 && form.reason.trim().length >= 5
  return (
    <section className="card space-y-3 print:hidden">
      <h2 className="h2">Your decision</h2>
      <input className="input" placeholder="Your name" aria-label="Your name" value={form.reviewer} onChange={set('reviewer')} />
      <textarea className="input py-2" rows="3" placeholder="Reason (required). For 'Request info' this text is sent to the vendor." aria-label="Reason" value={form.reason} onChange={set('reason')} />
      <div className="flex flex-wrap gap-2">
        <button className="btn" disabled={!ready} onClick={() => send('APPROVE')}>Approve</button>
        <button className="btn-2" disabled={!ready} onClick={() => send('REJECT')}>Reject</button>
        <button className="btn-2" disabled={!ready} onClick={() => send('REQUEST_INFO')}>Request info</button>
      </div>
      <Problem error={error} />
    </section>
  )
}

export default function CaseDetail() {
  const { id } = useParams()
  const { data, error, reload } = useLoad(() => api(`/cases/${id}`), [id])
  if (!data) return <><Title title={`Case #${id}`} /><Problem error={error} />{!error && <p>Loading…</p>}</>
  const c = data.case
  return (
    <>
      <Title title={c.vendor_name || 'Unknown vendor'} sub={`Case #${c.id} · ${c.country} · ${new Date(c.created_at).toLocaleString()}`}>
        <div className="flex items-center gap-3">
          <span className="text-sm text-slate-600">Risk <b className="text-lg text-slate-900">{c.score}</b>/100</span>
          <Badge status={c.status} />
          <button className="btn-2 print:hidden" onClick={() => window.print()}>Print report</button>
        </div>
      </Title>
      <p className="mb-4 flex flex-wrap gap-4 text-sm">
        {c.status !== c.machine_status && <span>Machine decision was <b>{c.machine_status}</b>.</span>}
        {c.parent_case_id && <Link className="underline" to={`/cases/${c.parent_case_id}`}>Resubmission of case #{c.parent_case_id}</Link>}
        {data.children.map(k => <Link key={k} className="underline" to={`/cases/${k}`}>Resubmitted as case #{k}</Link>)}
        {c.status === 'PENDING' && !data.children.length && data.portal_token &&
          <Link className="underline" to={`/portal/${data.portal_token}`} target="_blank">Open the vendor's fix link</Link>}
        {c.status === 'PENDING' && !password.get() && <span className="text-slate-500">Enter the reviewer password to get the vendor link.</span>}
      </p>
      <div className="grid gap-4 xl:grid-cols-2 print:block">
        <div className="space-y-4">
          <section className="card">
            <h2 className="h2">Why this decision</h2>
            {!data.hits.length && <p className="text-sm">No rules fired. All checks passed.</p>}
            <ul className="space-y-3">
              {data.hits.map((h, i) => (
                <li key={i} className="border-l-4 border-slate-300 pl-3">
                  <div className="text-sm font-semibold">{h.rule_id} · {h.title} <span className="text-slate-500">({h.severity})</span></div>
                  <div className="text-sm">{h.message}</div>
                  {h.evidence && <div className="text-xs text-slate-500">{h.evidence}</div>}
                </li>
              ))}
            </ul>
          </section>
          <section className="card overflow-x-auto">
            <h2 className="h2">Form vs documents</h2>
            <table className="w-full">
              <thead><tr>{['Field', 'Vendor typed', 'Document says', 'Match'].map(h => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>
                {data.comparison.map((r, i) => (
                  <tr key={i} className={r.match ? '' : 'bg-red-50'}>
                    <td className="td">{label(r.field)}<span className="block text-xs text-slate-500">{label(r.slot)}</span></td>
                    <td className="td break-all">{r.form}</td>
                    <td className="td break-all">{r.document}</td>
                    <td className="td whitespace-nowrap">{r.match ? '✓ Yes' : '✕ No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {['PENDING', 'REJECTED'].includes(c.status) && <ReviewForm id={c.id} onDone={reload} />}
          {data.reviews.length > 0 && (
            <section className="card">
              <h2 className="h2">Review history</h2>
              {data.reviews.map((r, i) => <p key={i} className="mb-2 text-sm"><b>{r.action}</b> by {r.reviewer}, {new Date(r.created_at).toLocaleString()}<br />{r.reason}</p>)}
            </section>
          )}
          <section className="card">
            <h2 className="h2">Messages (stored, not sent)</h2>
            {data.messages.map((m, i) => (
              <details key={i} className="mb-2 text-sm">
                <summary className="cursor-pointer font-medium">{label(m.kind)} to {m.to_addr}: {m.subject}</summary>
                <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-100 p-3 font-sans">{m.body}</pre>
              </details>
            ))}
          </section>
          <section className="card">
            <h2 className="h2">Audit trail</h2>
            {data.stages.map((s, i) => (
              <details key={i} className="mb-2 text-sm">
                <summary className="cursor-pointer"><b>{s.stage}</b> · {s.status} · {new Date(s.started_at).toLocaleTimeString()}</summary>
                <pre className="mt-1 max-h-72 overflow-auto rounded-lg bg-slate-100 p-3 text-xs">{JSON.stringify(s.output, null, 2)}</pre>
              </details>
            ))}
          </section>
        </div>
        <Evidence key={id} id={c.id} data={data} />
      </div>
    </>
  )
}

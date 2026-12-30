import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { Icon, label, needsReview, Problem, RiskRing, Title, useLoad, VERDICT } from '../ui'

function Evidence({ id, data }) {
  const [slot, setSlot] = useState(data.documents[0]?.slot)
  const [page, setPage] = useState(0)
  const doc = data.documents.find(d => d.slot === slot)
  const [image, setImage] = useState('')
  useEffect(() => {
    if (!slot) return
    let url = '', current = true
    setImage('')
    api(`/cases/${id}/pages/${slot}?page=${page}`, { stream: true }).then(r => r.blob())
      .then(blob => { if (current) setImage(url = URL.createObjectURL(blob)) }).catch(() => {})
    return () => { current = false; URL.revokeObjectURL(url) }
  }, [id, slot, page])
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
      {image ? <img className="w-full rounded-lg border border-slate-200" alt={`${label(slot)}, page ${page + 1}, with the values read highlighted`} src={image} />
        : <p className="animate-pulse text-sm text-slate-500">Loading the page…</p>}
    </section>
  )
}

// One click fills the reason; it stays editable.
const REASONS = ['Verified by phone with the vendor', 'Account holder does not match the company', 'Bank account belongs to another vendor', 'Please send a clearer, recent bank letter']

function ReviewForm({ id, canDraft, onDone }) {
  const navigate = useNavigate()
  const [form, setForm] = useState({ reviewer: sessionStorage.getItem('reviewer') || '', reason: '' })
  const [error, setError] = useState('')
  const [drafting, setDrafting] = useState(false)
  const set = k => e => setForm({ ...form, [k]: e.target.value })
  async function draft() {
    setDrafting(true); setError('')
    try {
      const { text } = await api(`/cases/${id}/draft`, { method: 'POST' })
      setForm(f => ({ ...f, reason: text }))
    } catch (e) { setError(e.message) }
    setDrafting(false)
  }
  async function send(action) {
    try {
      await api(`/cases/${id}/review`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, action }) })
      sessionStorage.setItem('reviewer', form.reviewer)
      const next = needsReview(await api('/cases')).find(k => k.id !== id)
      if (next) return navigate(`/cases/${next.id}`, { state: { saved: id } })
      setError(''); setForm({ reviewer: form.reviewer, reason: '' }); onDone()
    } catch (e) { setError(e.message) }
  }
  const ready = form.reviewer.trim().length >= 2 && form.reason.trim().length >= 5
  return (
    <section className="card space-y-3 print:hidden">
      <h2 className="h2">Your decision</h2>
      <p className="text-xs text-slate-500">After you decide, the next case that needs review opens.</p>
      <input className="input" placeholder="Your name" aria-label="Your name" value={form.reviewer} onChange={set('reviewer')} />
      <div className="flex flex-wrap gap-2">
        {REASONS.map(r => <button type="button" key={r} className="cursor-pointer rounded-full border border-slate-300 px-3 py-1.5 text-xs hover:border-indigo-500 hover:bg-indigo-50" onClick={() => setForm({ ...form, reason: r })}>{r}</button>)}
      </div>
      {canDraft && <button type="button" className="btn-2 !border-indigo-300 !text-indigo-800" disabled={drafting} onClick={draft}>{drafting ? 'Writing…' : 'Draft a message to the vendor with AI'}</button>}
      <textarea className="input py-2" rows="5" placeholder="Reason (required). For 'Request info' this text is sent to the vendor." aria-label="Reason" value={form.reason} onChange={set('reason')} />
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
  const saved = useLocation().state?.saved
  const { data, error, reload } = useLoad(() => api(`/cases/${id}`), [id])
  if (!data) return <><Title title={`Case #${id}`} /><Problem error={error} />{!error && <p>Loading…</p>}</>
  const c = data.case
  const v = VERDICT[c.status] || VERDICT.ERROR
  return (
    <>
      {saved && <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">Decision saved for <Link className="font-semibold underline" to={`/cases/${saved}`}>case #{saved}</Link>. This is the next one waiting.</p>}
      <Title title={c.vendor_name || 'Unknown vendor'} sub={`Case #${c.id} · ${c.country} · ${new Date(c.created_at).toLocaleString()}`}>
        <button className="btn-2 print:hidden" onClick={() => window.print()}>Print report</button>
      </Title>
      <section className={`mb-5 flex flex-wrap items-center gap-5 rounded-2xl border p-5 ${v.box}`}>
        <span className={`flex size-14 shrink-0 items-center justify-center rounded-full text-white ${v.dot}`}><Icon name={v.icon} size={30} /></span>
        <div className="min-w-0 flex-1">
          <div className="text-xl font-bold">{v.title}</div>
          <p className="text-sm">{v.next}</p>
        </div>
        <RiskRing score={c.score} />
      </section>
      <p className="mb-4 flex flex-wrap gap-4 text-sm">
        {c.status !== c.machine_status && <span>Machine decision was <b>{c.machine_status}</b>.</span>}
        {c.parent_case_id && <Link className="underline" to={`/cases/${c.parent_case_id}`}>Resubmission of case #{c.parent_case_id}</Link>}
        {data.children.map(k => <Link key={k} className="underline" to={`/cases/${k}`}>Resubmitted as case #{k}</Link>)}
        {c.status === 'PENDING' && !data.children.length &&
          <Link className="underline" to={`/portal/${data.portal_token}`} target="_blank">Open the vendor's fix link</Link>}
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
              <thead><tr>{['Field', 'On the form', 'Document says', 'Match'].map(h => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>
                {data.comparison.map((r, i) => (
                  <tr key={i} className={r.match ? '' : 'bg-red-50'}>
                    <td className="td">{label(r.field)}<span className="block text-xs text-slate-500">{label(r.slot)}</span></td>
                    <td className="td break-words">{r.form}</td>
                    <td className="td break-words">{r.document}</td>
                    <td className="td whitespace-nowrap">{r.match ? '✓ Yes' : '✕ No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {['PENDING', 'REJECTED', 'ERROR'].includes(c.status) && <ReviewForm key={c.id} id={c.id} canDraft={c.status === 'PENDING' && data.hits.some(h => h.severity === 'PENDING')} onDone={reload} />}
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

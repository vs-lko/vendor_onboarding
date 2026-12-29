import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, runSubmission } from '../api'
import { Badge, Problem, Title, useLoad } from '../ui'

// A picked parent folder holds one subfolder per vendor.
function byFolder(files) {
  const groups = {}
  for (const f of files) {
    if (!/\.(json|pdf|jpe?g|png)$/i.test(f.name)) continue
    const folder = f.webkitRelativePath.split('/').slice(0, -1).join('/')
    ;(groups[folder] ||= []).push(f)
  }
  return Object.entries(groups).filter(([, fs]) => fs.some(f => f.name.endsWith('.json')))
}

export default function Batch() {
  const samples = useLoad(() => api('/samples'), [])
  const [picked, setPicked] = useState([])
  const [folders, setFolders] = useState([])
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(false)

  async function start() {
    const jobs = folders.length
      ? folders.map(([name, files]) => ({ name, fill: body => files.forEach(f => body.append('files', f)) }))
      : picked.map(name => ({ name, fill: body => body.append('sample', name) }))
    setBusy(true)
    setRows(jobs.map(j => ({ name: j.name, state: 'Waiting' })))
    // One at a time: free AI tiers are rate limited.
    for (const [i, job] of jobs.entries()) {
      const patch = change => setRows(r => r.map((row, k) => k === i ? { ...row, ...change } : row))
      const body = new FormData()
      job.fill(body)
      try {
        await runSubmission(body, ev => {
          if (ev.case_id) patch({ id: ev.case_id })
          if (ev.stage) patch({ state: ev.stage })
          if (ev.final) patch({ status: ev.status, state: 'Done' })
        })
      } catch (e) { patch({ state: e.message }) }
    }
    setBusy(false)
  }

  const toggle = name => setPicked(p => p.includes(name) ? p.filter(n => n !== name) : [...p, name])
  return (
    <>
      <Title title="Batch" sub="Run many submissions in one go." />
      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
        <section className="card space-y-3 self-start">
          <h2 className="h2">Samples</h2>
          <button className="btn-2" onClick={() => setPicked(samples.data.map(s => s.name))} disabled={!samples.data}>Select all</button>
          {samples.data?.map(s => (
            <label key={s.name} className="flex min-h-8 items-center gap-2 text-sm">
              <input type="checkbox" checked={picked.includes(s.name)} onChange={() => toggle(s.name)} />{s.name}
            </label>
          ))}
          <label className="block border-t border-slate-200 pt-3 text-sm font-medium">Or a folder with one subfolder per vendor (needs password)
            <input type="file" webkitdirectory="" className="mt-1 block w-full text-sm" onChange={e => setFolders(byFolder(e.target.files))} />
          </label>
          <button className="btn w-full" onClick={start} disabled={busy || (!picked.length && !folders.length)}>
            {busy ? 'Running…' : `Run ${folders.length || picked.length} submissions`}
          </button>
          <Problem error={samples.error} />
        </section>
        <section className="card overflow-x-auto self-start" aria-live="polite">
          <h2 className="h2">Progress</h2>
          <table className="w-full">
            <thead><tr>{['Submission', 'Stage', 'Result', 'Case'].map(h => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.name}>
                  <td className="td">{r.name}</td><td className="td">{r.state}</td>
                  <td className="td">{r.status && <Badge status={r.status} />}</td>
                  <td className="td">{r.id && <Link className="underline" to={`/cases/${r.id}`}>#{r.id}</Link>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="text-sm text-slate-500">Nothing run yet.</p>}
        </section>
      </div>
    </>
  )
}

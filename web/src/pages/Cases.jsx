import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { Badge, needsReview, Problem, Title, useLoad } from '../ui'

// Vendor names are untrusted: a leading = + - @ would run as a formula in a spreadsheet.
const cell = v => `"${String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`

function download(list) {
  const cols = ['id', 'vendor_name', 'country', 'status', 'machine_status', 'score', 'summary', 'created_at']
  const csv = [cols, ...list.map(c => cols.map(k => c[k]))].map(row => row.map(cell).join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  a.download = 'vendor-cases.csv'
  a.click()
  URL.revokeObjectURL(a.href)
}

export default function Cases() {
  const { data, error } = useLoad(() => api('/cases'), [])
  const [search, setSearch] = useState('')
  // The tab lives in the address, so Back and links from the dashboard open the right one.
  const [params, setParams] = useSearchParams()
  const queue = !params.get('status') && params.get('tab') !== 'all'
  const [status, setStatus] = useState(params.get('status') || '')
  const waiting = needsReview(data || [])
  let list = queue ? waiting : data || []
  list = list.filter(c => (!status || c.status === status) &&
    `${c.id} ${c.vendor_name} ${c.country} ${c.summary}`.toLowerCase().includes(search.toLowerCase()))
  return (
    <>
      <Title title="Cases" />
      <div className="mb-3 flex w-fit gap-1 rounded-xl bg-slate-200/70 p-1">
        {[[true, `Needs review (${waiting.length})`, {}], [false, `All cases (${data?.length || 0})`, { tab: 'all' }]].map(([mine, name, to]) => (
          <button key={name} className={`cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold ${queue === mine ? 'bg-white shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
            aria-pressed={queue === mine} onClick={() => { setStatus(''); setParams(to) }}>{name}</button>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap gap-3">
        <input className="input max-w-xs" placeholder="Search vendor, rule, country" aria-label="Search" value={search} onChange={e => setSearch(e.target.value)} />
        <select className="input max-w-48" aria-label="Status" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {(queue ? ['PENDING', 'REJECTED'] : ['APPROVED', 'PENDING', 'REJECTED', 'ERROR']).map(s => <option key={s}>{s}</option>)}
        </select>
        <button className="btn-2 ml-auto" disabled={!list.length} onClick={() => download(list)}>Export CSV</button>
      </div>
      <p className="mb-3 text-sm text-slate-600">{queue ? 'Waiting for a decision, highest risk first.' : 'Every run, newest first.'}</p>
      <Problem error={error} />
      <div className="card overflow-x-auto !p-0">
        <table className="w-full">
          <thead><tr>{['Case', 'Vendor', 'Country', 'Status', 'Risk', 'Rules fired', 'Created'].map(h => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>
            {list.map(c => (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="td"><Link className="font-semibold text-blue-800 underline" to={`/cases/${c.id}`}>#{c.id}</Link></td>
                <td className="td">{c.vendor_name || 'Unknown'}{c.parent_case_id && <span className="block text-xs text-slate-500">resubmission of #{c.parent_case_id}</span>}</td>
                <td className="td">{c.country}</td>
                <td className="td"><Badge status={c.status} />{c.status !== c.machine_status && <span className="block text-xs text-slate-500">was {c.machine_status}</span>}</td>
                <td className="td font-semibold tabular-nums">{c.score}</td>
                <td className="td whitespace-nowrap">{c.summary}</td>
                <td className="td whitespace-nowrap text-slate-500">{new Date(c.created_at).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && !list.length && <p className="p-5 text-sm text-slate-500">{queue ? 'Nothing is waiting for review.' : 'No cases match.'}</p>}
      </div>
    </>
  )
}

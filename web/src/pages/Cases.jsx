import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { Badge, Problem, Title, useLoad } from '../ui'

export default function Cases({ queue }) {
  const { data, error } = useLoad(() => api('/cases'), [])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  let list = data || []
  // The queue holds what still needs a person, riskiest first.
  if (queue) list = list.filter(c => !c.reviewed && !list.some(k => k.parent_case_id === c.id) && ['PENDING', 'REJECTED'].includes(c.status))
    .sort((a, b) => b.score - a.score)
  list = list.filter(c => (!status || c.status === status) &&
    `${c.id} ${c.vendor_name} ${c.country} ${c.summary}`.toLowerCase().includes(search.toLowerCase()))
  return (
    <>
      <Title title={queue ? 'Review queue' : 'Cases'}
        sub={queue ? 'Pending and rejected cases nobody has looked at yet, highest risk first.' : 'Every run, newest first.'} />
      <div className="mb-3 flex flex-wrap gap-3">
        <input className="input max-w-xs" placeholder="Search vendor, rule, country" aria-label="Search" value={search} onChange={e => setSearch(e.target.value)} />
        <select className="input max-w-48" aria-label="Status" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {['APPROVED', 'PENDING', 'REJECTED', 'ERROR'].map(s => <option key={s}>{s}</option>)}
        </select>
      </div>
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
                <td className="td">{c.summary}</td>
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

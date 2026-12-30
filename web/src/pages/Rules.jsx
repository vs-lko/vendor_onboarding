import { api } from '../api'
import { Badge, Problem, Title, useLoad } from '../ui'

const MEANING = {
  APPROVED: 'No rule fired. The vendor is added to the vendors on file.',
  PENDING: 'The vendor can fix it. They get a message saying exactly what to send.',
  REJECTED: 'A fraud or risk signal. The vendor gets a neutral decline and a person gets the reasons.',
}

export default function Rules() {
  const { data, error } = useLoad(() => api('/rules'), [])
  return (
    <>
      <Title title="Rulebook" sub="AI reads the documents and drafts messages for the reviewer to edit. These rules, written in plain code, make every decision." />
      <Problem error={error} />
      <div className="mb-4 grid gap-4 md:grid-cols-3">
        {Object.entries(MEANING).map(([status, text]) => (
          <div key={status} className="card"><Badge status={status} /><p className="mt-3 text-sm">{text}</p></div>
        ))}
      </div>
      {data && (
        <>
          <div className="card overflow-x-auto !p-0">
            <table className="w-full">
              <thead><tr>{['Rule', 'What it catches', 'Outcome', 'Risk points'].map(h => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>
                {data.rules.map(r => (
                  <tr key={r.id}>
                    <td className="td whitespace-nowrap font-semibold">{r.id}</td>
                    <td className="td">{r.title}</td>
                    <td className="td">{r.outcome === 'INFO' ? 'Note only' : <Badge status={r.outcome} />}</td>
                    <td className="td tabular-nums">{r.weight}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-sm text-slate-600">
            Name matching: {data.name_exact}% or more is the same name, {data.name_near}% to {data.name_exact}% asks the vendor to confirm,
            below {data.name_near}% is rejected. Addresses must be at least {data.address}% alike.
            Risk points only order the review queue.
          </p>
        </>
      )}
    </>
  )
}

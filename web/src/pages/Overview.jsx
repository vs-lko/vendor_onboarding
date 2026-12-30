import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../api'
import { Badge, Icon, needsReview, Problem, STATUS, Title, useLoad } from '../ui'

const axis = { tick: { fontSize: 12, fill: '#52514e' }, tickLine: false, axisLine: { stroke: '#cbd5e1' } }
const COUNTRY = { IN: 'India', US: 'United States', GB: 'United Kingdom' }

const Tile = ({ name, value, note, to, icon, tint }) => {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-medium text-slate-500">{name}</div>
        <span className={`flex size-9 items-center justify-center rounded-xl ${tint}`}><Icon name={icon} size={18} /></span>
      </div>
      <div className="mt-2 text-3xl font-bold tracking-tight">{value}</div>
      <div className="mt-1 text-xs text-slate-500">{note}</div>
    </>
  )
  return to ? <Link to={to} className="card block transition hover:-translate-y-0.5 hover:border-indigo-400">{body}</Link> : <div className="card">{body}</div>
}

// Ranked list with a proportional bar: long labels stay readable and every value is printed.
const Ranked = ({ title, items }) => {
  const max = Math.max(1, ...items.map(i => i.value))
  return (
    <section className="card">
      <h2 className="h2">{title}</h2>
      {!items.length && <p className="text-sm text-slate-500">Nothing yet.</p>}
      <ul className="space-y-3">
        {items.map(i => (
          <li key={i.name}>
            <div className="mb-1 flex justify-between gap-3 text-sm"><span>{i.name}</span><b className="tabular-nums">{i.value}</b></div>
            <div className="h-2 rounded bg-slate-100"><div className="h-2 rounded bg-indigo-500" style={{ width: `${(100 * i.value) / max}%` }} /></div>
          </li>
        ))}
      </ul>
    </section>
  )
}

const CaseList = ({ title, cases, empty, more }) => (
  <section className="card">
    <div className="flex items-baseline justify-between"><h2 className="h2">{title}</h2>{more && <Link className="text-sm text-blue-800 underline" to={more}>View all</Link>}</div>
    {!cases.length && <p className="text-sm text-slate-500">{empty}</p>}
    <ul className="divide-y divide-slate-100">
      {cases.map(c => (
        <li key={c.id}>
          <Link to={`/cases/${c.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50">
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{c.vendor_name || 'Unknown vendor'}</span>
              <span className="block truncate text-xs text-slate-500">#{c.id} · risk {c.score} · {c.summary}</span>
            </span>
            <Badge status={c.status} />
          </Link>
        </li>
      ))}
    </ul>
  </section>
)

export default function Overview() {
  const { data, error } = useLoad(() => Promise.all([api('/analytics'), api('/cases')]), [])
  if (!data) return <><Title title="Dashboard" /><Problem error={error} />{!error && <p>Loading…</p>}</>
  const [a, cases] = data
  const s = a.statuses
  const queue = needsReview(cases)
  const share = n => (a.total ? Math.round((100 * n) / a.total) : 0)
  return (
    <>
      <Title title="Dashboard" sub={`Vendor checks at a glance.${a.demo ? ` ${a.demo} of ${a.total} cases are seeded demo data.` : ''}`} />
      <section className="mb-5 flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-gradient-to-r from-indigo-700 to-indigo-500 p-6 text-white shadow-lg shadow-indigo-500/20">
        <div>
          <div className="text-2xl font-bold">{queue.length ? `${queue.length} vendor${queue.length > 1 ? 's need' : ' needs'} your decision` : 'Nothing is waiting for you'}</div>
          <p className="mt-1 text-sm text-indigo-100">The AI reads the documents. Plain rules decide. You handle the exceptions.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          {queue.length > 0 && <Link className="btn-2 !border-transparent !bg-white !text-indigo-800" to="/cases">Review now</Link>}
          <Link className="btn !bg-slate-950 hover:!bg-slate-800" to="/run"><Icon name="upload" size={18} />New vendor</Link>
        </div>
      </section>
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Tile icon="inbox" tint="bg-indigo-50 text-indigo-700" name="Submissions" value={a.total} note="All runs" to="/cases?tab=all" />
        <Tile icon="check" tint="bg-emerald-50 text-emerald-700" name="Auto-approved" value={`${share(a.auto_approved)}%`} note={`${a.auto_approved} needed no person`} to="/cases?status=APPROVED" />
        <Tile icon="clock" tint="bg-amber-50 text-amber-700" name="Need your review" value={queue.length} note="Not yet looked at" to="/cases" />
        <Tile icon="stop" tint="bg-red-50 text-red-700" name="Rejected" value={s.REJECTED || 0} note="Stopped before payment" to="/cases?status=REJECTED" />
        <Tile icon="bolt" tint="bg-sky-50 text-sky-700" name="Hours saved" value={a.hours_saved} note={`Estimate: ${a.minutes_per_manual_review} min per auto-approval`} />
      </div>
      <section className="card mb-4">
        <h2 className="h2">Where submissions stand</h2>
        <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-slate-100">
          {['APPROVED', 'PENDING', 'REJECTED'].map(k => s[k] ? <div key={k} style={{ width: `${share(s[k])}%`, background: STATUS[k].color }} /> : null)}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {['APPROVED', 'PENDING', 'REJECTED'].map(k => (
            <li key={k} className="flex items-center gap-2">
              <span className="size-2.5 rounded-full" style={{ background: STATUS[k].color }} />
              {k[0] + k.slice(1).toLowerCase()} <b className="tabular-nums">{s[k] || 0}</b><span className="text-slate-500">{share(s[k] || 0)}%</span>
            </li>
          ))}
        </ul>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <CaseList title="Needs your attention" cases={queue.slice(0, 5)} empty="Nothing is waiting." more="/cases" />
        <CaseList title="Latest submissions" cases={cases.slice(0, 5)} empty="No runs yet." more="/cases?tab=all" />
        <section className="card lg:col-span-2">
          <h2 className="h2">Submissions per day by current status</h2>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={a.by_day}>
              <CartesianGrid vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="day" {...axis} />
              <YAxis allowDecimals={false} width={30} {...axis} />
              <Tooltip />
              <Legend formatter={v => <span className="text-slate-700">{v}</span>} />
              {['APPROVED', 'PENDING', 'REJECTED'].map(k =>
                <Bar key={k} dataKey={k} stackId="a" fill={STATUS[k].color} stroke="#fff" strokeWidth={2} maxBarSize={48} />)}
            </BarChart>
          </ResponsiveContainer>
        </section>
        <Ranked title="Why vendors get stopped" items={a.rules.map(r => ({ name: r.title, value: r.cases }))} />
        <div className="space-y-4">
          <Ranked title="Vendors by country" items={a.countries.map(c => ({ name: COUNTRY[c.country] || c.country, value: c.cases }))} />
          <section className="card">
            <h2 className="h2">Human review</h2>
            <p className="text-sm"><b className="text-2xl">{a.overridden}</b> of {a.reviewed} reviewed cases changed the machine decision.</p>
            <p className="mt-2 text-xs text-slate-500">A high override rate means a rule or threshold needs tuning.</p>
          </section>
        </div>
      </div>
    </>
  )
}

import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../api'
import { Problem, STATUS, Title, useLoad } from '../ui'

const BLUE = '#2a78d6'
const axis = { tick: { fontSize: 12, fill: '#52514e' }, tickLine: false, axisLine: { stroke: '#cbd5e1' } }

const Tile = ({ name, value, note }) => (
  <div className="card">
    <div className="text-sm text-slate-500">{name}</div>
    <div className="mt-1 text-3xl font-bold">{value}</div>
    {note && <div className="mt-1 text-xs text-slate-500">{note}</div>}
  </div>
)

// Single-series horizontal bars: one hue, value shown at the end, tooltip on hover.
const Bars = ({ title, data, x, y, unit }) => (
  <section className="card">
    <h2 className="h2">{title}</h2>
    <ResponsiveContainer width="100%" height={Math.max(120, data.length * 34 + 30)}>
      <BarChart data={data} layout="vertical" margin={{ left: 10, right: 40 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey={y} width={130} {...axis} />
        <Tooltip formatter={(v, _, p) => [`${v} ${unit}`, p.payload.title || p.payload[y]]} />
        <Bar dataKey={x} fill={BLUE} radius={[0, 4, 4, 0]} barSize={18} label={{ position: 'right', fontSize: 12 }} />
      </BarChart>
    </ResponsiveContainer>
  </section>
)

export default function Overview() {
  const { data, error } = useLoad(() => api('/analytics'), [])
  if (!data) return <><Title title="Overview" /><Problem error={error} />{!error && <p>Loading…</p>}</>
  const s = data.statuses
  return (
    <>
      <Title title="Overview" sub="Every number is computed from the logged runs.">
        <Link className="btn" to="/run">Run a submission</Link>
      </Title>
      {data.demo > 0 && <p className="mb-4 text-sm text-slate-600">{data.demo} of {data.total} cases are seeded demo data.</p>}
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Tile name="Total cases" value={data.total} />
        <Tile name="Approved" value={s.APPROVED || 0} />
        <Tile name="Waiting (pending)" value={s.PENDING || 0} />
        <Tile name="Rejected" value={s.REJECTED || 0} />
        <Tile name="Hours saved" value={data.hours_saved}
          note={`Estimate: ${data.auto_approved} auto-approved × ${data.minutes_per_manual_review} min manual review`} />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="card xl:col-span-2">
          <h2 className="h2">Cases per day by current status</h2>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={data.by_day}>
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
        <Bars title="Cases by rule fired" data={data.rules} x="cases" y="rule" unit="cases" />
        <Bars title="Cases by country" data={data.countries} x="cases" y="country" unit="cases" />
        <Bars title="Average seconds per stage" data={data.stages} x="seconds" y="stage" unit="s" />
        <section className="card">
          <h2 className="h2">Human review</h2>
          <p className="text-3xl font-bold">{data.overridden} <span className="text-base font-normal text-slate-500">of {data.reviewed} reviewed cases changed the machine decision</span></p>
          <p className="mt-3 text-sm text-slate-600">A high override rate means a rule or threshold needs tuning.</p>
        </section>
      </div>
    </>
  )
}

import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { Logo, Problem } from '../ui'
import VendorForm from '../VendorForm'

const NEEDED = [
  ['Tax certificate', 'GST, EIN or VAT registration'],
  ['Bank proof', 'Bank letter or cancelled cheque, under 6 months old'],
  ['Company registration', 'Certificate of incorporation'],
]

export default function Vendor() {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function send(body) {
    setBusy(true); setError('')
    try {
      const { token } = await api('/apply', { method: 'POST', body })
      navigate(`/portal/${token}`)
    } catch (e) { setError(e.message); setBusy(false) }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-5 p-4 md:p-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-3 text-2xl font-bold"><Logo />Vendor onboarding</h1>
        <Link className="text-sm text-indigo-700 underline" to="/">Back to start</Link>
      </header>
      <section className="card">
        <h2 className="h2">Have these three ready</h2>
        <ul className="grid gap-3 sm:grid-cols-3">
          {NEEDED.map(([name, hint]) => <li key={name} className="rounded-xl bg-slate-50 p-3 text-sm"><b className="block">{name}</b><span className="text-slate-600">{hint}</span></li>)}
        </ul>
      </section>
      <VendorForm busy={busy} onSubmit={send} submitLabel="Submit" />
      {busy && <p role="status" className="animate-pulse text-sm text-indigo-700">Checking your documents. This can take up to a minute.</p>}
      <Problem error={error} />
      <p className="text-xs text-slate-500">Demo system. Upload test data only.</p>
    </main>
  )
}

import { useState } from 'react'
import { label } from './ui'

const FIELDS = ['legal_name', 'country', 'tax_id', 'registration_number', 'address', 'contact_email',
  'bank_account_holder', 'bank_account_number', 'bank_code']
const DOCS = ['tax_certificate', 'bank_proof', 'company_registration']
const HINTS = { tax_id: 'GSTIN, PAN, EIN or VAT number', bank_code: 'IFSC, routing number or sort code' }
const EMPTY = { ...Object.fromEntries(FIELDS.map(f => [f, ''])), country: 'IN' }

export default function VendorForm({ samples, busy, onSubmit }) {
  const [values, setValues] = useState(EMPTY)
  const [files, setFiles] = useState({})
  const [error, setError] = useState('')

  // Start from a sample, then change any field to see which rule catches it.
  async function prefill(name) {
    if (!name) return
    try {
      const { documents, ...form } = await (await fetch(`/api/samples/${name}`)).json()
      const loaded = await Promise.all(documents.map(async slot => {
        const blob = await (await fetch(`/api/samples/${name}/${slot}`)).blob()
        return [slot, new File([blob], `${slot}.pdf`, { type: 'application/pdf' })]
      }))
      setValues(form); setFiles(Object.fromEntries(loaded)); setError('')
    } catch { setError('Could not load that example.') }
  }

  function submit(e) {
    e.preventDefault()
    const chosen = DOCS.filter(slot => files[slot])
    const submission = { ...values, documents: Object.fromEntries(chosen.map(slot => [slot, `${slot}.${files[slot].name.split('.').pop()}`])) }
    const body = new FormData()
    body.append('files', new File([JSON.stringify(submission)], 'submission.json'))
    chosen.forEach(slot => body.append('files', files[slot], submission.documents[slot]))
    onSubmit(body)
  }

  return (
    <form className="space-y-3" onSubmit={submit}>
      <label className="block text-sm font-medium">Fill from an example (optional)
        <select className="input mt-1" defaultValue="" onChange={e => prefill(e.target.value)}>
          <option value="">Choose…</option>
          {samples.map(s => <option key={s.name}>{s.name}</option>)}
        </select>
      </label>
      {FIELDS.map(f => (
        <label key={f} className="block text-sm font-medium">{label(f)}
          {f === 'country'
            ? <select className="input mt-1" value={values[f]} onChange={e => setValues({ ...values, [f]: e.target.value })}>
                <option value="IN">India</option><option value="US">United States</option><option value="GB">United Kingdom</option>
              </select>
            : <input className="input mt-1" placeholder={HINTS[f]} maxLength={300} value={values[f] || ''} onChange={e => setValues({ ...values, [f]: e.target.value })} />}
        </label>
      ))}
      {DOCS.map(slot => (
        <label key={slot} className="block cursor-pointer rounded-lg border border-dashed border-slate-300 p-3 text-sm font-medium hover:bg-slate-50"
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); setFiles({ ...files, [slot]: e.dataTransfer.files[0] }) }}>
          {label(slot)}
          <span className={`block text-xs font-normal ${files[slot] ? 'text-green-800' : 'text-slate-500'}`}>
            {files[slot] ? `✓ ${files[slot].name}` : 'Drop a PDF or photo here, or click to choose'}
          </span>
          <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="sr-only" onChange={e => setFiles({ ...files, [slot]: e.target.files[0] })} />
        </label>
      ))}
      <p className="text-xs text-slate-500">Submitting a form needs the reviewer password (sidebar). Leave something out to see how it is handled.</p>
      <a className="block text-sm text-blue-800 underline" href="/test-vendor.zip" download>Download a test vendor (documents and values to type)</a>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <button className="btn w-full" disabled={busy}>{busy ? 'Running…' : 'Check this vendor'}</button>
    </form>
  )
}

import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { Icon, label, Problem } from './ui'

const DOCS = ['tax_certificate', 'bank_proof', 'company_registration']
const DOC_HINTS = { tax_certificate: 'GST, EIN or VAT certificate', bank_proof: 'Bank letter or cancelled cheque', company_registration: 'Certificate of incorporation' }
const GROUPS = [
  ['Company', ['legal_name', 'country', 'tax_id', 'registration_number', 'address']],
  ['Bank account', ['bank_account_holder', 'bank_account_number', 'bank_code']],
  ['Contact', ['contact_email']],
]
const FIELDS = GROUPS.flatMap(g => g[1])
const HINTS = { tax_id: 'GSTIN, PAN, EIN or VAT number', bank_code: 'IFSC, routing number or sort code', contact_email: 'Not on the documents, so type it here' }
const EMPTY = { ...Object.fromEntries(FIELDS.map(f => [f, ''])), country: 'IN' }
// When two documents show the same value, the earlier one wins.
const PRIORITY = ['bank_proof', 'company_registration', 'tax_certificate']

let nextId = 0

// `samples` is only passed on the reviewer side.
export default function VendorForm({ samples, busy, onSubmit, submitLabel = 'Check this vendor' }) {
  const [items, setItems] = useState([]) // {id, file, status: reading|done|error, slot, fields, error}
  const [typed, setTyped] = useState({})
  const [checks, setChecks] = useState({})
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)
  const picker = useRef(null)

  const auto = {}, source = {}
  for (const item of [...items].sort((a, b) => PRIORITY.indexOf(a.slot) - PRIORITY.indexOf(b.slot))) {
    for (const [field, value] of Object.entries(item.fields || {})) { auto[field] = value; source[field] = item.slot }
  }
  const values = { ...EMPTY, ...auto, ...typed }
  const reading = items.some(i => i.status === 'reading')
  const patch = (id, change) => setItems(list => list.map(i => i.id === id ? { ...i, ...change } : i))

  async function read(item) {
    patch(item.id, { status: 'reading', error: '' })
    const body = new FormData()
    body.append('file', item.file)
    try {
      const { slot, fields } = await api('/read', { method: 'POST', body })
      setItems(list => list.map(i => i.id !== item.id ? i
        // a second document of the same type is left for the person to sort out
        : { ...i, status: 'done', fields, slot: list.some(o => o.id !== i.id && o.slot === slot) ? null : slot }))
    } catch (e) { patch(item.id, { status: 'error', error: e.message }) }
  }

  function add(files) {
    const fresh = [...files].slice(0, DOCS.length - items.length).map(file => ({ id: ++nextId, file, status: 'reading', slot: null }))
    setError(files.length > fresh.length ? 'Three documents at most: tax certificate, bank proof and company registration.' : '')
    setItems(list => [...list, ...fresh])
    fresh.forEach(read)
  }

  // Start from a sample, then change any field to see which rule catches it.
  async function prefill(name) {
    if (!name) return
    try {
      const { documents, ...form } = await (await fetch(`/api/samples/${name}`)).json()
      const loaded = await Promise.all(documents.map(async slot => {
        const blob = await (await fetch(`/api/samples/${name}/${slot}`)).blob()
        return { id: ++nextId, status: 'done', slot, file: new File([blob], `${slot}.pdf`, { type: 'application/pdf' }) }
      }))
      setTyped(form); setItems(loaded); setError('')
    } catch { setError('Could not load that example.') }
  }

  const checked = JSON.stringify(values)
  useEffect(() => {
    let current = true
    const timer = setTimeout(() => api('/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: checked })
      .then(found => current && setChecks(found)).catch(() => {}), 400)
    return () => { current = false; clearTimeout(timer) }
  }, [checked])

  function submit(e) {
    e.preventDefault()
    const chosen = items.filter(i => i.slot)
    const name = i => `${i.slot}.${i.file.name.split('.').pop()}`
    const body = new FormData()
    body.append('files', new File([JSON.stringify({ ...values, documents: Object.fromEntries(chosen.map(i => [i.slot, name(i)])) })], 'submission.json'))
    chosen.forEach(i => body.append('files', i.file, name(i)))
    onSubmit(body)
  }

  const missing = DOCS.filter(slot => !items.some(i => i.slot === slot))
  const filled = FIELDS.filter(f => String(values[f]).trim()).length

  return (
    <form className="space-y-5" onSubmit={submit}>
      <section className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="step"><span>1</span>Drop the documents</h2>
          <div className="flex flex-wrap gap-2">
            {items.length > 0 && <button type="button" className="btn-2" onClick={() => { setItems([]); setTyped({}); setError('') }}>Start over</button>}
            {samples && <select className="input !w-auto" value="" aria-label="Fill from an example" onChange={e => prefill(e.target.value)}>
              <option value="">Or fill from an example…</option>
              {samples.map(s => <option key={s.name}>{s.name}</option>)}
            </select>}
          </div>
        </div>
        <button type="button" onClick={() => picker.current.click()}
          className={`drop ${over ? 'drop-over' : ''}`}
          onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
          onDrop={e => { e.preventDefault(); setOver(false); add(e.dataTransfer.files) }}>
          <span className="flex size-12 items-center justify-center rounded-full bg-indigo-100 text-indigo-700"><Icon name="upload" size={24} /></span>
          <span className="text-base font-semibold">Drop all three files here, or click to choose</span>
          <span className="text-sm text-slate-500">PDF, JPG or PNG. We work out which is which and fill the form for you.</span>
        </button>
        <input ref={picker} type="file" multiple accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={e => { add(e.target.files); e.target.value = '' }} />

        <ul className="mt-4 grid gap-3 md:grid-cols-3" aria-live="polite">
          {items.map(item => (
            <li key={item.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-center gap-2">
                <Icon name="file" size={18} className="shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold" title={item.file.name}>{item.file.name}</span>
                <button type="button" className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-900" aria-label={`Remove ${item.file.name}`}
                  onClick={() => setItems(list => list.filter(i => i.id !== item.id))}><Icon name="x" size={16} /></button>
              </div>
              {item.status === 'reading'
                ? <p className="mt-3 animate-pulse text-sm text-indigo-700">Reading the document…</p>
                : <>
                  <select className="input mt-2" value={item.slot || ''} aria-label={`Document type of ${item.file.name}`}
                    onChange={e => patch(item.id, { slot: e.target.value || null })}>
                    <option value="">Not recognised: choose a type</option>
                    {DOCS.map(d => <option key={d} value={d} disabled={items.some(o => o.id !== item.id && o.slot === d)}>{label(d)}</option>)}
                  </select>
                  {item.error && <p className="mt-2 text-xs text-red-800">{item.error} <button type="button" className="cursor-pointer underline" onClick={() => read(item)}>Try again</button></p>}
                  {!item.error && !item.slot && <p className="mt-2 text-xs text-amber-800">This does not look like one of the three documents.</p>}
                </>}
            </li>
          ))}
          {missing.slice(0, DOCS.length - items.length).map(slot => (
            <li key={slot} className="rounded-xl border border-dashed border-slate-300 p-3 text-sm text-slate-500">
              <span className="block font-semibold">{label(slot)}</span><span className="text-xs">{DOC_HINTS[slot]}</span>
            </li>
          ))}
        </ul>
        <a className="mt-3 inline-block text-sm font-medium text-indigo-700 underline" href="/test-vendor.zip" download>No documents handy? Download a test vendor</a>
        <Problem error={error} />
      </section>

      <section className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="step"><span>2</span>Check the details</h2>
          <span className="text-sm text-slate-500">{filled} of {FIELDS.length} filled</span>
        </div>
        {GROUPS.map(([title, fields]) => (
          <fieldset key={title} className="mb-5">
            <legend className="h2">{title}</legend>
            <div className="grid gap-4 md:grid-cols-2">
              {fields.map(f => {
                const fromDoc = source[f] && !(f in typed)
                return (
                  <label key={f} className={`block text-sm font-medium ${f === 'address' ? 'md:col-span-2' : ''}`}>
                    <span className="flex items-center justify-between gap-2">{label(f)}
                      {fromDoc && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-normal text-indigo-800">from {label(source[f]).toLowerCase()}</span>}
                    </span>
                    {f === 'country'
                      ? <select className="input mt-1" value={values[f]} onChange={e => setTyped({ ...typed, [f]: e.target.value })}>
                          <option value="IN">India</option><option value="US">United States</option><option value="GB">United Kingdom</option>
                        </select>
                      : <input className={`input mt-1 ${checks[f] ? '!border-red-500' : ''}`} placeholder={HINTS[f]} maxLength={300} aria-invalid={!!checks[f]}
                          value={values[f] || ''} onChange={e => setTyped({ ...typed, [f]: e.target.value })} />}
                    {checks[f] && <span className="mt-1 block text-xs font-normal text-red-800">{checks[f]}</span>}
                  </label>
                )
              })}
            </div>
          </fieldset>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
          <p className="text-sm text-slate-500">
            {missing.length ? `Still to add: ${missing.map(m => label(m).toLowerCase()).join(', ')}.` : 'All three documents are in.'}
          </p>
          <button className="btn !px-8" disabled={busy || reading}>{busy ? 'Checking…' : reading ? 'Reading documents…' : submitLabel}</button>
        </div>
      </section>
    </form>
  )
}

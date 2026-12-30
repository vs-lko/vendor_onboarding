import { Link } from 'react-router-dom'
import { Icon, Logo } from '../ui'

const Choice = ({ to, icon, title, text, action }) => (
  <Link to={to} className="card group flex flex-col gap-3 !p-8 transition hover:-translate-y-1 hover:border-indigo-400">
    <span className="flex size-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700"><Icon name={icon} size={28} /></span>
    <span className="text-xl font-bold">{title}</span>
    <span className="flex-1 text-sm text-slate-600">{text}</span>
    <span className="text-sm font-semibold text-indigo-700">{action} <span aria-hidden="true">→</span></span>
  </Link>
)

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center p-5">
      <div className="mb-8 text-center">
        <div className="mb-4 flex justify-center"><Logo size={72} /></div>
        <h1 className="text-3xl font-bold tracking-tight">Vendor Desk</h1>
        <p className="mt-2 text-slate-600">Onboard a vendor in minutes. The AI reads the documents, plain rules decide.</p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Choice to="/vendor" icon="upload" title="I am a vendor" text="Send your three documents. The form fills itself." action="Start onboarding" />
        <Choice to="/login" icon="inbox" title="I am a reviewer" text="See submissions, check the evidence and decide." action="Open the dashboard" />
      </div>
      <p className="mt-8 text-center text-xs text-slate-500">Demo system. Upload test data only: documents are read by third-party AI services.</p>
    </main>
  )
}

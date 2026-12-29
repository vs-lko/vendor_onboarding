import React, { useState } from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter, NavLink, Outlet, Route, Routes } from 'react-router-dom'
import './index.css'
import { password } from './api'
import Overview from './pages/Overview'
import NewRun from './pages/NewRun'
import Cases from './pages/Cases'
import CaseDetail from './pages/CaseDetail'
import Batch from './pages/Batch'
import Portal from './pages/Portal'
import Rules from './pages/Rules'

// [path, label, icon path]
const NAV = [
  ['/', 'Dashboard', 'M3 12h7V3H3zM14 21h7v-9h-7zM14 8h7V3h-7zM3 21h7v-5H3z'],
  ['/run', 'New vendor', 'M12 5v14M5 12h14'],
  ['/cases', 'Cases', 'M4 6h16M4 12h16M4 18h16'],
  ['/queue', 'Review queue', 'M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z'],
  ['/batch', 'Batch', 'M4 4h12v12H4zM8 20h12V8'],
  ['/rules', 'Rulebook', 'M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM9 9h6M9 13h6'],
]

function Shell() {
  const [pw, setPw] = useState(password.get())
  return (
    <div className="md:flex md:min-h-screen">
      <aside className="flex shrink-0 flex-col gap-1 bg-slate-900 p-4 text-slate-100 md:w-60 print:hidden">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-lg bg-blue-600 font-bold" aria-hidden="true">V</span>
          <div className="leading-tight"><div className="font-bold">Vendor Desk</div><div className="text-xs text-slate-400">Onboarding and checks</div></div>
        </div>
        <nav className="flex flex-wrap gap-1 md:flex-col">
          {NAV.map(([to, name, icon]) => (
            <NavLink key={to} to={to} end={to === '/'}
              className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${isActive ? 'bg-blue-700' : 'text-slate-300 hover:bg-slate-800'}`}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
              {name}
            </NavLink>
          ))}
        </nav>
        <label className="mt-4 text-xs text-slate-300 md:mt-auto">
          Reviewer password
          <input type="password" className="input mt-1 text-slate-900" value={pw}
            onChange={e => { setPw(e.target.value); password.set(e.target.value) }} />
        </label>
        <p className="mt-2 text-xs text-slate-400">Demo system. Upload test data only: documents are read by third-party AI services.</p>
      </aside>
      <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 p-4 md:p-8"><Outlet /></main>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HashRouter>
      <Routes>
        <Route path="/portal/:token" element={<Portal />} />
        <Route element={<Shell />}>
          <Route path="/" element={<Overview />} />
          <Route path="/run" element={<NewRun />} />
          <Route path="/cases" element={<Cases key="all" />} />
          <Route path="/queue" element={<Cases key="queue" queue />} />
          <Route path="/cases/:id" element={<CaseDetail />} />
          <Route path="/batch" element={<Batch />} />
          <Route path="/rules" element={<Rules />} />
        </Route>
      </Routes>
    </HashRouter>
  </React.StrictMode>,
)

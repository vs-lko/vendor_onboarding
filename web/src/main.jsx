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

const NAV = [['/', 'Overview'], ['/run', 'New run'], ['/cases', 'Cases'], ['/queue', 'Review queue'], ['/batch', 'Batch']]

function Shell() {
  const [pw, setPw] = useState(password.get())
  return (
    <div className="md:flex md:min-h-screen">
      <aside className="flex shrink-0 flex-col gap-1 bg-slate-900 p-4 text-slate-100 md:w-56">
        <div className="mb-4 text-lg font-bold">Vendor Onboarding Desk</div>
        <nav className="flex flex-wrap gap-1 md:flex-col">
          {NAV.map(([to, name]) => (
            <NavLink key={to} to={to} end={to === '/'}
              className={({ isActive }) => `rounded-lg px-3 py-2.5 text-sm font-medium ${isActive ? 'bg-blue-700' : 'hover:bg-slate-800'}`}>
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
      <main className="min-w-0 flex-1 p-4 md:p-8"><Outlet /></main>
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
        </Route>
      </Routes>
    </HashRouter>
  </React.StrictMode>,
)

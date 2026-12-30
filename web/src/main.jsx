import React, { useEffect, useState } from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import './index.css'
import { api, password } from './api'
import { Icon, Logo, needsReview } from './ui'
import Overview from './pages/Overview'
import NewRun from './pages/NewRun'
import Cases from './pages/Cases'
import CaseDetail from './pages/CaseDetail'
import Batch from './pages/Batch'
import Portal from './pages/Portal'
import Rules from './pages/Rules'
import Home from './pages/Home'
import Login from './pages/Login'
import Vendor from './pages/Vendor'

// [path, label, icon path]
const NAV = [
  ['/dashboard', 'Dashboard', 'M3 12h7V3H3zM14 21h7v-9h-7zM14 8h7V3h-7zM3 21h7v-5H3z'],
  ['/run', 'New vendor', 'M12 5v14M5 12h14'],
  ['/cases', 'Cases', 'M4 6h16M4 12h16M4 18h16'],
  ['/batch', 'Batch', 'M4 4h12v12H4zM8 20h12V8'],
  ['/rules', 'Rulebook', 'M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM9 9h6M9 13h6'],
]

function Shell() {
  const [waiting, setWaiting] = useState(0)
  const { pathname } = useLocation()
  useEffect(() => { api('/cases').then(list => setWaiting(needsReview(list).length)).catch(() => {}) }, [pathname])
  return (
    <div className="relative md:flex md:min-h-screen">
      {/* top-right corner of the screen: over the dark header on a phone, over the page on a desktop */}
      <button className="absolute right-4 top-5 z-10 flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-indigo-400 hover:text-indigo-700 md:right-8 md:top-6 print:hidden"
        onClick={() => { password.set(''); window.location.hash = '#/' }}>
        <Icon name="home" size={16} />{password.get() ? 'Sign out' : 'Start page'}
      </button>
      <aside className="flex shrink-0 flex-col gap-1 bg-gradient-to-b from-slate-950 to-indigo-950 p-4 text-slate-100 md:sticky md:top-0 md:h-screen md:w-60 print:hidden">
        <div className="mb-6 flex items-center gap-3">
          <Logo />
          <div className="leading-tight"><div className="font-bold">Vendor Desk</div><div className="text-xs text-slate-400">Onboarding and checks</div></div>
        </div>
        <nav className="flex flex-wrap gap-1 md:flex-col">
          {NAV.map(([to, name, icon]) => (
            <NavLink key={to} to={to} end={to === '/dashboard'}
              className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${isActive ? 'bg-white/15 text-white' : 'text-slate-300 hover:bg-white/5'}`}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
              {name}
              {to === '/cases' && waiting > 0 && <span className="ml-auto rounded-full bg-amber-400 px-2 text-xs font-bold text-slate-900" title={`${waiting} need review`}>{waiting}</span>}
            </NavLink>
          ))}
        </nav>
        <p className="mt-4 text-xs text-slate-400 md:mt-auto">Demo system. Upload test data only: documents are read by third-party AI services.</p>
      </aside>
      <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 p-4 md:p-8 md:pt-24"><Outlet /></main>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HashRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/vendor" element={<Vendor />} />
        <Route path="/login" element={<Login />} />
        <Route path="/portal/:token" element={<Portal />} />
        <Route element={<Shell />}>
          <Route path="/dashboard" element={<Overview />} />
          <Route path="/run" element={<NewRun />} />
          <Route path="/cases" element={<Cases />} />
          <Route path="/cases/:id" element={<CaseDetail />} />
          <Route path="/batch" element={<Batch />} />
          <Route path="/rules" element={<Rules />} />
        </Route>
      </Routes>
    </HashRouter>
  </React.StrictMode>,
)

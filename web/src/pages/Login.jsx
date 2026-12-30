import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, password } from '../api'
import { Logo, Problem } from '../ui'

export default function Login() {
  const navigate = useNavigate()
  const [value, setValue] = useState('')
  const [error, setError] = useState('')

  // With the lock off (or already signed in) there is nothing to ask for.
  useEffect(() => { api('/login').then(() => navigate('/dashboard', { replace: true })).catch(() => {}) }, [navigate])

  async function send(e) {
    e.preventDefault()
    password.set(value.trim())
    try {
      await api('/login')
      navigate('/dashboard')
    } catch (err) { password.set(''); setError(err.message) }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-5">
      <form className="card space-y-4 !p-8" onSubmit={send}>
        <div className="flex justify-center"><Logo size={56} /></div>
        <h1 className="text-center text-xl font-bold">Reviewer sign in</h1>
        <label className="block text-sm font-medium">Password
          <input type="password" className="input mt-1" autoFocus value={value} onChange={e => setValue(e.target.value)} />
        </label>
        <button className="btn w-full" disabled={!value.trim()}>Sign in</button>
        <Problem error={error} />
      </form>
      <Link className="mt-5 text-center text-sm text-indigo-700 underline" to="/">Back to start</Link>
    </main>
  )
}

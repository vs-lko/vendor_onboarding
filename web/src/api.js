export const password = {
  get: () => sessionStorage.getItem('pw') || '',
  set: v => sessionStorage.setItem('pw', v),
}

export async function api(path, options = {}) {
  const res = await fetch('/api' + path, {
    ...options,
    headers: { 'x-review-password': password.get(), ...options.headers },
  })
  if (res.status === 401 && path !== '/login') window.location.hash = '#/login'
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(typeof body.detail === 'string' ? body.detail : `Request failed (${res.status})`)
  }
  return options.stream ? res : res.json()
}

// The run endpoint streams one JSON event per line.
export async function runSubmission(formData, onEvent) {
  const res = await api('/runs', { method: 'POST', body: formData, stream: true })
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) return
    const lines = (buffer + value).split('\n')
    buffer = lines.pop()
    for (const line of lines) await onEvent(JSON.parse(line))
  }
}

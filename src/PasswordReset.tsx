import { useState, type FormEvent } from 'react'
import { Button } from './ui'
import './accounts.css'

export default function PasswordReset({ token, csrf, api }: {
  token: string; csrf: string; api: (path: string, body?: unknown) => Promise<unknown>
}) {
  const [busy, setBusy] = useState(false)
  const [complete, setComplete] = useState(false)
  const [error, setError] = useState('')
  const signIn = () => { history.replaceState(null, '', location.pathname + location.search); location.reload() }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const password = data.get('password')
    if (password !== data.get('confirm')) { setError('The passwords do not match.'); return }
    setBusy(true)
    setError('')
    try {
      await api('/auth/password-reset', { token, password })
      history.replaceState(null, '', location.pathname + location.search)
      setComplete(true)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return <section className="online-card account-entry" aria-label="Password reset">
    <h1>Reset your password</h1>
    {error && <p role="alert">{error}</p>}
    {complete ? <p role="status">Password changed. Sign in with your new password.</p> :
      <form aria-label="Set a new password" onSubmit={submit}>
        <label>New password (12+ characters)<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label>
        <label>Confirm new password<input name="confirm" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label>
        <Button type="submit" disabled={!csrf || busy}>Set new password</Button>
      </form>}
    <Button onClick={signIn} disabled={busy}>{complete ? 'Continue to sign in' : 'Back to sign in'}</Button>
  </section>
}

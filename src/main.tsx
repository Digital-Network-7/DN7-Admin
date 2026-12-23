import { Brand } from './brand'
import { createRoot } from 'react-dom/client'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, Languages, LockKeyhole, RefreshCw } from 'lucide-react'
import { api, HttpError, type Session } from './api'
import { chinese, english, errorLabel, type Text } from './text'
import { Dashboard } from './dashboard'
import './style.css'
import './light.css'

const changes = new BroadcastChannel('dn7-operator-session')
type Auth =
  { mode: 'loading' } | { mode: 'login'; error?: unknown } | { mode: 'active'; session: Session }

function Login({
  t,
  language,
  onLogin,
  initialError,
}: {
  t: Text
  language: React.ReactNode
  onLogin: (s: Session) => void
  initialError?: unknown
}) {
  const [error, setError] = useState(initialError)
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const username = String(fields.get('username') ?? '')
    const password = String(fields.get('password') ?? '')
    const secret = form.elements.namedItem('password') as HTMLInputElement
    secret.value = ''
    setError(undefined)
    setBusy(true)
    try {
      const session = await api.login(username, password)
      changes.postMessage('invalidate')
      onLogin(session)
    } catch (err) {
      setError(err)
      secret.focus()
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="login">
      <div className="language">{language}</div>
      <section className="signin">
        <Brand />
        <div className="login-mark">
          <LockKeyhole size={24} />
        </div>
        <h1>{t('Operator sign in', '管理员登录')}</h1>
        <p>{t('Use your dedicated DN7 operator account.', '请使用专用的 DN7 管理员账户。')}</p>
        <form onSubmit={submit}>
          <label>
            {t('Operator name', '管理员名称')}
            <input
              required
              name="username"
              type="text"
              autoComplete="username"
              spellCheck={false}
              autoCapitalize="none"
              minLength={3}
              maxLength={32}
              disabled={busy}
            />
          </label>
          <label>
            {t('Password', '密码')}
            <input
              required
              name="password"
              type="password"
              autoComplete="current-password"
              maxLength={128}
              disabled={busy}
            />
          </label>
          {error !== undefined && (
            <p role="alert">{errorLabel(t, error, error !== initialError)}</p>
          )}
          <button className="primary" disabled={busy}>
            {busy ? t('Signing in…', '正在登录…') : t('Sign in', '登录')}
            <ArrowRight size={17} />
          </button>
        </form>
      </section>
    </main>
  )
}

function App() {
  const [zh, setZh] = useState(() => navigator.language.toLowerCase().startsWith('zh'))
  const [auth, setAuth] = useState<Auth>({ mode: 'loading' })
  const t = zh ? chinese : english
  const leave = useCallback((error?: unknown) => setAuth({ mode: 'login', error }), [])
  useEffect(() => {
    document.documentElement.lang = zh ? 'zh-CN' : 'en'
  }, [zh])
  useEffect(() => {
    const controller = new AbortController()
    const invalidate = () => {
      controller.abort()
      leave()
    }
    changes.addEventListener('message', invalidate)
    api
      .me(controller.signal)
      .then((session) => {
        if (!controller.signal.aborted) setAuth({ mode: 'active', session })
      })
      .catch((err) => {
        if (!controller.signal.aborted)
          leave(err instanceof HttpError && err.status === 401 ? undefined : err)
      })
    return () => {
      controller.abort()
      changes.removeEventListener('message', invalidate)
    }
  }, [leave])
  const language = (
    <button type="button" className="quiet" onClick={() => setZh(!zh)}>
      <Languages size={17} />
      {t('简体中文', 'English')}
    </button>
  )
  if (auth.mode === 'loading')
    return (
      <main className="boot" role="status">
        <RefreshCw size={18} />
        {t('Checking session…', '正在检查登录…')}
      </main>
    )
  if (auth.mode === 'login')
    return (
      <Login
        t={t}
        language={language}
        initialError={auth.error}
        onLogin={(session) => setAuth({ mode: 'active', session })}
      />
    )
  return (
    <Dashboard
      t={t}
      language={language}
      session={auth.session}
      leave={leave}
      signedOut={() => changes.postMessage('invalidate')}
    />
  )
}

createRoot(document.getElementById('root')!).render(<App />)

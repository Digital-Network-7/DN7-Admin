import { useCallback, useEffect, useState, type ReactNode } from 'react'
import {
  Activity,
  RadioTower,
  Network,
  Gauge,
  Users,
  ShieldCheck,
  ScrollText,
  LogOut,
  RefreshCw,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react'
import { api, views, HttpError, type Session, type Snapshot, type View } from './api'
import { type Text, roleName, title, errorLabel } from './text'
import { Brand } from './brand'
import { Summary } from './overview'
import { Placements } from './placements'
import { Networks } from './networks'
import { Records, Change, type Target } from './records'
import type { DecisionResult } from './decision'

import { NodeBudget } from './budget/NodeBudget'
import { budgetError } from './budget/labels'

const icons = {
  overview: Activity,
  placements: RadioTower,
  networks: Network,
  budget: Gauge,
  accounts: Users,
  operators: ShieldCheck,
  audit: ScrollText,
}
type Navigation = { view: View; history: (string | null)[] }
const initial: Navigation = { view: 'overview', history: [null] }

export function Dashboard({
  session,
  language,
  t,
  leave,
  signedOut,
}: {
  session: Session
  language: ReactNode
  t: Text
  leave: (error?: unknown) => void
  signedOut: () => void
}) {
  const [nav, setNav] = useState(initial)
  const [data, setData] = useState<Snapshot>()
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const [decision, setDecision] = useState<DecisionResult>()
  const [target, setTarget] = useState<Target>()
  const [ending, setEnding] = useState(false)
  const [exitError, setExitError] = useState(false)
  const { view, history } = nav
  const routes = views(session.operator.role)
  const refresh = useCallback(() => setNav((previous) => ({ ...previous })), [])
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    let timer: number | undefined
    setBusy(true)
    setData(undefined)
    async function load() {
      try {
        const snapshot = await api.load(view, history.at(-1) ?? null, signal)
        // A different sign-in may have replaced the cookie in another tab.
        const current = await api.me(signal)
        if (signal.aborted) return
        if (
          current.csrf_token !== session.csrf_token ||
          current.operator.id !== session.operator.id ||
          current.operator.role !== session.operator.role ||
          current.operator.version !== session.operator.version
        ) {
          leave()
          return
        }
        setData(snapshot)
        timer = window.setTimeout(
          () => leave(new HttpError(401)),
          Math.max(0, Math.min(900_000, session.expires_at * 1000 - Date.now())),
        )
      } catch (error) {
        if (signal.aborted) return
        if (error instanceof HttpError && error.status === 401) leave(error)
        else setError(error)
      } finally {
        if (!signal.aborted) setBusy(false)
      }
    }
    void load()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [nav, view, history, session, leave])
  useEffect(() => {
    function restore(event: PageTransitionEvent) {
      if (event.persisted) leave()
    }
    window.addEventListener('pageshow', restore)
    return () => window.removeEventListener('pageshow', restore)
  }, [leave])
  function navigate(next: Navigation) {
    setDecision(undefined)
    setError(undefined)
    setData(undefined)
    setNav(next)
  }
  function finish(result: DecisionResult) {
    setTarget(undefined)
    if ('error' in result && result.error instanceof HttpError && result.error.status === 401) {
      leave(result.error)
      return
    }
    setDecision(result)
    setError(undefined)
    refresh()
  }
  async function logout() {
    setEnding(true)
    setExitError(false)
    try {
      await api.logout(session)
      signedOut()
      leave()
    } catch (err) {
      if (err instanceof HttpError && err.status === 401) leave()
      else setExitError(true)
    }
  }
  if (ending)
    return (
      <main className="boot">
        {exitError ? (
          <>
            <p role="alert">{t('Sign out could not be confirmed.', '未能确认退出。')}</p>
            <button className="line" onClick={() => void logout()}>
              {t('Retry sign out', '重新退出')}
            </button>
          </>
        ) : (
          <p role="status">{t('Signing out…', '正在退出…')}</p>
        )}
      </main>
    )
  const next = data && 'next_cursor' in data.value ? data.value.next_cursor : null
  return (
    <div className="shell">
      <aside>
        <Brand />
        <nav aria-label={t('Operations', '运维导航')} data-items={routes.length}>
          {routes.map((route) => {
            const Icon = icons[route]
            return (
              <button
                type="button"
                key={route}
                aria-current={view === route ? 'page' : undefined}
                onClick={() => navigate({ view: route, history: [null] })}
              >
                <Icon size={18} />
                {title(t, route)}
              </button>
            )
          })}
        </nav>
        <div className="profile">
          <div>
            <span className="avatar">{session.operator.username[0]!.toUpperCase()}</span>
            <div>
              <strong>{session.operator.username}</strong>
              <small>{roleName(t, session.operator.role)}</small>
            </div>
          </div>
          <button type="button" className="quiet" onClick={() => void logout()}>
            <LogOut size={16} />
            {t('Sign out', '退出登录')}
          </button>
        </div>
      </aside>
      <main className="content">
        <header>
          <h1>{title(t, view)}</h1>
          <div>
            {language}
            <button
              className="line"
              type="button"
              disabled={busy}
              onClick={() => navigate({ ...nav })}
            >
              <RefreshCw size={15} />
              {t('Refresh', '刷新')}
            </button>
          </div>
        </header>
        <Feedback view={view} decision={decision} readError={error} t={t} />
        {busy && (
          <p role="status" className="loading">
            {t('Loading…', '正在加载…')}
          </p>
        )}
        {data &&
          data.view === view &&
          (data.view === 'overview' ? (
            <Summary t={t} data={data.value} />
          ) : data.view === 'placements' ? (
            <Placements data={data.value} t={t} />
          ) : data.view === 'networks' ? (
            <Networks data={data.value} t={t} />
          ) : data.view === 'budget' ? (
            <NodeBudget t={t} budget={data.value} session={session} finish={finish} />
          ) : (
            <>
              <Records t={t} snapshot={data} edit={setTarget} session={session} />
              <div className="pager">
                <button
                  type="button"
                  className="line"
                  disabled={history.length === 1}
                  onClick={() => navigate({ view, history: history.slice(0, -1) })}
                >
                  <ArrowLeft size={15} />
                  {t('Previous', '上一页')}
                </button>
                <span>
                  {t('Page', '页码')} {history.length}
                </span>
                <button
                  type="button"
                  className="line"
                  disabled={!next}
                  onClick={() => {
                    if (next) navigate({ view, history: [...history, next] })
                  }}
                >
                  {t('Next', '下一页')}
                  <ArrowRight size={15} />
                </button>
              </div>
            </>
          ))}
      </main>
      {target && (
        <Change
          key={target.kind + target.record.id}
          target={target}
          session={session}
          t={t}
          cancel={() => setTarget(undefined)}
          finish={finish}
        />
      )}
    </div>
  )
}

function Feedback({
  view,
  decision,
  readError,
  t,
}: {
  view: View
  decision?: DecisionResult
  readError: unknown
  t: Text
}) {
  const message = (error: unknown) =>
    view === 'budget' && error instanceof HttpError ? budgetError(t, error) : errorLabel(t, error)
  if (!decision) return readError === undefined ? null : <p role="alert">{message(readError)}</p>
  const saved =
    view === 'budget' ? t('Request accepted.', '请求已受理。') : t('Change saved.', '变更已保存。')
  if (decision.kind === 'saved' && readError === undefined) {
    return (
      <p role="status" className="notice">
        {saved}
        {view === 'budget' && t(' Check the latest node state below.', '请核对下方最新节点状态。')}
      </p>
    )
  }
  return (
    <p role="alert">
      {decision.kind === 'saved' && saved}
      {decision.kind === 'unconfirmed' &&
        t(
          'The result is unconfirmed. Check the latest state and audit log before another change.',
          '结果尚未确认，请核对最新状态和审计日志后再操作。',
        )}
      {decision.kind === 'rejected' && t('Change rejected. ', '变更被拒绝。')}
      {'error' in decision && message(decision.error)}
      {readError !== undefined &&
        t(
          ' The latest data could not be refreshed. Refresh the page before another decision.',
          '最新数据刷新失败，请先刷新页面再决定下一步。',
        )}
    </p>
  )
}

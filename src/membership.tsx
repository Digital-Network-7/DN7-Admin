import { useEffect, useEffectEvent, useState, type FormEvent } from 'react'
import { CalendarClock } from 'lucide-react'
import { api, HttpError, type Account, type Decision, type Membership, type Reason } from './api'
import { ReasonField, useModal, useSubmission, type DecisionProps } from './decision'
import { anniversary, deadline, utcLabel, utcMinute } from './utc'

const plans = { free: 'Free', pro: 'Pro', ultra: 'Ultra' } as const
const tiers = ['free', 'pro', 'ultra'] as const
type Choice = Membership['plan'] | ''
function clock() {
  return Math.floor(Date.now() / 1000)
}

function decision(
  current: Membership,
  choice: Choice,
  until: string,
  now: number,
): Decision | undefined {
  if (!choice || choice === current.plan) return
  if (choice === 'free') return { command: 'end', plan: 'free', ends_at: null }
  const end = deadline(until, now)
  if (end === undefined) return
  return { command: current.plan === 'free' ? 'grant' : 'replace', plan: choice, ends_at: end }
}

function Stamp({ seconds }: { seconds: number }) {
  return <time dateTime={new Date(seconds * 1000).toISOString()}>{utcLabel(seconds)}</time>
}

export function MembershipDialog({
  account,
  t,
  session,
  cancel,
  finish,
}: DecisionProps & { account: Account }) {
  const modal = useModal()
  const { saving, perform } = useSubmission(finish)
  const [current, setCurrent] = useState<Membership>()
  const [now, setNow] = useState(clock)
  const [choice, setChoice] = useState<Choice>('')
  const [until, setUntil] = useState('')
  const [reason, setReason] = useState<Reason | ''>('')
  const [confirmed, setConfirmed] = useState(false)
  const failed = useEffectEvent((error: unknown) => finish({ kind: 'review', error }))
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    void api.membership(session, account, signal).then(
      (value) => {
        if (!signal.aborted) setCurrent(value)
      },
      (error) => {
        if (!signal.aborted) failed(error)
      },
    )
    const timer = window.setInterval(() => setNow(clock()), 10000)
    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [session, account])
  const action = current && decision(current, choice, until, now)
  const requiresDate = choice === 'pro' || choice === 'ultra'
  const invalid = requiresDate && !!until && !action
  const warning = current?.plan !== 'free' && !!choice
  // The server decides the outcome of a write already in flight.
  const expired = !saving && current?.ends_at != null && current.ends_at <= now
  const summary =
    choice === 'free'
      ? t(
          'Return to Free immediately. The remaining paid term will end.',
          '立即恢复 Free，剩余会员时间将失效。',
        )
      : warning
        ? t(
            'The new plan starts now. Unused time will be lost.',
            '新套餐立即生效，原套餐剩余时间不保留。',
          )
        : t(
            'Access starts immediately. This action does not collect payment or renew automatically.',
            '授权立即生效，不扣款，也不会自动续费。',
          )
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!current || !confirmed || !reason || saving) return
    const instant = clock()
    if (current.ends_at !== null && current.ends_at <= instant) {
      finish({ kind: 'review', error: new HttpError(412) })
      return
    }
    const final = decision(current, choice, until, instant)
    if (!final) {
      setNow(instant)
      return
    }
    void perform(() => api.changeMembership(session, account, current, final, reason))
  }
  return (
    <dialog
      className="membership"
      ref={modal}
      aria-labelledby="membership-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!saving) cancel()
      }}
    >
      <form onSubmit={submit}>
        <div className="dialog-title">
          <CalendarClock size={21} aria-hidden="true" />
          <h2 id="membership-title">{t('Edit membership', '修改会员')}</h2>
        </div>
        <div className="subject">
          <strong>{account.masked_email}</strong>
          <code className="id">{account.id}</code>
          {current && (
            <dl>
              <dt>{t('Current plan', '当前套餐')}</dt>
              <dd>{plans[current.plan]}</dd>
              <dt>{t('Started', '生效时间')}</dt>
              <dd>
                <Stamp seconds={current.starts_at} />
              </dd>
              <dt>{t('Ends', '到期时间')}</dt>
              <dd>
                {current.ends_at === null ? (
                  t('No expiry', '无到期时间')
                ) : (
                  <Stamp seconds={current.ends_at} />
                )}
              </dd>
            </dl>
          )}
        </div>
        {!current ? (
          <p role="status">{t('Checking current membership…', '正在核对会员状态…')}</p>
        ) : expired ? (
          <p role="alert">
            {t(
              'This membership has expired. Refresh the account list to continue.',
              '该会员已到期，请刷新账户列表后再操作。',
            )}
          </p>
        ) : (
          <>
            <label>
              {t('New plan', '新套餐')}
              <select
                required
                value={choice}
                disabled={saving}
                onChange={(event) => {
                  setChoice(event.target.value as Choice)
                  setConfirmed(false)
                  setUntil('')
                }}
              >
                <option value="">{t('Choose a plan', '选择套餐')}</option>
                {tiers
                  .filter((v) => v !== current.plan)
                  .map((v) => (
                    <option key={v} value={v}>
                      {v === 'free' ? t('End membership · Free', '结束会员 · Free') : plans[v]}
                    </option>
                  ))}
              </select>
            </label>
            {requiresDate && (
              <label>
                {t('End time (UTC)', '到期时间（UTC）')}
                <input
                  type="datetime-local"
                  value={until}
                  disabled={saving}
                  required
                  min={utcMinute(now + 60)}
                  max={utcMinute(anniversary(now))}
                  aria-invalid={invalid}
                  aria-describedby="deadline-help"
                  onChange={(event) => {
                    setUntil(event.target.value)
                    setConfirmed(false)
                  }}
                />
                <span id="deadline-help" className={invalid ? 'invalid' : ''}>
                  {t(
                    'Choose a future time within one calendar year.',
                    '请选择未来一个日历年内的时间。',
                  )}
                </span>
              </label>
            )}
            <ReasonField
              t={t}
              saving={saving}
              reason={reason}
              setReason={(value) => {
                setReason(value)
                setConfirmed(false)
              }}
            />
            <p id="membership-detail" className={warning ? 'warning' : ''} aria-live="polite">
              {summary}
            </p>
            <label className="check">
              <input
                type="checkbox"
                required
                checked={confirmed}
                aria-describedby="membership-detail"
                disabled={!action || !reason || saving}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              {t('I confirm this membership change.', '我已核对并确认本次会员变更。')}
            </label>
          </>
        )}
        <footer>
          <button type="button" className="line" disabled={saving} onClick={cancel}>
            {t('Cancel', '取消')}
          </button>
          {expired ? (
            <button
              type="button"
              className="line"
              onClick={() => finish({ kind: 'review', error: new HttpError(412) })}
            >
              {t('Refresh', '刷新')}
            </button>
          ) : (
            <button
              type="submit"
              className={choice === 'free' ? 'danger' : 'primary'}
              disabled={!confirmed || !action || !reason || saving}
            >
              {saving
                ? t('Saving…', '保存中…')
                : choice === 'free'
                  ? t('Return to Free', '恢复 Free')
                  : choice && warning
                    ? t('Replace with ', '替换为 ') + plans[choice]
                    : choice
                      ? t('Grant ', '授予 ') + plans[choice]
                      : t('Apply changes', '确认变更')}
            </button>
          )}
        </footer>
      </form>
    </dialog>
  )
}

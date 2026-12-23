import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AlertTriangle, ReceiptText, ShieldCheck } from 'lucide-react'
import { api, type Reason } from '../api'
import { ReasonField, useModal, useSubmission, type DecisionProps } from '../decision'
import { type Text } from '../text'
import { actionName, consequence, sampleError, stateName } from './labels'
import { Facts, SampleFacts } from './Facts'
import {
  canApply,
  checkSample,
  estimate,
  grouped,
  providerSample,
  readUtc,
  stamp,
  utcInput,
  type ActiveBudget,
  type InvalidSample,
  type RequestKind,
  type Sample,
} from './model'

function SampleEditor({
  t,
  state,
  review,
  cancel,
}: {
  t: Text
  state: ActiveBudget
  review: (sample: Sample) => void
  cancel: () => void
}) {
  const [error, setError] = useState<InvalidSample>()
  const previous = state.snapshot
  const times = [
    ['period_start_ms', t('Period start', '账期开始'), previous?.period_start_ms],
    ['period_end_ms', t('Period end', '账期结束'), previous?.period_end_ms],
    ['covered_until_ms', t('Reported through', '覆盖至'), null],
    ['observed_at_ms', t('Observed at', '观测时间'), null],
  ] as const
  const amounts = [
    ['confirmed_bytes', t('Confirmed bytes', '已确认字节')],
    ['unreported_upper_bytes', t('Unreported upper bound', '未上报上限')],
    ['outstanding_bytes', t('Outstanding bytes', '未结清字节')],
  ] as const
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const data = providerSample.safeParse(
      Object.fromEntries([
        ...times.map(([name]) => [name, readUtc(String(fields.get(name)))]),
        ...amounts.map(([name]) => [name, fields.get(name)]),
      ]),
    )
    if (!data.success) return setError('shape')
    const problem = checkSample(state, data.data, Date.now())
    if (problem) return setError(problem)
    setError(undefined)
    review(data.data)
  }
  return (
    <form className="node-editor" autoComplete="off" onSubmit={submit}>
      <p>
        {t(
          'Convert the provider’s billing period and readings to UTC. Use exact timestamps. No calendar-month boundary is assumed.',
          '将供应商账期和读数转换为 UTC 时间，请填写准确时刻。账期不限定为自然月。',
        )}
      </p>
      {previous && (
        <p>
          {t('Last observation ', '上次观测 ')}
          {stamp(previous.observed_at_ms)}
        </p>
      )}
      <fieldset>
        <legend>{t('Provider times in UTC', '供应商时间（UTC）')}</legend>
        {times.map(([name, label, value]) => (
          <label key={name}>
            {label}
            <input
              required
              type="datetime-local"
              step="0.001"
              name={name}
              defaultValue={value ? utcInput(value) : undefined}
            />
          </label>
        ))}
      </fieldset>
      <p>
        {t(
          'Observation must be later than the previous snapshot and the latest lock or startup. Server checks freshness.',
          '观测须晚于上次快照和最近一次锁停或启动。服务端会核验时效。',
        )}
      </p>
      <fieldset>
        <legend>{t('Physical traffic in whole bytes', '物理流量（整数字节）')}</legend>
        {amounts.map(([name, label]) => (
          <label key={name}>
            {label}
            <input
              required
              name={name}
              type="text"
              inputMode="numeric"
              pattern="0|[1-9][0-9]{0,19}"

              spellCheck={false}
            />
          </label>
        ))}
      </fieldset>
      <p>
        {t(
          'Use the provider’s confirmed total, a conservative upper bound for missing reports, and outstanding commitments. Exclude personal usage counters.',
          '请填写供应商确认的总量、尚未上报的保守上限与未结清承诺量。请勿使用个人账户计数。',
        )}
      </p>
      {error && <p role="alert">{sampleError(t, error)}</p>}
      <footer>
        <button type="button" className="line" onClick={cancel}>
          {t('Cancel', '取消')}
        </button>
        <button type="submit" className="primary">
          {t('Review snapshot', '核对快照')}
        </button>
      </footer>
    </form>
  )
}
export function BudgetDialog({
  session,
  t,
  finish,
  cancel,
  state,
  kind,
}: DecisionProps & { state: ActiveBudget; kind: RequestKind }) {
  const dialog = useModal()
  const { saving, perform } = useSubmission(finish)
  const [sample, setSample] = useState<Sample>()
  const [reason, setReason] = useState<Reason | ''>('')
  const [checked, setChecked] = useState(false)
  const [now, setNow] = useState(Date.now)
  const heading = useRef<HTMLHeadingElement>(null)
  const editing = kind === 'snapshot' && !sample
  useEffect(() => {
    if (editing) return
    const tick = () => setNow(Date.now())
    const interval = window.setInterval(tick, 1000)
    const reset = () => {
      if (document.hidden) setChecked(false)
      else tick()
    }
    document.addEventListener('visibilitychange', reset)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [editing])
  useEffect(() => {
    if (!editing) heading.current?.focus()
    else dialog.current?.querySelector<HTMLInputElement>('input[name=period_start_ms]')?.focus()
  }, [dialog, editing])
  const problem = sample && checkSample(state, sample, now)
  const available = canApply(state, kind, now)
  const ready = !!reason && checked && !editing && !problem && available && !saving
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!ready || !reason || document.hidden) return
    const change = kind === 'snapshot' ? sample && { snapshot: sample } : { mode: kind }
    if (change) void perform(() => api.changeBudget(session, state, change, reason))
  }
  function back() {
    setChecked(false)
    setReason('')
    setSample(undefined)
  }
  const destructive = kind === 'drain' || kind === 'stop'
  const Icon = destructive ? AlertTriangle : kind === 'snapshot' ? ReceiptText : ShieldCheck
  return (
    <dialog
      ref={dialog}
      className="budget-dialog"
      aria-labelledby="budget-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!saving) cancel()
      }}
    >
      <div className="dialog-title">
        <Icon size={20} aria-hidden="true" />
        <h2 ref={heading} tabIndex={-1} id="budget-title">
          {editing
            ? actionName(t, kind)
            : kind === 'snapshot'
              ? t('Confirm snapshot', '确认快照')
              : actionName(t, kind)}
        </h2>
      </div>
      <div className="subject node-metadata">
        <span>
          {t('Relay ID', '中继 ID')} <code>{state.relay_id}</code>
        </span>
        <span>
          {stateName(t, state.mode)} · v{state.version}
        </span>
      </div>
      {kind === 'snapshot' && (
        <div hidden={!editing}>
          <SampleEditor
            t={t}
            state={state}
            cancel={cancel}
            review={(value) => {
              setNow(Date.now())
              setSample(value)
            }}
          />
        </div>
      )}
      {!editing && (
        <form onSubmit={submit} className="node-review" autoComplete="off">
          <p className="node-warning">{consequence(t, kind)}</p>
          {sample ? (
            <>
              <SampleFacts sample={sample} t={t} />
              <p>
                {t('Estimated available at observation ', '观测时预计可新增 ')}
                <strong>{grouped(estimate(state, sample).toString())}</strong>
              </p>
            </>
          ) : (
            <Facts
              rows={[
                [
                  t('Available at observation', '观测时可新增额度'),
                  state.remaining_bytes === null ? '—' : grouped(state.remaining_bytes),
                ],
                [
                  t('Snapshot valid until', '快照有效至'),
                  state.valid_until_ms === null ? '—' : stamp(state.valid_until_ms),
                ],
                [t('Drain duration', '排空时长'), state.drain_seconds + t(' s', ' 秒')],
              ]}
            />
          )}
          <ReasonField
            budget
            t={t}
            saving={saving}
            reason={reason}
            setReason={(value) => {
              setReason(value)
              setChecked(false)
            }}
          />
          <label className="check">
            <input
              required
              type="checkbox"
              checked={checked}
              disabled={saving}
              onChange={(e) => setChecked(e.target.checked)}
            />
            {kind === 'snapshot'
              ? t(
                  'I verified the provider’s billing period, physical traffic and byte units.',
                  '我已核实供应商账期、物理流量与字节单位。',
                )
              : t(
                  'I checked this relay and understand the effect on traffic.',
                  '我已核对该中继及变更对流量的影响。',
                )}
          </label>
          {problem && <p role="alert">{sampleError(t, problem)}</p>}
          {!available && (
            <p role="alert">
              {t(
                'Refresh to check whether this action is still permitted.',
                '请刷新后核对当前是否允许此操作。',
              )}
            </p>
          )}
          <footer>
            <button type="button" className="line" disabled={saving} onClick={cancel}>
              {t('Cancel', '取消')}
            </button>
            {sample && (
              <button type="button" className="line" disabled={saving} onClick={back}>
                {t('Edit', '修改')}
              </button>
            )}
            <button type="submit" disabled={!ready} className={destructive ? 'danger' : 'primary'}>
              {saving
                ? t('Submitting…', '正在提交…')
                : sample
                  ? t('Save snapshot', '保存快照')
                  : actionName(t, kind)}
            </button>
          </footer>
        </form>
      )}
    </dialog>
  )
}

import { useEffect, useState } from 'react'
import { Gauge, ReceiptText, Settings2 } from 'lucide-react'
import type { DecisionProps } from '../decision'
import type { Text } from '../text'
import { canApply, grouped, stamp, type RequestKind, type Budget, type ActiveBudget } from './model'
import { actionName, causeName, stateName } from './labels'
import { Facts, SampleFacts } from './Facts'
import { BudgetDialog } from './BudgetDialog'
import './budget.css'

type Props = Omit<DecisionProps, 'cancel'>
export function NodeBudget({ budget, ...props }: Props & { budget: Budget }) {
  const { t } = props
  if (!budget.enabled)
    return (
      <section className="node-disabled panel">
        <Gauge size={22} aria-hidden="true" />
        <h2>{t('Node budget is off', '暂未启用节点额度')}</h2>
        <p>
          {t(
            'Server has no provider budget configured for this relay. No physical traffic estimate is available.',
            'Server 尚未为此中继配置供应商额度，暂无物理流量估算。',
          )}
        </p>
      </section>
    )
  return <Active budget={budget} {...props} />
}

function Policy({ state, t }: { state: ActiveBudget; t: Text }) {
  return (
    <section className="panel">
      <h2>
        <Settings2 size={17} aria-hidden="true" />
        {t('Admission limits', '准入限制')}
      </h2>
      <Facts
        rows={[
          [t('Provider budget', '供应商额度'), grouped(state.limit_bytes)],
          [t('Safety reserve', '安全预留'), grouped(state.safety_bytes)],
          [t('Minimum to admit', '最低准入额度'), grouped(state.min_admission_bytes)],
          [
            t('Maximum billed rate', '聚合计费速率上限'),
            state.max_billed_bps.toLocaleString('en-US') + ' bps',
          ],
          [t('Snapshot lifetime', '快照有效期'), state.sample_ttl_secs + t(' s', ' 秒')],
          [t('Drain duration', '排空时长'), state.drain_seconds + t(' s', ' 秒')],
        ]}
      />
      <p className="node-note">
        {t(
          'The provider rate is the aggregate billing ceiling. The safety reserve covers at least 65 seconds at that rate. The minimum admission budget covers one snapshot lifetime.',
          '计费速率为已核实的供应商聚合上限。安全预留至少覆盖该速率下的 65 秒，最低准入额度覆盖一个快照有效期。',
        )}
      </p>
    </section>
  )
}
function Active({ budget: state, t, session, finish }: Props & { budget: ActiveBudget }) {
  const [action, setAction] = useState<RequestKind>()
  const [now, setNow] = useState(Date.now)
  const write = session.operator.role === 'administrator'
  const { valid_until_ms, drain_until_ms, remaining_bytes } = state
  const lastValid = Math.min(
    valid_until_ms ?? Infinity,
    drain_until_ms ?? Infinity,
    state.snapshot?.period_end_ms ?? Infinity,
  )
  // The browser can mark an old read as stale. Only Server decides the mode.
  useEffect(() => {
    const update = () => setNow(Date.now())
    const timer =
      lastValid > now && Number.isFinite(lastValid)
        ? window.setTimeout(update, Math.min(Math.max(1, lastValid - Date.now() + 1), 2147483647))
        : undefined
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [lastValid, now])
  const stale = now >= lastValid
  const choices: RequestKind[] = ['snapshot']
  if (state.mode === 'locked') choices.push('resume')
  if (state.mode === 'open') choices.push('drain')
  choices.push('stop')
  return (
    <div className="node-budget">
      <p className="node-lead">
        {t(
          'This estimate uses provider billing data verified by an operator. Personal account usage cannot measure a node’s physical traffic.',
          '这里使用运营人员核实的供应商物理计费流量估算。个人账户的逻辑用量不能替代节点物理流量。',
        )}
      </p>
      <section className="panel node-status">
        <div className="node-top">
          <h2>
            <Gauge size={18} aria-hidden="true" />
            {t('Last reported state', '上次读取的状态')}
          </h2>
          <span className={'badge ' + (state.mode === 'open' && !stale ? 'positive' : 'warning')}>
            {stateName(t, state.mode)}
          </span>
        </div>
        <p>
          {state.mode === 'locked' && <strong>{t('Last lock reason', '上次锁停原因')} · </strong>}
          {causeName(t, state.reason)}
        </p>
        <div className="node-metadata">
          <span>
            {t('Relay ID', '中继 ID')} <code>{state.relay_id}</code>
          </span>
          <span>
            {t('Version ', '版本 ')}
            {state.version}
          </span>
        </div>
        <div className="node-estimate">
          <div>
            <p>{t('Available for new traffic at observation', '观测时可新增额度')}</p>
            <strong>
              {remaining_bytes === null ? t('Unavailable', '暂无数据') : grouped(remaining_bytes)}
            </strong>
          </div>
          <Facts
            rows={[
              [
                t('Snapshot valid until', '快照有效至'),
                valid_until_ms === null ? '—' : stamp(valid_until_ms),
              ],
              [
                t('Drain deadline', '排空截止'),
                drain_until_ms === null ? '—' : stamp(drain_until_ms),
              ],
            ]}
          />
        </div>
        {stale && (
          <p className="node-warning" role="status">
            {t(
              'A cutoff has passed since this reading. Refresh to verify the latest state.',
              '已超过该读数的有效时限，请刷新核对最新状态。',
            )}
          </p>
        )}
        {write ? (
          <div className="node-actions">
            {choices.map((kind) => (
              <button
                type="button"
                key={kind}
                className={kind === 'snapshot' ? 'primary' : kind === 'stop' ? 'danger' : 'line'}
                onClick={() => setAction(kind)}
                disabled={!canApply(state, kind, now)}
              >
                {actionName(t, kind)}
              </button>
            ))}
          </div>
        ) : (
          <p className="node-note">
            {t(
              'Read only. Only administrators can update this estimate or change admission.',
              '此页只读。仅系统管理员可更新估算或变更准入状态。',
            )}
          </p>
        )}
        {state.mode === 'locked' && !stale && (
          <p className="node-note">
            {canApply(state, 'resume', now)
              ? t(
                  'The current snapshot qualifies. Admission stays locked until an administrator resumes it.',
                  '当前快照符合恢复条件。管理员确认恢复准入前，节点保持锁停。',
                )
              : t(
                  'A fresh, qualifying snapshot is required before an administrator can resume admission.',
                  '需要先提交符合条件的新快照，管理员才能恢复准入。',
                )}
          </p>
        )}
        {state.mode === 'drain' && (
          <p className="node-note">
            {t(
              'A new snapshot cannot postpone the drain deadline.',
              '新快照不能推迟排空截止时间。',
            )}
          </p>
        )}
      </section>
      <div className="node-panels">
        <section className="panel">
          <h2>
            <ReceiptText size={17} aria-hidden="true" />
            {t('Provider snapshot', '供应商快照')}
          </h2>
          {state.snapshot ? (
            <SampleFacts sample={state.snapshot} t={t} />
          ) : (
            <p>{t('No verified snapshot yet.', '尚无已核实的快照。')}</p>
          )}
        </section>
        <Policy state={state} t={t} />
      </div>
      {write && action && (
        <BudgetDialog
          session={session}
          t={t}
          finish={finish}
          cancel={() => setAction(undefined)}
          state={state}
          kind={action}
        />
      )}
    </div>
  )
}

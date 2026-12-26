import { useState, type FormEvent } from 'react'
import { AlertTriangle, ShieldCheck, Pencil } from 'lucide-react'
import {
  api,
  roles,
  type Account,
  type Operator,
  type Session,
  type Snapshot,
  type Role,
  type Reason,
} from './api'
import { type Text, roleName, reasonName, eventName, outcome } from './text'
import { utcLabel } from './utc'
import { stateName } from './budget/labels'
import { MembershipDialog } from './membership'
import { ReasonField, useSubmission, useModal, type DecisionProps } from './decision'

export type Target =
  | { kind: 'account'; record: Account }
  | { kind: 'operator'; record: Operator }
  | { kind: 'membership'; record: Account }

function Identifier({ value, t }: { value: string | null; t: Text }) {
  if (value === null) return <span>{t('System', '系统')}</span>
  return <code className="id">{value}</code>
}

function statusLabel(t: Text, value: string) {
  if (value === 'locked' || value === 'drain' || value === 'open') return stateName(t, value)
  if (value === 'free') return 'Free'
  if (value === 'pro') return 'Pro'
  if (value === 'ultra') return 'Ultra'
  if (value === 'active') return t('Active', '启用')
  if (value === 'suspended') return t('Suspended', '已暂停')
  const [role, status] = value.split('.')
  const name = roleName(t, role as Role)
  return status === 'disabled' ? name + ' · ' + t('Disabled', '已停用') : name
}

export function Records({
  snapshot,
  t,
  session,
  edit,
}: {
  snapshot: Exclude<Snapshot, { view: 'overview' | 'placements' | 'networks' | 'budget' }>
  t: Text
  session: Session
  edit: (item: Target) => void
}) {
  const access = t('Access', '权限')
  const empty = snapshot.value.items.length === 0
  if (empty) return <p className="empty">{t('No matching records.', '暂无记录。')}</p>
  if (snapshot.view === 'accounts')
    return (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('Account', '用户账户')}</th>
              <th>{t('Plan', '套餐')}</th>
              <th>{t('State', '状态')}</th>
              <th>{t('Action', '操作')}</th>
            </tr>
          </thead>
          <tbody>
            {snapshot.value.items.map((item) => (
              <tr key={item.id}>
                <td>
                  <strong>{item.masked_email}</strong>
                  <Identifier t={t} value={item.id} />
                </td>
                <td className="plan">
                  {session.operator.role === 'administrator' && !item.suspended ? (
                    <button
                      className="edit-membership"
                      title={t('Edit membership', '修改会员')}
                      aria-label={
                        statusLabel(t, item.plan) + ' · ' + t('Edit membership', '修改会员')
                      }
                      onClick={() => edit({ kind: 'membership', record: item })}
                    >
                      {statusLabel(t, item.plan)} <Pencil aria-hidden="true" size={14} />
                    </button>
                  ) : (
                    statusLabel(t, item.plan)
                  )}
                </td>
                <td>
                  <span className={'badge ' + (item.suspended ? 'warning' : 'positive')}>
                    {item.suspended ? t('Suspended', '已暂停') : t('Active', '启用')}
                  </span>
                </td>
                <td>
                  <button className="line" onClick={() => edit({ kind: 'account', record: item })}>
                    {item.suspended ? t('Restore', '恢复') : t('Suspend', '暂停')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  if (snapshot.view === 'operators')
    return (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('Operator', '管理员')}</th>
              <th>{t('Role', '角色')}</th>
              <th>{access}</th>
              <th>{t('Action', '操作')}</th>
            </tr>
          </thead>
          <tbody>
            {snapshot.value.items.map((item) => (
              <tr key={item.id}>
                <td>
                  <strong>{item.username}</strong>
                  <Identifier t={t} value={item.id} />
                </td>
                <td>{roleName(t, item.role)}</td>
                <td>
                  <span className={'badge ' + (item.enabled ? 'positive' : 'warning')}>
                    {item.enabled ? t('Active', '启用') : t('Disabled', '已停用')}
                  </span>
                </td>
                <td>
                  {item.id === session.operator.id ? (
                    <span className="you">{t('You', '本人')}</span>
                  ) : (
                    <button
                      className="line"
                      onClick={() => edit({ kind: 'operator', record: item })}
                    >
                      {t('Edit access', '编辑权限')}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  return (
    <div className="table-wrap audit">
      <table>
        <thead>
          <tr>
            <th>{t('Time', '时间')}</th>
            <th>{t('Action', '操作')}</th>
            <th>{t('Operator and target', '操作者和对象')}</th>
            <th>{t('Result', '结果')}</th>
          </tr>
        </thead>
        <tbody>
          {snapshot.value.items.map((item) => (
            <tr key={item.sequence}>
              <td>
                <time dateTime={new Date(item.occurred_at * 1000).toISOString()}>
                  {utcLabel(item.occurred_at)}
                </time>
                <small>#{item.sequence}</small>
              </td>
              <td>
                <strong>{eventName(t, item.action)}</strong>
                {item.current && (
                  <small>
                    {item.previous && statusLabel(t, item.previous) + ' → '}
                    {statusLabel(t, item.current)}
                  </small>
                )}
                {item.reason && (
                  <small>{reasonName(t, item.reason, item.action.startsWith('budget.'))}</small>
                )}
              </td>
              <td>
                <Identifier value={item.actor_id} t={t} />
                {item.subject_id && <Identifier value={item.subject_id} t={t} />}
              </td>
              <td>
                <span className={'badge ' + (item.outcome === 'ok' ? 'positive' : 'warning')}>
                  {outcome(t, item.outcome)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Change({ target, ...options }: DecisionProps & { target: Target }) {
  if (target.kind === 'membership') return <MembershipDialog account={target.record} {...options} />
  return <AccessChange target={target} {...options} />
}

function AccessChange({
  target,
  session,
  t,
  cancel,
  finish,
}: DecisionProps & { target: Exclude<Target, { kind: 'membership' }> }) {
  const dialog = useModal()
  const { saving, perform } = useSubmission(finish)
  const [role, setRole] = useState<Role>(
    target.kind === 'operator' ? target.record.role : 'observer',
  )
  const [enabled, setEnabled] = useState(target.kind === 'operator' && target.record.enabled)
  const [reason, setReason] = useState<Reason | ''>('')
  const modified =
    target.kind === 'account' || role !== target.record.role || enabled !== target.record.enabled
  const destructive = target.kind === 'account' ? !target.record.suspended : !enabled
  const title =
    target.kind === 'account'
      ? target.record.suspended
        ? t('Restore account', '恢复账户')
        : t('Suspend account', '暂停账户')
      : t('Edit operator access', '变更管理员权限')
  const detail =
    target.kind === 'operator'
      ? t(
          'Changing access immediately ends all sessions for this operator.',
          '修改权限会立即结束该管理员的所有登录。',
        )
      : target.record.suspended
        ? t(
            'The user must sign in again and pair fresh Agent installations. Old credentials stay retired.',
            '用户需要重新登录并配对新的 Agent 安装。旧凭据保持失效。',
          )
        : t(
            'All sessions, terminals and file transfers will stop. Every Agent installation will be revoked and require fresh provisioning. Saved hosts remain available after restoration.',
            '将结束该用户的登录、终端连接和文件传输，撤销其全部 Agent 安装。恢复后须重新预配 Agent，已保存的主机仍会保留。',
          )
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!reason || !modified) return
    void perform(() =>
      target.kind === 'account'
        ? api.changeAccount(session, target.record, reason)
        : api.changeOperator(session, target.record, role, enabled, reason),
    )
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="change-title"
      aria-describedby="change-detail"
      onCancel={(e) => {
        e.preventDefault()
        if (!saving) cancel()
      }}
    >
      <form onSubmit={submit}>
        <div className="dialog-title">
          {destructive ? <AlertTriangle size={20} /> : <ShieldCheck size={20} />}
          <h2 id="change-title">{title}</h2>
        </div>
        <div className="subject">
          <strong>
            {target.kind === 'account' ? target.record.masked_email : target.record.username}
          </strong>
          <Identifier t={t} value={target.record.id} />
        </div>
        <p id="change-detail">{detail}</p>
        {target.kind === 'operator' && (
          <>
            <label>
              {t('Role', '角色')}
              <select
                disabled={saving}
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
              >
                {roles.map((r) => (
                  <option key={r} value={r}>
                    {roleName(t, r)}
                  </option>
                ))}
              </select>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={enabled}
                disabled={saving}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              {t('Allow sign in', '允许登录')}
            </label>
          </>
        )}
        <ReasonField t={t} saving={saving} reason={reason} setReason={setReason} />
        <footer>
          <button type="button" className="line" disabled={saving} onClick={cancel}>
            {t('Cancel', '取消')}
          </button>
          <button
            type="submit"
            className={destructive ? 'danger' : 'primary'}
            disabled={!modified || !reason || saving}
          >
            {saving
              ? t('Saving…', '保存中…')
              : target.kind === 'operator'
                ? t('Apply changes', '确认变更')
                : title}
          </button>
        </footer>
      </form>
    </dialog>
  )
}

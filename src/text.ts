import type { Event, Role, View, Reason } from './api'
import { HttpError } from './api'

export type Text = (english: string, chinese: string) => string
export const english: Text = (en) => en
export const chinese: Text = (_, zh) => zh

export const title = (t: Text, view: View) =>
  ({
    overview: t('Overview', '概览'),
    placements: t('Standby', '节点待命'),
    networks: t('Networks', '私网'),
    budget: t('Node budget', '节点额度'),
    accounts: t('Accounts', '用户账户'),
    operators: t('Operators', '管理员'),
    audit: t('Audit log', '审计日志'),
  })[view]

export const roleName = (t: Text, role: Role) =>
  ({
    administrator: t('Administrator', '系统管理员'),
    observer: t('Observer', '观察员'),
    support: t('Account support', '账户支持'),
    auditor: t('Auditor', '审计员'),
  })[role]

export const reasonName = (t: Text, reason: Reason, budget = false) =>
  ({
    review: budget ? t('Operational review', '运营复核') : t('Access review', '权限复核'),
    security: t('Security response', '安全处置'),
    request: t('Verified request', '已核实的申请'),
  })[reason]

export const eventName = (t: Text, action: Event['action']) =>
  ({
    'operator.provision': t('Operator enrolled', '创建管理员'),
    login: t('Sign in', '登录'),
    logout: t('Sign out', '退出'),
    overview: t('View overview', '查看概览'),
    'accounts.list': t('Read accounts', '查看用户账户'),
    'account.state': t('Update account', '变更用户状态'),
    'membership.read': t('Review membership', '查看会员'),
    'membership.change': t('Change membership', '变更会员'),
    'membership.replay': t('Membership request replayed', '重放会员变更请求'),
    'membership.expire': t('Membership expired', '会员到期'),
    'operators.list': t('Read operators', '查看管理员'),
    'operator.access': t('Change access', '变更管理员权限'),
    'audit.list': t('Read audit log', '查看审计日志'),
    'budget.read': t('Review node budget', '查看节点额度'),
    'budget.snapshot': t('Update provider snapshot', '更新供应商快照'),
    'budget.resume': t('Resume admission', '恢复节点准入'),
    'budget.drain': t('Drain node', '排空节点'),
    'budget.stop': t('Stop node traffic', '锁停节点'),
    'budget.replay': t('Node budget request replayed', '重放节点额度变更请求'),
    me: t('Read session', '查看登录状态'),
  })[action]

export const outcome = (t: Text, result: Event['outcome']) =>
  ({
    ok: t('Success', '成功'),
    denied: t('Denied', '拒绝'),
    conflict: t('Conflict', '冲突'),
    invalid: t('Invalid', '无效'),
  })[result]

export function errorLabel(t: Text, error: unknown, login = false) {
  const status = error instanceof HttpError ? error.status : 0
  switch (status) {
    case 400:
      return t('Check the supplied values.', '请检查输入内容。')
    case 401:
      return login
        ? t('The operator name or password was not accepted.', '管理员名称或密码无效。')
        : t('Your session ended. Sign in again.', '登录已失效，请重新登录。')
    case 403:
      return t(
        'This operation was denied. Check your access and sign in again.',
        '操作被拒绝，请核对权限并重新登录。',
      )
    case 404:
    case 409:
    case 412:
      return t(
        'This record changed. Review its latest state before trying again.',
        '记录已变动，请先核对最新状态。',
      )
    case 429:
      return t('Too many requests. Wait one minute and try again.', '请求过于频繁，请稍后再试。')
    default:
      return t(
        'Could not verify the server response. Refresh to check the latest state.',
        '无法核实服务端结果，请刷新并检查最新状态。',
      )
  }
}

export function dateTime(t: Text, seconds: number) {
  return new Intl.DateTimeFormat(t === chinese ? 'zh-CN' : 'en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(seconds * 1000)
}

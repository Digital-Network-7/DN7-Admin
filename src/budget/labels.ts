import { errorLabel, type Text } from '../text'
import type { HttpError } from '../api'
import type { ActiveBudget, RequestKind, InvalidSample } from './model'

export const budgetError = (t: Text, error: HttpError) => {
  switch (error.status) {
    case 404:
      return t('This server does not offer node budgets.', '此服务暂未提供节点额度接口。')
    case 409:
      return t(
        'This decision conflicts with the current state. Review the latest lock, billing period and observation time.',
        '操作与当前状态冲突，请核对最近的锁停、账期与观测时间。',
      )
    case 0:
    case 502:
      return t(
        'The result is unconfirmed. Check the latest node state and audit log before another change.',
        '结果尚未确认，请核对最新节点状态和审计日志后再操作。',
      )
    default:
      return errorLabel(t, error)
  }
}

export const stateName = (t: Text, mode: ActiveBudget['mode']) =>
  ({
    open: t('Open', '已开放'),
    drain: t('Draining', '排空中'),
    locked: t('Locked', '已锁停'),
  })[mode]
export const causeName = (t: Text, reason: ActiveBudget['reason']) =>
  ({
    startup: t('Awaiting a new provider snapshot after startup.', '节点启动后等待新的供应商快照。'),
    manual: t('An administrator changed the admission state.', '管理员手动变更了准入状态。'),
    healthy: t(
      'The last provider estimate met the admission requirements.',
      '上次供应商估算符合准入要求。',
    ),
    low: t('Available capacity fell below the admission threshold.', '可新增额度低于准入阈值。'),
    exhausted: t('The available budget is exhausted.', '可用额度已耗尽。'),
    expired: t('The provider snapshot expired.', '供应商快照已过期。'),
    period_end: t('The provider billing period ended.', '供应商账期已结束。'),
    deadline: t('The drain deadline was reached.', '已到排空截止时间。'),
    rollback: t('The server clock moved backwards.', '服务端检测到时钟回拨。'),
    new_period: t('A new provider billing period requires review.', '新供应商账期需要复核。'),
  })[reason]
export const actionName = (t: Text, kind: RequestKind) =>
  ({
    snapshot: t('Update snapshot', '更新快照'),
    resume: t('Resume admission', '恢复准入'),
    drain: t('Start draining', '开始排空'),
    stop: t('Lock node', '锁停节点'),
  })[kind]
export const consequence = (t: Text, kind: RequestKind) =>
  ({
    snapshot: t(
      'This estimate can restrict traffic immediately. It cannot extend a drain deadline or reopen a locked node.',
      '快照可能立即限制节点流量。更新不会延长排空截止时间，也不会自动恢复锁停节点。',
    ),
    resume: t(
      'New tasks may use this node if the latest provider estimate still passes server checks.',
      '若最新供应商估算仍通过服务端核验，新任务将可以使用此节点。',
    ),
    drain: t(
      'Stop admitting new tasks. Current traffic will stop by the drain deadline, possibly sooner if a limit is reached.',
      '停止接纳新任务。现有流量最晚在排空截止时停止，触及限制时可能提前停止。',
    ),
    stop: t(
      'Block new tasks and stop current traffic. This can interrupt terminals and transfers. Resuming requires a newer provider snapshot and a separate decision.',
      '拒绝新任务并停止当前流量，可能中断终端和文件传输。恢复前必须提交更新的供应商快照并再次确认。',
    ),
  })[kind]
export const sampleError = (t: Text, issue: InvalidSample) =>
  ({
    shape: t(
      'Check the UTC interval and the order of the coverage and observation times. Use whole, unsigned decimal bytes.',
      '请核对 UTC 账期和覆盖、观测时间的先后顺序。字节数须为无符号十进制整数。',
    ),
    future: t(
      'The observation time is ahead of the browser clock. Check the clock and the UTC value.',
      '观测时间晚于浏览器时钟，请检查时钟与 UTC 值。',
    ),
    expired: t(
      'This estimate is outside its billing period or validity window. Obtain a fresh provider reading.',
      '已超出账期或有效窗口，请核实新的供应商读数。',
    ),
    old: t(
      'The observation must be newer than the last snapshot and the latest lock or startup.',
      '观测时间须晚于上次快照和最近一次锁停或启动。',
    ),
    decrease: t(
      'Coverage and confirmed bytes cannot decrease within this billing period.',
      '同一账期内，覆盖时间和已确认字节数均不可回退。',
    ),
    overlap: t(
      'A new billing period must start at or after the previous period ends.',
      '新账期不能早于上个账期的结束时间。',
    ),
  })[issue]

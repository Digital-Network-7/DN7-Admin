import { Activity, ArrowRightLeft, Hourglass, RadioTower, Server } from 'lucide-react'
import { type PlacementOverview } from './api'
import type { Text } from './text'
import { utcLabel } from './utc'

function Pair({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value.toLocaleString()}</dd>
    </div>
  )
}

export function Placements({ data, t }: { data: PlacementOverview; t: Text }) {
  const { devices: d, nodes, ready, pending, next_handover_at: next } = data
  const title = t('Device assignments', '设备绑定')
  const status = t('Standby connections', '待命连接')
  const progress = t('Standby in progress', '设备待命进展')
  const upcoming = t('Relay handovers', '节点切换')
  const warning = d.expired + d.missing_replacement > 0
  const format = (epoch: number) =>
    new Intl.DateTimeFormat(t('en-GB', 'zh-CN'), {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).format(epoch * 1000)

  const assignments = (
    <section className="panel" aria-label={title}>
      <div className="panel-head">
        <Server size={19} />
        <h2>{title}</h2>
      </div>
      <dl>
        <Pair label={t('No assignment', '尚未分配')} value={d.unassigned} />
        <Pair label={t('No retirement date', '节点未定退役时间')} value={d.stable} />
        <Pair label={t('Window scheduled', '已安排接替窗口')} value={d.scheduled} />
      </dl>
    </section>
  )
  return (
    <div className="network-report placement-report">
      <div className="stamp">
        <Activity size={15} />
        {t('Last checked', '最近检查')} {utcLabel(data.updated_at)}
      </div>
      <p>
        {t(
          'Connected Relays have a control link to the Server. Ready devices have a live standby confirmed by both the Agent and Relay.',
          '已连接节点与 Server 保持控制连接。待命就绪需 Agent 和 Relay 双方确认。',
        )}
      </p>
      <div className="services">
        <section className="panel" aria-label={status}>
          <div className="panel-head">
            <RadioTower size={19} />
            <h2>{status}</h2>
          </div>
          <dl>
            <Pair label={t('Configured Relays', '已配置节点')} value={nodes.configured} />
            <Pair label={t('Connected Relays', '已连接节点')} value={nodes.connected} />
            <Pair label={t('Ready devices', '待命就绪设备')} value={ready} />
          </dl>
        </section>
        {pending ? (
          <section className="panel" aria-label={progress}>
            <div className="panel-head">
              <Hourglass size={19} />
              <h2>{progress}</h2>
            </div>
            <dl>
              <Pair label={t('Awaiting assignment', '等待分配可用节点')} value={pending.waiting} />
              <Pair
                label={t('Node offered, awaiting request', '已提供新节点，待设备申请')}
                value={pending.offered}
              />
              <Pair
                label={t('Confirming current node', '当前节点待命确认中')}
                value={pending.confirming}
              />
              <Pair
                label={t('Switching to new node', '切换中，正在确认新节点')}
                value={pending.switching}
              />
            </dl>
          </section>
        ) : (
          assignments
        )}
      </div>
      <h2 className="section-title">{upcoming}</h2>
      <div className={pending ? 'services' : undefined}>
        {pending && assignments}
        <section className="panel" aria-label={upcoming}>
          <div className="panel-head">
            <ArrowRightLeft size={19} />
            <h3>{t('Handover plan', '接替计划')}</h3>
            {warning && <span className="badge warning">{t('Needs attention', '需处理')}</span>}
          </div>
          <dl>
            <Pair
              label={t('Window open, unconfirmed', '已进入接替窗口，待确认')}
              value={d.awaiting_confirmation}
            />
            <Pair
              label={t('Missing replacement', '缺少可用接替节点')}
              value={d.missing_replacement}
            />
            <Pair label={t('Current node retired', '原节点已退役')} value={d.expired} />
            <div>
              <dt>{t('Next window opens · Beijing time', '下次接替窗口开始 · 北京时间')}</dt>
              <dd>
                {next === null ? (
                  t('None scheduled', '暂无安排')
                ) : (
                  <time dateTime={new Date(next * 1000).toISOString()}>{format(next)}</time>
                )}
              </dd>
            </div>
          </dl>
        </section>
      </div>
      <p className="network-footnote">
        {t(
          'The window opens 48 hours before retirement. Each device, including offline devices, appears in one assignment or handover category. Revoked devices and suspended accounts are excluded.',
          '接替窗口在节点退役前 48 小时开启。每台设备只计入一种绑定或接替状态，含离线设备。已撤权设备和已暂停账户不计入统计。',
        )}
      </p>
    </div>
  )
}

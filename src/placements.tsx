import { Activity, ArrowRightLeft, RadioTower, Server } from 'lucide-react'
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
  const { devices: d, nodes, ready, next_handover_at: next } = data
  const title = t('Device assignments', '设备绑定')
  const status = t('Standby connections', '待命连接')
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

  return (
    <div className="network-report placement-report">
      <div className="stamp">
        <Activity size={15} />
        {t('Last checked', '最近检查')} {utcLabel(data.updated_at)}
      </div>
      <p>
        {t(
          'Only live standby connections with both proofs count as ready. A saved assignment can belong to an offline device.',
          '就绪数只统计已完成双侧确认的在线待命连接。设备离线后仍会保留节点绑定。',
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
        <section className="panel" aria-label={title}>
          <div className="panel-head">
            <Server size={19} />
            <h2>{title}</h2>
          </div>
          <dl>
            <Pair label={t('No assignment', '尚未分配')} value={d.unassigned} />
            <Pair label={t('No retirement date', '节点未定退役时间')} value={d.stable} />
            <Pair label={t('Scheduled to switch', '已安排切换')} value={d.scheduled} />
          </dl>
        </section>
      </div>
      <h2 className="section-title">{upcoming}</h2>
      <section className="panel" aria-label={upcoming}>
        <div className="panel-head">
          <ArrowRightLeft size={19} />
          <h3>{t('Handover status', '交接进度')}</h3>
          {warning && <span className="badge warning">{t('Needs attention', '需处理')}</span>}
        </div>
        <dl>
          <Pair label={t('Awaiting confirmation', '待确认切换')} value={d.awaiting_confirmation} />
          <Pair
            label={t('Missing replacement', '缺少可用接替节点')}
            value={d.missing_replacement}
          />
          <Pair label={t('Current node retired', '原节点已退役')} value={d.expired} />
          <div>
            <dt>{t('Next switch · Beijing time', '下次切换 · 北京时间')}</dt>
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
      <p className="network-footnote">
        {t(
          'Each device appears in one assignment or handover category. Switching starts 48 hours before retirement. Revoked devices and suspended accounts are excluded.',
          '每台设备只计入一种绑定或交接状态。切换在节点退役前 48 小时开始。已撤权设备和已暂停账户不计入统计。',
        )}
      </p>
    </div>
  )
}

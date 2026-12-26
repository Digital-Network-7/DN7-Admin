import { Activity, Globe, MapPin, RadioTower } from 'lucide-react'
import { type NetworkOverview } from './api'
import type { Text } from './text'
import { utcLabel } from './utc'

export function Networks({ data, t }: { data: NetworkOverview; t: Text }) {
  const { mainland, overseas, deliveries } = data
  const regions = [
    { title: t('Mainland China', '中国大陆'), row: mainland, icon: MapPin },
    { title: t('Overseas', '境外'), row: overseas, icon: Globe },
  ]
  const suspended = t('Account suspended', '账户暂停')
  const format = (value: number) => value.toLocaleString()
  return (
    <div className="network-report">
      <div className="stamp">
        <Activity size={15} />
        {t('Last checked', '最近检查')} {utcLabel(data.updated_at)}
      </div>
      <p>
        {t(
          'Counts reflect plan eligibility. Private traffic forwarding is off.',
          '以下数量按方案资格统计。私网流量转发尚未开启。',
        )}
      </p>
      <div className="services">
        {regions.map(({ title, row, icon: Icon }) => (
          <section aria-label={title} className="panel" key={title}>
            <div className="panel-head">
              <Icon size={19} />
              <h2>{title}</h2>
            </div>
            <dl>
              <div>
                <dt>{t('Eligible networks', '方案内私网')}</dt>
                <dd>{format(row.eligible)}</dd>
              </div>
              <div>
                <dt>{t('Frozen by limit', '超额冻结')}</dt>
                <dd>{format(row.frozen_limit)}</dd>
              </div>
              <div>
                <dt>{t('Frozen by region', '分区冻结')}</dt>
                <dd>{format(row.frozen_region)}</dd>
              </div>
              <div>
                <dt>{suspended}</dt>
                <dd>{format(row.disabled)}</dd>
              </div>
            </dl>
          </section>
        ))}
      </div>
      <h2 className="section-title">{t('Relay receipts', 'Relay 回执')}</h2>
      <section className="panel" aria-label={t('Delivery status', '通知状态')}>
        <div className="panel-head">
          <RadioTower size={19} />
          <h3>{t('Policy updates', '策略变更')}</h3>
          {deliveries.retrying > 0 && (
            <span className="badge warning">{t('Retry scheduled', '等待重试')}</span>
          )}
        </div>
        <dl>
          <div>
            <dt>{t('Acknowledged', '已确认')}</dt>
            <dd>{format(deliveries.acknowledged)}</dd>
          </div>
          <div>
            <dt>{t('Awaiting delivery', '待发送')}</dt>
            <dd>{format(deliveries.pending)}</dd>
          </div>
          <div>
            <dt>{t('Awaiting retry', '待重试')}</dt>
            <dd>{format(deliveries.retrying)}</dd>
          </div>
        </dl>
      </section>
      <p className="network-footnote">
        {t(
          'Each network is counted once per Relay. Pending withdrawals include deleted networks.',
          '每个私网在承载它的各个 Relay 上各计一次。待确认撤销也包含已删除的私网。',
        )}
      </p>
    </div>
  )
}

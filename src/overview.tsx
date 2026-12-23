import { Activity, Network, Server, Users, Monitor, UserRoundX, TerminalSquare } from 'lucide-react'
import type { Overview } from './api'
import { type Text, dateTime } from './text'

export function Summary({ data, t }: { data: Overview; t: Text }) {
  const { accounts, relay, agents } = data
  const cards = [
    { icon: Users, label: t('Active accounts', '启用账户'), value: accounts.active },
    { icon: UserRoundX, label: t('Suspended', '已暂停'), value: accounts.suspended },
    { icon: TerminalSquare, label: t('Ready terminals', '就绪终端'), value: relay.ready },
    { icon: Monitor, label: t('Online agents', '在线 Agent'), value: agents.online },
  ]
  return (
    <>
      <div className="stamp">
        <Activity size={15} />
        {t('Last checked', '最近检查')} {dateTime(t, data.updated_at)}
      </div>
      <div className="metrics">
        {cards.map(({ icon: Icon, label, value }) => (
          <section className="metric" key={label}>
            <div>
              <Icon size={17} />
              {label}
            </div>
            <strong>{value.toLocaleString()}</strong>
          </section>
        ))}
      </div>
      <h2 className="section-title">{t('Control services', '控制服务')}</h2>
      <div className="services">
        <section className="panel">
          <div className="panel-head">
            <Network size={20} />
            <h3>Relay</h3>
            <span className={'badge ' + (relay.connected ? 'positive' : '')}>
              {!relay.configured
                ? t('Not configured', '未配置')
                : relay.connected
                  ? t('Connected', '已连接')
                  : t('Disconnected', '已断开')}
            </span>
          </div>
          <dl>
            <div>
              <dt>{t('Awaiting connection', '等待连接')}</dt>
              <dd>{relay.pending}</dd>
            </div>
            <div>
              <dt>{t('Ready', '就绪')}</dt>
              <dd>{relay.ready}</dd>
            </div>
            <div>
              <dt>{t('Closing', '关闭中')}</dt>
              <dd>{relay.closing}</dd>
            </div>
          </dl>
        </section>
        <section className="panel">
          <div className="panel-head">
            <Server size={20} />
            <h3>Agent</h3>
            <span className={'badge ' + (agents.configured ? 'positive' : '')}>
              {agents.configured ? t('Pairing enabled', '允许配对') : t('Pairing off', '配对关闭')}
            </span>
          </div>
          <dl>
            <div>
              <dt>{t('Bound installations', '有效安装')}</dt>
              <dd>{agents.bound}</dd>
            </div>
            <div>
              <dt>{t('Online', '在线')}</dt>
              <dd>{agents.online}</dd>
            </div>
            <div>
              <dt>{t('Offline', '离线')}</dt>
              <dd>{agents.bound - agents.online}</dd>
            </div>
          </dl>
        </section>
      </div>
    </>
  )
}

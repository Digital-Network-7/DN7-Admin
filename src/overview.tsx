import { Activity, Network, Server, Users, Monitor, UserRoundX, TerminalSquare } from 'lucide-react'
import type { Overview } from './api'
import type { Text } from './text'
import { utcLabel } from './utc'

export function Summary({ data, t }: { data: Overview; t: Text }) {
  const { accounts, relay, agents } = data
  const file = 'file_relay' in data ? data.file_relay : undefined
  const control = 'pairing_available' in agents ? agents.configured : undefined
  const pairing = 'pairing_available' in agents ? agents.pairing_available : undefined
  const badge = (label: string, positive = false) => (
    <span className={'badge ' + (positive ? 'positive' : '')}>{label}</span>
  )
  const unknown = badge(t('Unknown', '未知'))
  function connectivity(state?: { configured: boolean; connected: boolean }) {
    if (!state) return unknown
    if (!state.configured) return badge(t('Not configured', '未配置'))
    return state.connected
      ? badge(t('Connected', '已连接'), true)
      : badge(t('Disconnected', '已断开'))
  }
  function availability(state?: boolean) {
    if (state === undefined) return unknown
    return state ? badge(t('Available', '可用'), true) : badge(t('Unavailable', '不可用'))
  }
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
        {t('Last checked', '最近检查')} {utcLabel(data.updated_at)}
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
          </div>
          <dl>
            <div>
              <dt>{t('Terminal control', '终端控制')}</dt>
              <dd>{connectivity(relay)}</dd>
            </div>
            <div>
              <dt>{t('File control', '文件传输控制')}</dt>
              <dd>{connectivity(file)}</dd>
            </div>
            <div>
              <dt>{t('Terminals waiting', '等待连接的终端')}</dt>
              <dd>{relay.pending}</dd>
            </div>
            <div>
              <dt>{t('Terminals ready', '就绪的终端')}</dt>
              <dd>{relay.ready}</dd>
            </div>
            <div>
              <dt>{t('Terminals closing', '关闭中的终端')}</dt>
              <dd>{relay.closing}</dd>
            </div>
          </dl>
        </section>
        <section className="panel">
          <div className="panel-head">
            <Server size={20} />
            <h3>Agent</h3>
          </div>
          <dl>
            <div>
              <dt>{t('Agent control', 'Agent 控制')}</dt>
              <dd>{availability(control)}</dd>
            </div>
            <div>
              <dt>{t('New pairing', '新设备配对')}</dt>
              <dd>{availability(pairing)}</dd>
            </div>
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

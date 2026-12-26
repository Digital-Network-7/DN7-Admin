import {
  Activity,
  Clock3,
  Inbox,
  Network,
  Server,
  Users,
  Monitor,
  UserRoundX,
  TerminalSquare,
} from 'lucide-react'
import type { Overview, OverviewHealth } from './api'
import type { Text } from './text'
import { utcLabel } from './utc'

function badge(label: string, tone: 'positive' | 'warning' | '' = '') {
  return <span className={'badge ' + tone}>{label}</span>
}

function ServiceHealth({ health, t }: { health: OverviewHealth; t: Text }) {
  function admission(state: OverviewHealth['terminal_admission']) {
    switch (state) {
      case null:
        return badge(t('No connection', '未连接'))
      case 'legacy':
        return badge(t('Unknown', '未知'))
      case 'ready':
        return badge(t('Accepting', '接收新任务'), 'positive')
      case 'stale':
        return badge(t('Signal expired', '信号已过期'), 'warning')
      case 'stopped':
        return badge(t('Stopped', '已停止接单'), 'warning')
    }
  }
  function clock(state: OverviewHealth['metering_dates']) {
    switch (state) {
      case 'active':
        return badge(t('Passed', '校验通过'), 'positive')
      case 'paused':
        return badge(t('Paused', '已暂停'), 'warning')
      case 'disabled':
        return badge(t('Disabled', '未启用'))
    }
  }
  const paused = health.agent_history === 'paused' || health.metering_dates === 'paused'
  const legacy = health.terminal_admission === 'legacy' || health.file_admission === 'legacy'
  return (
    <>
      <section className="panel service-health">
        <div className="panel-head">
          <Inbox size={20} />
          <h3>{t('Relay admission', 'Relay 接单状态')}</h3>
        </div>
        <dl>
          <div>
            <dt>{t('New terminal sessions', '新终端会话')}</dt>
            <dd>{admission(health.terminal_admission)}</dd>
          </div>
          <div>
            <dt>{t('New file tasks', '新文件任务')}</dt>
            <dd>{admission(health.file_admission)}</dd>
          </div>
        </dl>
        <p>
          {legacy
            ? t(
                'Unknown means the connection did not negotiate admission reports.',
                '“未知”表示该连接未协商上报接单状态。',
              )
            : t(
                'Relay reports its availability. Each request still requires authorization.',
                '接单状态由 Relay 上报。每次请求仍需单独授权。',
              )}
        </p>
      </section>
      <section className="panel service-health">
        <div className="panel-head">
          <Clock3 size={20} />
          <h3>{t('Local time checks', '本地时间校验')}</h3>
        </div>
        <dl>
          <div>
            <dt>{t('Agent history', 'Agent 历史写入')}</dt>
            <dd>{clock(health.agent_history)}</dd>
          </div>
          <div>
            <dt>{t('Metering dates', '计量日期归属')}</dt>
            <dd>{clock(health.metering_dates)}</dd>
          </div>
        </dl>
        {paused ? (
          <p role="status">
            {t(
              'Verify the server’s UTC time against an independent source.',
              '请用独立可信来源核准服务器 UTC 时间。',
            )}
          </p>
        ) : (
          <p>
            {t(
              'These checks compare the server’s clock readings.',
              '本地校验仅比较服务器的时钟读数。',
            )}
          </p>
        )}
      </section>
    </>
  )
}

export function Summary({ data, t }: { data: Overview; t: Text }) {
  const { accounts, relay, agents } = data
  const file = 'file_relay' in data ? data.file_relay : undefined
  const control = 'pairing_available' in agents ? agents.configured : undefined
  const pairing = 'pairing_available' in agents ? agents.pairing_available : undefined
  const unknown = badge(t('Unknown', '未知'))
  function connectivity(state?: { configured: boolean; connected: boolean }) {
    if (!state) return unknown
    if (!state.configured) return badge(t('Not configured', '未配置'))
    return state.connected
      ? badge(t('Connected', '已连接'), 'positive')
      : badge(t('Disconnected', '已断开'))
  }
  function availability(state?: boolean) {
    if (state === undefined) return unknown
    return state ? badge(t('Available', '可用'), 'positive') : badge(t('Unavailable', '不可用'))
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
        {'health' in data && <ServiceHealth health={data.health} t={t} />}
      </div>
    </>
  )
}

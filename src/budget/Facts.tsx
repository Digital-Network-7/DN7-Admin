import { grouped, stamp, type Sample } from './model'
import type { Text } from '../text'

export function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="node-facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
export function SampleFacts({ sample, t }: { sample: Sample; t: Text }) {
  return (
    <Facts
      rows={[
        [t('Period starts', '账期开始'), stamp(sample.period_start_ms)],
        [t('Period ends', '账期结束'), stamp(sample.period_end_ms)],
        [t('Reported through', '覆盖至'), stamp(sample.covered_until_ms)],
        [t('Observed at', '观测时间'), stamp(sample.observed_at_ms)],
        [t('Confirmed bytes', '已确认字节'), grouped(sample.confirmed_bytes)],
        [t('Unreported upper bound', '未上报上限'), grouped(sample.unreported_upper_bytes)],
        [t('Outstanding bytes', '未结清字节'), grouped(sample.outstanding_bytes)],
      ]}
    />
  )
}

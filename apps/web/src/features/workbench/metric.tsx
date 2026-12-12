import { Tooltip } from 'antd';
import { listTime, workbenchCopy as copy, type WorkbenchMetric } from '@wms/contracts';
import { formatPackages, formatPercent, formatTonnes } from './display';

function metricParts(metric?: WorkbenchMetric) {
  if (metric?.value == null) return { value: copy.unknown, unit: '' };
  if (metric.unit === '克') return { value: formatTonnes(metric.value), unit: copy.tonnes };
  if (metric.unit === '%') return { value: formatPercent(metric.value), unit: metric.unit };
  return { value: formatPackages(metric.value), unit: metric.unit };
}
export function metricText(metric?: WorkbenchMetric): string {
  const { value, unit } = metricParts(metric);
  return unit ? `${value} ${unit}` : value;
}
export function Metric({ metric, prominent = false }: { metric?: WorkbenchMetric; prominent?: boolean }) {
  const title = metric
    ? `${copy.basis} · ${listTime(metric.period.from)} — ${listTime(metric.period.to)}${metric.reason ? ` · ${metric.reason}` : ''}`
    : copy.failed;
  if (!prominent)
    return (
      <Tooltip trigger={['hover', 'focus']} title={title}>
        <span tabIndex={0}>{metricText(metric)}</span>
      </Tooltip>
    );
  const { value, unit } = metricParts(metric);
  return (
    <Tooltip trigger={['hover', 'focus']} title={title}>
      <span tabIndex={0} className="wms-workbench-kpi-readout">
        <span>{value}</span>
        {unit && (
          <>
            {' '}
            <span className="wms-workbench-kpi-unit">{unit}</span>
          </>
        )}
      </span>
    </Tooltip>
  );
}
export const timeText = (value: string | null) => (value ? listTime(value) : copy.noTime);

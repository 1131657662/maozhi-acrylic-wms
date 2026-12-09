import { Typography } from 'antd';
import type { Analysis } from '@wms/contracts';
import { AnalysisSection } from './analysis-section';
import { dashboardCopy as copy } from './dashboard-copy';

function hourText(value: number | null): string {
  return value === null ? copy.unknown : value.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

function pendingText(pending: NonNullable<NonNullable<Analysis['duration']['data']>['longestPending']>) {
  const kind = pending.kind === 'inbound' ? copy.pendingInbound : copy.pendingOutbound;
  return `${kind} · ${pending.number} · ${hourText(pending.elapsedHours)} ${copy.hours}`;
}

function Metric({ label, value, unit }: { label: string; value: string | number; unit?: string }) {
  return (
    <div className="an-duration-item">
      <span>{label}</span>
      <strong>
        {value}
        {unit ? ` ${unit}` : ''}
      </strong>
    </div>
  );
}

function Exclusions({ rows }: { rows: NonNullable<Analysis['duration']['data']>['exclusions'] }) {
  const visible = rows.filter((row) => row.count > 0);
  return (
    <details className="an-exclusions">
      <summary>{copy.exclusions}</summary>
      {visible.length ? (
        <ul>
          {visible.map((row) => (
            <li key={`${row.kind}-${row.reason}`}>
              {row.kind === 'inbound' ? copy.exclusionInbound : copy.exclusionOutbound} · {row.reason} ·{' '}
              {copy.exclusionsCount(row.count)}
              {row.undatedCount > 0 ? ` · ${copy.exclusionUndated(row.undatedCount)}` : ''}
            </li>
          ))}
        </ul>
      ) : (
        <Typography.Text type="secondary">{copy.noExclusions}</Typography.Text>
      )}
    </details>
  );
}

export function DurationSection({ block }: { block: Analysis['duration'] }) {
  return (
    <AnalysisSection title={copy.duration} block={block}>
      {(data) => (
        <div className="an-duration">
          <div className="an-duration-grid">
            <Metric label={copy.averageInbound} value={hourText(data.inboundAverageHours)} unit={copy.hours} />
            <Metric label={copy.inboundCompleted} value={data.inboundCompleted.toLocaleString('zh-CN')} />
            <Metric label={copy.averageOutbound} value={hourText(data.outboundAverageHours)} unit={copy.hours} />
            <Metric label={copy.outboundCompleted} value={data.outboundCompleted.toLocaleString('zh-CN')} />
          </div>
          <div className="an-duration-pending">
            <Typography.Text strong>{copy.longestPending}：</Typography.Text>
            <Typography.Text>
              {data.longestPending ? pendingText(data.longestPending) : copy.noPending}
            </Typography.Text>
          </div>
          <Exclusions rows={data.exclusions} />
        </div>
      )}
    </AnalysisSection>
  );
}

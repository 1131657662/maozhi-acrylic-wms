import type { ReactNode } from 'react';
import { Tooltip, Typography } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';
import type { Analysis } from '@wms/contracts';
import { dashboardCopy as copy } from './dashboard-copy';
import { changeText, relativeWord, signedTonnesValue, tonnesValue } from './dashboard-format';
import { ReasonTip, SectionMeta, type AnalysisBlock } from './analysis-section';

function KpiCard({
  testId,
  label,
  hint,
  value,
  unit,
  sub,
  reason,
}: {
  testId: string;
  label: string;
  hint?: string;
  value: ReactNode;
  unit?: string;
  sub: ReactNode;
  reason?: string | null;
}) {
  return (
    <div className="an-kpi" data-testid={testId}>
      <div className="an-kpi-label">
        <span>{label}</span>
        {hint && (
          <Tooltip title={hint} trigger={['hover', 'focus']}>
            <button type="button" className="an-meta-info" aria-label={`${label}说明`}>
              <InfoCircleOutlined />
            </button>
          </Tooltip>
        )}
        {reason && <ReasonTip reason={reason} />}
      </div>
      <div className="an-kpi-readout">
        <strong>{value}</strong>
        {unit && <span>{unit}</span>}
      </div>
      <div className="an-kpi-sub">{sub}</div>
    </div>
  );
}

function over90(block: Analysis['aging']): { text: string; reason: string | null } {
  const data = block.data;
  if (block.verification !== 'verified' || !data)
    return { text: copy.unknown, reason: block.reason ?? copy.kpi.over90Unknown };
  const from91 = data.buckets[2],
    from181 = data.buckets[3],
    over365 = data.buckets[4];
  if (
    from91 === null ||
    from181 === null ||
    over365 === null ||
    data.closingGrams === null ||
    data.closingGrams <= 0
  )
    return { text: copy.unknown, reason: copy.kpi.over90Unknown };
  return { text: `${(((from91 + from181 + over365) / data.closingGrams) * 100).toFixed(2)}%`, reason: null };
}

function conclusion(data: Analysis): string {
  const current = data.comparison.verification === 'verified' ? data.comparison.data?.current : undefined;
  const previous = data.comparison.verification === 'verified' ? data.comparison.data?.previous : undefined;
  const closing = data.aging.verification === 'verified' ? data.aging.data?.closingGrams : undefined;
  if (
    !current ||
    !previous ||
    current.inboundGrams === null ||
    current.outboundGrams === null ||
    previous.inboundGrams === null ||
    previous.outboundGrams === null ||
    closing === undefined ||
    closing === null
  )
    return copy.conclusion.incomplete;
  const net = current.inboundGrams - current.outboundGrams;
  const netText =
    net > 0
      ? copy.conclusion.netIn(tonnesValue(net))
      : net < 0
        ? copy.conclusion.netOut(tonnesValue(-net))
        : copy.conclusion.netFlat;
  const inboundWord = relativeWord(current.inboundGrams, previous.inboundGrams);
  const outboundWord = relativeWord(current.outboundGrams, previous.outboundGrams);
  const compared =
    inboundWord === '高于' && outboundWord === '高于'
      ? copy.conclusion.bothHigher
      : inboundWord === '低于' && outboundWord === '低于'
        ? copy.conclusion.bothLower
        : inboundWord === '持平' && outboundWord === '持平'
          ? copy.conclusion.bothFlat
          : inboundWord !== '持平' && outboundWord !== '持平' && inboundWord !== outboundWord
            ? copy.conclusion.mixed
            : `${copy.conclusion.inbound(inboundWord)}、${copy.conclusion.outbound(outboundWord)}`;
  const agingText =
    data.aging.verification === 'verified' ? copy.conclusion.agingVerified : copy.conclusion.agingPending;
  return `${netText}；${compared}；${copy.conclusion.closing(tonnesValue(closing))}，${agingText}。`;
}

export function PeriodKpis({ data }: { data: Analysis }) {
  const current = data.comparison.verification === 'verified' ? data.comparison.data?.current : undefined;
  const previous = data.comparison.verification === 'verified' ? data.comparison.data?.previous : undefined;
  const comparisonReason = data.comparison.verification === 'verified' ? null : data.comparison.reason;
  const agingReason = data.aging.verification === 'verified' ? null : data.aging.reason;
  const inbound = current?.inboundGrams ?? null;
  const outbound = current?.outboundGrams ?? null;
  const net = inbound !== null && outbound !== null ? inbound - outbound : null;
  const closing = data.aging.verification === 'verified' ? (data.aging.data?.closingGrams ?? null) : null;
  const aged = over90(data.aging);
  const verification =
    data.comparison.verification === 'failed' || data.aging.verification === 'failed'
      ? 'failed'
      : data.comparison.verification === 'verified' && data.aging.verification === 'verified'
        ? 'verified'
        : 'unverifiable';
  const meta: AnalysisBlock<unknown> = {
    data: data.comparison.data ?? data.aging.data,
    unit: '克',
    period: { fromDay: data.fromDay, toDay: data.toDay },
    basis: data.basis,
    verification,
    reason: [data.comparison.reason, data.aging.reason].filter(Boolean).join('；') || null,
  };
  return (
    <div className="an-kpi-block">
      <div className="an-kpis" data-testid="analysis-kpis">
        <KpiCard
          testId="analysis-kpi-inbound"
          label={copy.kpi.inbound}
          value={tonnesValue(inbound)}
          unit={copy.tonnes}
          sub={
            <Typography.Text type="secondary">
              {copy.kpi.previous} {changeText(inbound, previous?.inboundGrams ?? null)}
            </Typography.Text>
          }
          reason={comparisonReason}
        />
        <KpiCard
          testId="analysis-kpi-outbound"
          label={copy.kpi.outbound}
          value={tonnesValue(outbound)}
          unit={copy.tonnes}
          sub={
            <Typography.Text type="secondary">
              {copy.kpi.previous} {changeText(outbound, previous?.outboundGrams ?? null)}
            </Typography.Text>
          }
          reason={comparisonReason}
        />
        <KpiCard
          testId="analysis-kpi-net"
          label={copy.kpi.net}
          value={signedTonnesValue(net)}
          unit={copy.tonnes}
          sub={<Typography.Text type="secondary">{copy.kpi.netHint}</Typography.Text>}
          reason={comparisonReason}
        />
        <KpiCard
          testId="analysis-kpi-closing"
          label={copy.kpi.closing}
          hint={copy.kpi.closingHint}
          value={tonnesValue(closing)}
          unit={copy.tonnes}
          sub={
            <Typography.Text type="secondary">
              {copy.kpi.over90} {aged.text}
            </Typography.Text>
          }
          reason={aged.reason ?? agingReason}
        />
      </div>
      <div className="an-conclusion" data-testid="analysis-conclusion">
        <Typography.Text strong>{copy.conclusion.label}：</Typography.Text>
        <Typography.Text>{conclusion(data)}</Typography.Text>
      </div>
      <SectionMeta block={meta} scope={copy.scope.current} />
    </div>
  );
}

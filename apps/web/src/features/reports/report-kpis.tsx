import type { ReactNode } from 'react';
import { Tooltip, theme } from 'antd';
import { Link } from '@umijs/max';
import type { ReportCountVarianceTotals, ReportKpi, ReportSummary } from '@wms/contracts';
import { tonnes, type ReportAgingChart } from '@wms/contracts';
import { QuestionCircleOutlined } from '@ant-design/icons';
import { Card } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { reportKpiCopy as copy } from './report-kpi-copy';

export interface ReportKpiCard {
  key: string;
  label: string;
  value: string;
  detail?: string;
  reason?: string;
  formula?: string;
  tone?: 'default' | 'error' | 'warning';
  href?: string;
}

export function kpisByKey(summary: ReportSummary | undefined): Record<string, ReportKpi> {
  return Object.fromEntries((summary?.kpis ?? []).map((kpi) => [kpi.key, kpi]));
}

export function gramsText(value: number | null | undefined): string {
  return value === null || value === undefined ? copy.unknown : tonnes(value);
}

export function countText(value: number | null | undefined): string {
  return value === null || value === undefined ? copy.unknown : value.toLocaleString('zh-CN');
}

export function kpiValueText(kpi: ReportKpi | undefined): string {
  if (!kpi) return copy.unknown;
  return kpi.value === null ? copy.unknown : kpiText(kpi);
}

function kpiText(kpi: ReportKpi): string {
  switch (kpi.unit) {
    case 'grams':
      return tonnes(kpi.value!);
    case 'ratio':
      return `${(kpi.value! * 100).toFixed(1)}%`;
    case 'times':
      return kpi.value!.toFixed(2);
    case 'days':
      return kpi.value!.toFixed(1);
    case 'packages':
    case 'documents':
    case 'count':
      return kpi.value!.toLocaleString('zh-CN');
  }
}

function CardItem({ card }: { card: ReportKpiCard }) {
  const { token } = theme.useToken();
  const value = (
    <strong
      data-kpi-value
      style={{
        fontSize: token.fontSizeHeading4,
        fontVariantNumeric: 'tabular-nums',
        color: card.tone === 'error' ? token.colorError : card.tone === 'warning' ? token.colorWarning : token.colorText,
      }}
    >
      {card.value}
    </strong>
  );
  return (
    <div data-kpi-key={card.key}>
      <Card padding="compact">
        <div style={{ display: 'grid', gap: spacing[4], minWidth: 0 }}>
          <span
            style={{
              color: token.colorTextSecondary,
              fontSize: token.fontSizeSM,
              display: 'inline-flex',
              alignItems: 'center',
              gap: spacing[4],
            }}
          >
            {card.label}
            {card.formula && (
              <Tooltip title={card.formula} trigger={['hover', 'focus']}>
                <span tabIndex={0} aria-label={`${card.label} · ${copy.formula}`}>
                  <QuestionCircleOutlined />
                </span>
              </Tooltip>
            )}
          </span>
          {card.href ? <Link to={card.href}>{value}</Link> : value}
          {card.detail && (
            <span style={{ color: token.colorTextTertiary, fontSize: token.fontSizeSM }}>{card.detail}</span>
          )}
          {card.reason && (
            <Tooltip title={card.reason} trigger={['hover', 'focus']}>
              <span
                tabIndex={0}
                style={{ color: token.colorWarning, fontSize: token.fontSizeSM }}
                aria-label={copy.reason}
              >
                {copy.reason}
              </span>
            </Tooltip>
          )}
        </div>
      </Card>
    </div>
  );
}

export function ReportKpiCards({
  cards,
  label = copy.label,
  testId = 'report-kpi-cards',
  extra,
}: {
  cards: ReportKpiCard[];
  label?: ReactNode;
  testId?: string;
  extra?: ReactNode;
}) {
  return (
    <section
      aria-label={typeof label === 'string' ? label : copy.label}
      data-testid={testId}
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${cards.length}, minmax(0, 1fr))`,
        gap: spacing[16],
        minWidth: 0,
      }}
    >
      {cards.map((card) => (
        <CardItem key={card.key} card={card} />
      ))}
      {extra}
    </section>
  );
}

/** 出入库明细 4 个结论：入库（单/包/吨）、出库（单/包/吨）、净入库、对账差额。 */
export function detailKpiCards(
  summary: ReportSummary | undefined,
  hrefs: { inbound: string; outbound: string; all: string },
): ReportKpiCard[] {
  const kpis = kpisByKey(summary);
  const detail = (documentKey: string, packageKey: string, gramKey: string) =>
    `${countText(kpis[documentKey]?.value)} ${copy.documents} · ${countText(kpis[packageKey]?.value)} ${copy.packages} · ${gramsText(kpis[gramKey]?.value)} ${copy.tonnes}`;
  const difference = kpis.differenceGrams;
  const differenceValue = difference?.value ?? null;
  return [
    {
      key: 'inbound',
      label: copy.inbound,
      value: gramsText(kpis.inboundGrams?.value),
      detail: detail('inboundDocuments', 'inboundPackages', 'inboundGrams'),
      formula: copy.inboundFormula,
      href: hrefs.inbound,
    },
    {
      key: 'outbound',
      label: copy.outbound,
      value: gramsText(kpis.outboundGrams?.value),
      detail: detail('outboundDocuments', 'outboundPackages', 'outboundGrams'),
      formula: copy.outboundFormula,
      href: hrefs.outbound,
    },
    {
      key: 'netGrams',
      label: copy.net,
      value: gramsText(kpis.netGrams?.value),
      detail: copy.netFormula,
      formula: copy.netFormula,
      href: hrefs.all,
    },
    {
      key: 'differenceGrams',
      label: copy.difference,
      value: gramsText(differenceValue),
      detail:
        differenceValue === null
          ? (difference?.reason ?? copy.differenceReason)
          : differenceValue === 0
            ? copy.differenceBalanced
            : copy.differenceFound,
      reason: difference?.reason,
      formula: copy.differenceFormula,
      tone: differenceValue !== null && differenceValue !== 0 ? 'error' : 'default',
      href: '#report-reconciliation',
    },
  ];
}

/** 收发存汇总 5 个结论：入库/出库/净入库/期末/对账差额（未知不补 0）。 */
export function stockSummaryKpiCards(
  summary: ReportSummary | undefined,
  hrefs: { inbound: string; outbound: string; all: string; closing: string },
): ReportKpiCard[] {
  const kpis = kpisByKey(summary);
  const card = (
    key: string,
    label: string,
    href: string,
    tone?: ReportKpiCard['tone'],
  ): ReportKpiCard => ({
    key,
    label,
    value: kpiValueText(kpis[key]),
    detail: kpis[key]?.reason,
    reason: kpis[key]?.reason,
    formula:
      key === 'inboundGrams'
        ? copy.inboundFormula
        : key === 'outboundGrams'
          ? copy.outboundFormula
          : key === 'netGrams'
            ? copy.netFormula
            : key === 'closingGrams'
              ? copy.closingFormula
              : copy.differenceFormula,
    href,
    ...(tone ? { tone } : {}),
  });
  const difference = kpis.differenceGrams;
  const differenceValue = difference?.value ?? null;
  return [
    card('inboundGrams', copy.inbound, hrefs.inbound),
    card('outboundGrams', copy.outbound, hrefs.outbound),
    card('netGrams', copy.net, hrefs.all),
    card('closingGrams', copy.closing, hrefs.closing),
    {
      key: 'differenceGrams',
      label: copy.difference,
      value: kpiValueText(difference),
      detail: differenceValue === null ? difference?.reason : differenceValue === 0 ? copy.differenceBalanced : copy.differenceFound,
      reason: difference?.reason,
      formula: copy.differenceFormula,
      tone: differenceValue !== null && differenceValue !== 0 ? 'error' : 'default',
      href: '#report-reconciliation',
    },
  ];
}

/** 库存流水 4 个结论：本期变动笔数、本期入库、本期出库、期末结存（未知不补 0）。 */
export function journalKpiCards(
  summary: ReportSummary | undefined,
  hrefs: { inbound: string; outbound: string; closing: string },
): ReportKpiCard[] {
  const kpis = kpisByKey(summary);
  const pair = (packagesKey: string, gramsKey: string) =>
    `${countText(kpis[packagesKey]?.value)} ${copy.packages} · ${gramsText(kpis[gramsKey]?.value)} ${copy.tonnes}`;
  return [
    {
      key: 'movementCount',
      label: copy.journalMovementCount,
      value: countText(kpis.movementCount?.value),
      detail: copy.journalMovementCountDetail,
      formula: copy.journalMovementCountFormula,
    },
    {
      key: 'inboundGrams',
      label: copy.journalInbound,
      value: gramsText(kpis.inboundGrams?.value),
      detail: pair('inboundPackages', 'inboundGrams'),
      formula: copy.inboundFormula,
      href: hrefs.inbound,
    },
    {
      key: 'outboundGrams',
      label: copy.journalOutbound,
      value: gramsText(kpis.outboundGrams?.value),
      detail: pair('outboundPackages', 'outboundGrams'),
      formula: copy.outboundFormula,
      href: hrefs.outbound,
    },
    {
      key: 'closingGrams',
      label: copy.journalClosing,
      value: gramsText(kpis.closingGrams?.value),
      detail: pair('closingPackages', 'closingGrams'),
      reason: kpis.closingGrams?.reason,
      formula: copy.journalClosingFormula,
      href: hrefs.closing,
    },
  ];
}

/** 库存库龄 4 个结论：截止库存、超 90 天占比、不可归龄、可归龄覆盖率（未知不补 0/不推测）。 */
export function agingKpiCards(
  summary: ReportSummary | undefined,
  chart: ReportAgingChart | undefined,
  hrefs: { over90?: string; unaged?: string },
): ReportKpiCard[] {
  const kpis = kpisByKey(summary);
  return [
    {
      key: 'closingGrams',
      label: copy.agingClosing,
      value: gramsText(kpis.closingGrams?.value),
      reason: kpis.closingGrams?.reason,
      formula: copy.agingClosingFormula,
    },
    {
      key: 'over90',
      label: copy.agingOver90,
      value: chart?.over90Percent == null ? copy.unknown : `${chart.over90Percent}%`,
      detail:
        kpis.over90Grams?.value == null
          ? copy.agingOver90DetailUnknown
          : `${gramsText(kpis.over90Grams.value)} ${copy.tonnes}`,
      reason: kpis.over90Grams?.reason,
      formula: copy.agingOver90Formula,
      ...(hrefs.over90 ? { href: hrefs.over90 } : {}),
    },
    {
      key: 'unagedGrams',
      label: copy.agingUnaged,
      value: gramsText(kpis.unagedGrams?.value),
      reason: kpis.unagedGrams?.reason,
      formula: copy.agingUnagedFormula,
      ...(hrefs.unaged ? { href: hrefs.unaged } : {}),
    },
    {
      key: 'coverage',
      label: copy.agingCoverage,
      value: kpiValueText(kpis.coverage),
      detail: kpis.coverage?.value == null ? undefined : copy.agingCoverageDetail,
      reason: kpis.coverage?.reason,
      formula: copy.agingCoverageFormula,
    },
  ];
}

/** 周转率 4 个结论：周转次数、周转天数、净出库吨、平均库存吨（未知不补 0，保留原因）。 */
export function turnoverKpiCards(
  summary: ReportSummary | undefined,
  hrefs: { details: string },
): ReportKpiCard[] {
  const kpis = kpisByKey(summary);
  return [
    {
      key: 'turns',
      label: copy.turnoverTurns,
      value: kpiValueText(kpis.turns),
      reason: kpis.turns?.reason,
      formula: copy.turnoverTurnsFormula,
      href: hrefs.details,
    },
    {
      key: 'turnoverDays',
      label: copy.turnoverDays,
      value: kpiValueText(kpis.turnoverDays),
      reason: kpis.turnoverDays?.reason,
      formula: copy.turnoverDaysFormula,
      href: hrefs.details,
    },
    {
      key: 'netOutboundGrams',
      label: copy.turnoverNetOutbound,
      value: gramsText(kpis.netOutboundGrams?.value),
      reason: kpis.netOutboundGrams?.reason,
      formula: copy.outboundFormula,
      href: hrefs.details,
    },
    {
      key: 'averageInventoryGrams',
      label: copy.turnoverAverageInventory,
      value: gramsText(kpis.averageInventoryGrams?.value),
      reason: kpis.averageInventoryGrams?.reason,
      formula: copy.turnoverAverageFormula,
    },
  ];
}

/** 盘点差异 4 个结论：差异包数/吨数（含盘盈盘亏分项）、有差异行（带准确率）、未确认盘点单。 */
export function varianceKpiCards(
  summary: ReportSummary | undefined,
  totals: ReportCountVarianceTotals | undefined,
  hrefs: { all: string },
): ReportKpiCard[] {
  const kpis = kpisByKey(summary),
    splitPackages = `盘盈 ${countText(totals?.surplusPackages)} · 盘亏 ${countText(
      totals ? Math.abs(totals.shortagePackages) : undefined,
    )}`,
    splitGrams = `盘盈 ${gramsText(totals?.surplusGrams)} ${copy.tonnes} · 盘亏 ${gramsText(
      totals ? Math.abs(totals.shortageGrams) : undefined,
    )} ${copy.tonnes}`;
  return [
    {
      key: 'differencePackages',
      label: copy.varianceDifferencePackages,
      value: countText(kpis.differencePackages?.value),
      detail: splitPackages,
      reason: kpis.differencePackages?.reason,
      formula: copy.varianceDifferenceFormula,
    },
    {
      key: 'differenceGrams',
      label: copy.varianceDifferenceGrams,
      value: gramsText(kpis.differenceGrams?.value),
      detail: splitGrams,
      reason: kpis.differenceGrams?.reason,
      formula: copy.varianceDifferenceFormula,
    },
    {
      key: 'differenceLines',
      label: copy.varianceDifferenceLines,
      value: countText(kpis.differenceLines?.value),
      detail: kpis.differenceLines?.detail,
      reason: kpis.differenceLines?.reason,
      formula: copy.varianceLinesFormula,
      href: hrefs.all,
    },
    {
      key: 'unconfirmedDocuments',
      label: copy.varianceUnconfirmed,
      value: countText(kpis.unconfirmedDocuments?.value),
      reason: kpis.unconfirmedDocuments?.reason,
      formula: copy.varianceUnconfirmedFormula,
    },
  ];
}

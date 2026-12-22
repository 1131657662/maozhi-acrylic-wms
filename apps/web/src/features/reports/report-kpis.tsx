import type { ReactNode } from 'react';
import { Tooltip, theme } from 'antd';
import { Link } from '@umijs/max';
import type {
  ReportBalance,
  ReportCountVarianceTotals,
  ReportKpi,
  ReportSummary,
} from '@wms/contracts';
import type { ReportAgingChart } from '@wms/contracts';
import { QuestionCircleOutlined } from '@ant-design/icons';
import { spacing } from '../../theme/design-tokens';
import { reportKpiCopy as copy } from './report-kpi-copy';
import {
  detailQuantityDetail,
  formatInteger,
  formatOver90Grams,
  formatPercentRatio,
  formatTonnesGrams,
  formatTurnoverCount,
  formatTurnoverDays,
  kpiCountText,
  kpiGramsWithUnit,
  kpiLinkLabel,
} from './report-kpi-format';

/** P20 独立审查 06：重量主值标题明确吨单位，视觉与可访问名一致。 */
const withTonLabel = (label: string) => `${label}（${copy.tonnes}）`;

export interface ReportKpiCard {
  key: string;
  label: string;
  value: string;
  detail?: string;
  reason?: string;
  formula?: string;
  tone?: 'default' | 'error' | 'warning' | 'muted';
  href?: string;
  /** N17/A7：链接可访问名须包含指标名 + 单位 + 方向/范围。 */
  ariaLabel?: string;
}

export function kpisByKey(summary: ReportSummary | undefined): Record<string, ReportKpi> {
  return Object.fromEntries((summary?.kpis ?? []).map((kpi) => [kpi.key, kpi]));
}

export function gramsText(value: number | null | undefined): string {
  return value === null || value === undefined ? copy.unknown : formatTonnesGrams(value);
}

export function countText(value: number | null | undefined): string {
  return value === null || value === undefined ? copy.unknown : kpiCountText(value);
}

export function kpiValueText(kpi: ReportKpi | undefined): string {
  if (!kpi) return copy.unknown;
  return kpi.value === null ? copy.unknown : kpiText(kpi);
}

function kpiText(kpi: ReportKpi): string {
  switch (kpi.unit) {
    case 'grams':
      return formatTonnesGrams(kpi.value!);
    case 'ratio':
      return formatPercentRatio(kpi.value!);
    case 'times':
      return formatTurnoverCount(kpi.value!);
    case 'days':
      return formatTurnoverDays(kpi.value!);
    case 'packages':
    case 'documents':
    case 'count':
      return formatInteger(kpi.value!);
  }
}

function MetricItem({ card, divider }: { card: ReportKpiCard; divider: boolean }) {
  const { token } = theme.useToken();
  const valueColor =
    card.tone === 'error'
      ? token.colorError
      : card.tone === 'warning'
        ? token.colorWarning
        : card.tone === 'muted'
          ? token.colorTextTertiary
          : token.colorText;
  const value = (
    <strong
      data-kpi-value
      style={{
        fontSize: token.fontSizeHeading4,
        lineHeight: token.lineHeightHeading4,
        fontWeight: token.fontWeightStrong,
        fontVariantNumeric: 'tabular-nums',
        color: valueColor,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        display: 'block',
      }}
    >
      {card.value}
    </strong>
  );
  return (
    <div
      data-kpi-key={card.key}
      style={{
        flex: '1 1 0',
        minWidth: 0,
        padding: `${spacing[4]}px ${spacing[16]}px`,
        borderInlineEnd: divider ? `1px solid ${token.colorBorderSecondary}` : undefined,
        display: 'grid',
        gap: 0,
        alignContent: 'start',
      }}
    >
      <span
        style={{
          color: token.colorTextSecondary,
          fontSize: token.fontSizeSM,
          lineHeight: '18px',
          display: 'inline-flex',
          alignItems: 'center',
          gap: spacing[4],
          whiteSpace: 'nowrap',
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
      {card.href ? (
        <Link
          to={card.href}
          aria-label={card.ariaLabel ?? kpiLinkLabel(card.label, card.value, copy.viewLabel)}
        >
          {value}
        </Link>
      ) : (
        value
      )}
      {card.detail && (
        <span
          style={{
            color: token.colorTextTertiary,
            fontSize: token.fontSizeSM,
            lineHeight: '18px',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {card.detail}
        </span>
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
  );
}

/**
 * P18 紧凑指标/合计条：替代 P9 的等权大卡；一行指标 + 可选结论/说明/警示。
 * 保留 `report-kpi-cards`、`data-kpi-key`、`data-kpi-value` 测试挂钩；不在条内放可聚焦按钮（图表页断言无按钮）。
 */
export function ReportMetricBand({
  metrics,
  verdict,
  chips,
  note,
  footer,
  extra,
  compact = false,
  label = copy.label,
  testId = 'report-kpi-cards',
}: {
  metrics: ReportKpiCard[];
  verdict?: ReactNode;
  chips?: ReactNode;
  note?: ReactNode;
  footer?: ReactNode;
  extra?: ReactNode;
  /** P20 F-01：仅库龄等需保住首屏行数的页面收拢与外层间距（不改内部字号/信息）。 */
  compact?: boolean;
  label?: string;
  testId?: string;
}) {
  const { token } = theme.useToken();
  return (
    <section
      aria-label={label}
      data-testid={testId}
      style={{
        display: 'grid',
        gap: 0,
        minWidth: 0,
        background: token.colorBgContainer,
        border: `1px solid ${token.colorBorderSecondary}`,
        borderRadius: token.borderRadiusLG,
        marginBottom: compact ? spacing[4] : spacing[8],
        overflow: 'hidden',
      }}
    >
      {(verdict || chips || note) && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: spacing[8],
            padding: `${spacing[4]}px ${spacing[16]}px`,
            borderBottom: `1px solid ${token.colorBorderSecondary}`,
            minWidth: 0,
          }}
        >
          {verdict && (
            <span style={{ fontSize: token.fontSizeLG, fontWeight: token.fontWeightStrong }}>{verdict}</span>
          )}
          {chips}
          {note && (
            <span
              style={{
                marginInlineStart: 'auto',
                color: token.colorTextTertiary,
                fontSize: token.fontSizeSM,
                lineHeight: token.lineHeightSM,
              }}
            >
              {note}
            </span>
          )}
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', minWidth: 0 }}>
        {metrics.map((card, index) => (
          <MetricItem key={card.key} card={card} divider={index < metrics.length - 1} />
        ))}
      </div>
      {footer && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: spacing[8],
            padding: `${spacing[4]}px ${spacing[16]}px`,
            borderTop: `1px solid ${token.colorBorderSecondary}`,
            color: token.colorTextSecondary,
            fontSize: token.fontSizeSM,
            lineHeight: token.lineHeightSM,
          }}
        >
          {footer}
        </div>
      )}
      {extra}
    </section>
  );
}

/** 出入库明细 4 项：入库（单/包/吨）、出库（单/包/吨）、净入库、对账差额。 */
export function detailMetricCards(
  summary: ReportSummary | undefined,
  hrefs: { inbound: string; outbound: string; all: string },
): ReportKpiCard[] {
  const kpis = kpisByKey(summary);
  const detail = (documentsKey: string, packageKey: string) =>
    detailQuantityDetail(kpis[documentsKey]?.value, kpis[packageKey]?.value);
  const difference = kpis.differenceGrams;
  const differenceValue = difference?.value ?? null;
  const inboundValue = kpiGramsWithUnit(kpis.inboundGrams?.value);
  const outboundValue = kpiGramsWithUnit(kpis.outboundGrams?.value);
  const netValue = kpiGramsWithUnit(kpis.netGrams?.value);
  const differenceText = kpiGramsWithUnit(differenceValue);
  return [
    {
      key: 'inbound',
      label: copy.inbound,
      value: inboundValue,
      detail: detail('inboundDocuments', 'inboundPackages'),
      formula: copy.inboundFormula,
      href: hrefs.inbound,
      ariaLabel: kpiLinkLabel(copy.inboundTonnes, inboundValue, `查看入库明细（含撤销）`),
    },
    {
      key: 'outbound',
      label: copy.outbound,
      value: outboundValue,
      detail: detail('outboundDocuments', 'outboundPackages'),
      formula: copy.outboundFormula,
      href: hrefs.outbound,
      ariaLabel: kpiLinkLabel(copy.outboundTonnes, outboundValue, '查看出库明细（含撤销）'),
    },
    {
      key: 'netGrams',
      label: copy.net,
      value: netValue,
      detail: copy.netFormula,
      formula: copy.netFormula,
      href: hrefs.all,
      ariaLabel: kpiLinkLabel(copy.net, netValue, '查看全部方向明细'),
    },
    {
      key: 'differenceGrams',
      label: copy.difference,
      value: differenceText,
      detail:
        differenceValue === null
          ? (difference?.reason ?? '期初和期末数量暂时无法核实，请核对相关记录')
          : differenceValue === 0
            ? '期末与计算值一致'
            : '查看对账与原因',
      reason: difference?.reason,
      formula: copy.differenceFormula,
      tone: differenceValue !== null && differenceValue !== 0 ? 'error' : 'default',
      href: '#report-reconciliation',
      ariaLabel: kpiLinkLabel(copy.difference, differenceText, '查看对账与原因'),
    },
  ];
}

/** 收发存汇总 5 项：期初/入库/出库/调整/期末（差额在期末副标题；期初/调整/期末取同响应全范围对账）。 */
export function stockSummaryMetricCards(
  summary: ReportSummary | undefined,
  reconciliation: ReportBalance | undefined,
  hrefs: { inbound: string; outbound: string; all: string; closing: string },
): ReportKpiCard[] {
  const kpis = kpisByKey(summary);
  const balance = summary?.reconciliation ?? reconciliation;
  const quantity = (grams: number | null | undefined, packages: number | null | undefined) => ({
    value: gramsText(grams),
    detail:
      grams === null || grams === undefined ? '暂时无法核实' : copy.packagesDetail(countText(packages)),
  });
  const difference = balance?.differenceGrams ?? null;
  const withTon = (value: string) => (value === copy.unknown ? copy.unknown : `${value} ${copy.tonnes}`);
  const inbound = quantity(
    balance?.inboundGrams ?? kpis.inboundGrams?.value,
    balance?.inboundPackages,
  );
  const outbound = quantity(
    balance?.outboundGrams ?? kpis.outboundGrams?.value,
    balance?.outboundPackages,
  );
  const adjustment = quantity(balance?.adjustmentGrams, balance?.adjustmentPackages);
  const closingValue = gramsText(balance?.closingGrams);
  return [
    {
      key: 'openingGrams',
      label: withTonLabel(copy.opening),
      ...quantity(balance?.openingGrams, balance?.openingPackages),
      reason: balance?.openingGrams == null ? '暂时无法核实期初数量。请核对上期末库存和相关流水。' : undefined,
      formula: copy.openingFormula,
    },
    {
      key: 'inboundGrams',
      label: withTonLabel(copy.inbound),
      ...inbound,
      formula: copy.inboundFormula,
      href: hrefs.inbound,
      ariaLabel: kpiLinkLabel(withTonLabel(copy.inbound), withTon(inbound.value), '查看入库明细'),
    },
    {
      key: 'outboundGrams',
      label: withTonLabel(copy.outbound),
      ...outbound,
      formula: copy.outboundFormula,
      href: hrefs.outbound,
      ariaLabel: kpiLinkLabel(withTonLabel(copy.outbound), withTon(outbound.value), '查看出库明细'),
    },
    {
      key: 'adjustmentGrams',
      label: withTonLabel(copy.adjustment),
      ...adjustment,
      reason: balance?.adjustmentGrams == null ? '现有记录无法核实本期调整量。请核对库存调整和盘点记录。' : undefined,
      formula: copy.adjustmentFormula,
      href: hrefs.all,
      ariaLabel: kpiLinkLabel(
        withTonLabel(copy.adjustment),
        withTon(adjustment.value),
        '查看全部方向明细',
      ),
    },
    {
      key: 'closingGrams',
      label: withTonLabel(copy.closing),
      value: closingValue,
      detail:
        difference === null
          ? '差额 —'
          : `差额 ${gramsText(difference)} ${copy.tonnes}`,
      reason: balance?.closingGrams == null ? '暂时无法核实期末库存。请核对期初、本期收发和调整记录。' : undefined,
      formula: copy.closingFormula,
      href: hrefs.closing,
      tone: difference !== null && difference !== 0 ? 'error' : 'default',
      ariaLabel: kpiLinkLabel(withTonLabel(copy.closing), withTon(closingValue), '查看库存库龄'),
    },
  ];
}

/** 库存流水 4 项：本期变动笔数、本期入库、本期出库、期末结存。 */
export function journalMetricCards(
  summary: ReportSummary | undefined,
  hrefs: { inbound: string; outbound: string; closing: string },
): ReportKpiCard[] {
  const kpis = kpisByKey(summary);
  // P20 独立审查 06：主值已为吨，副行只保留包数，不重复同一吨数。
  const packagesDetail = (packagesKey: string) =>
    `${countText(kpis[packagesKey]?.value)} ${copy.packages}`;
  const withTon = (value: string) => (value === copy.unknown ? copy.unknown : `${value} ${copy.tonnes}`);
  const inboundValue = gramsText(kpis.inboundGrams?.value);
  const outboundValue = gramsText(kpis.outboundGrams?.value);
  const closingValue = gramsText(kpis.closingGrams?.value);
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
      label: withTonLabel(copy.journalInbound),
      value: inboundValue,
      detail: packagesDetail('inboundPackages'),
      formula: copy.inboundFormula,
      href: hrefs.inbound,
      ariaLabel: kpiLinkLabel(withTonLabel(copy.journalInbound), withTon(inboundValue), '查看入库明细'),
    },
    {
      key: 'outboundGrams',
      label: withTonLabel(copy.journalOutbound),
      value: outboundValue,
      detail: packagesDetail('outboundPackages'),
      formula: copy.outboundFormula,
      href: hrefs.outbound,
      ariaLabel: kpiLinkLabel(
        withTonLabel(copy.journalOutbound),
        withTon(outboundValue),
        '查看出库明细',
      ),
    },
    {
      key: 'closingGrams',
      label: withTonLabel(copy.journalClosing),
      value: closingValue,
      detail: packagesDetail('closingPackages'),
      reason: kpis.closingGrams?.reason,
      formula: copy.journalClosingFormula,
      href: hrefs.closing,
      ariaLabel: kpiLinkLabel(withTonLabel(copy.journalClosing), withTon(closingValue), '查看库存库龄'),
    },
  ];
}

/** 库存库龄 4 项：截止库存、超 90 天占比、不可归龄、可归龄覆盖率（未知不补 0/不推测）。 */
export function agingMetricCards(
  summary: ReportSummary | undefined,
  chart: ReportAgingChart | undefined,
  hrefs: { over90?: string; unaged?: string },
): ReportKpiCard[] {
  const kpis = kpisByKey(summary);
  // 全精度：由超 90 天克数与截止库存直接计算占比，最后展示 1 位小数。
  const over90Known =
    kpis.over90Grams?.value != null &&
    chart?.closingGrams != null &&
    chart.closingGrams > 0;
  const over90Value = over90Known
    ? formatOver90Grams(kpis.over90Grams?.value, chart?.closingGrams)
    : copy.unknown;
  const unagedValue = gramsText(kpis.unagedGrams?.value);
  const withTon = (value: string) => (value === copy.unknown ? copy.unknown : `${value} ${copy.tonnes}`);
  return [
    {
      key: 'closingGrams',
      label: withTonLabel(copy.agingClosing),
      value: gramsText(kpis.closingGrams?.value),
      reason: kpis.closingGrams?.reason,
      formula: copy.agingClosingFormula,
    },
    {
      key: 'over90',
      label: copy.agingOver90,
      value: over90Value,
      detail:
        kpis.over90Grams?.value == null
          ? copy.agingOver90DetailUnknown
          : `${gramsText(kpis.over90Grams.value)} ${copy.tonnes}`,
      reason: kpis.over90Grams?.reason,
      formula: copy.agingOver90Formula,
      ...(hrefs.over90 ? { href: hrefs.over90 } : {}),
      ...(hrefs.over90
        ? { ariaLabel: kpiLinkLabel(copy.agingOver90, over90Value, '查看存在超 90 天库存的库龄') }
        : {}),
      tone: !over90Known ? 'muted' : 'default',
    },
    {
      key: 'unagedGrams',
      label: withTonLabel(copy.agingUnaged),
      value: unagedValue,
      reason: kpis.unagedGrams?.reason,
      formula: copy.agingUnagedFormula,
      ...(hrefs.unaged ? { href: hrefs.unaged } : {}),
      ...(hrefs.unaged
        ? {
            ariaLabel: kpiLinkLabel(
              withTonLabel(copy.agingUnaged),
              withTon(unagedValue),
              '查看存在不可归龄库存的库龄',
            ),
          }
        : {}),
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

/** 周转率 4 项整体 KPI：周转次数、周转天数、净出库吨、平均库存吨（未知不补 0，保留原因）。 */
export function turnoverMetricCards(
  summary: ReportSummary | undefined,
  hrefs: { details: string },
): ReportKpiCard[] {
  const kpis = kpisByKey(summary);
  const turnsValue = kpiValueText(kpis.turns);
  const daysValue = kpiValueText(kpis.turnoverDays);
  const netValue = gramsText(kpis.netOutboundGrams?.value);
  const withTon = (value: string) => (value === copy.unknown ? copy.unknown : `${value} ${copy.tonnes}`);
  const withUnit = (value: string, unit: string) => (value === copy.unknown ? copy.unknown : `${value} ${unit}`);
  return [
    {
      key: 'turns',
      label: copy.turnoverTurns,
      value: turnsValue,
      reason: kpis.turns?.reason,
      formula: copy.turnoverTurnsFormula,
      href: hrefs.details,
      ariaLabel: kpiLinkLabel(copy.turnoverTurns, withUnit(turnsValue, '次'), '查看出库明细'),
    },
    {
      key: 'turnoverDays',
      label: copy.turnoverDays,
      value: daysValue,
      reason: kpis.turnoverDays?.reason,
      formula: copy.turnoverDaysFormula,
      href: hrefs.details,
      ariaLabel: kpiLinkLabel(copy.turnoverDays, withUnit(daysValue, '天'), '查看出库明细'),
    },
    {
      key: 'netOutboundGrams',
      label: withTonLabel(copy.turnoverNetOutbound),
      value: netValue,
      reason: kpis.netOutboundGrams?.reason,
      formula: copy.outboundFormula,
      href: hrefs.details,
      ariaLabel: kpiLinkLabel(withTonLabel(copy.turnoverNetOutbound), withTon(netValue), '查看出库明细'),
    },
    {
      key: 'averageInventoryGrams',
      label: withTonLabel(copy.turnoverAverageInventory),
      value: gramsText(kpis.averageInventoryGrams?.value),
      reason: kpis.averageInventoryGrams?.reason,
      formula: copy.turnoverAverageFormula,
    },
  ];
}

/** 盘点差异 4 项：差异包数/吨数（含盘盈盘亏分项）、有差异行（带准确率）、未确认盘点单。 */
export function varianceMetricCards(
  summary: ReportSummary | undefined,
  totals: ReportCountVarianceTotals | undefined,
): ReportKpiCard[] {
  const kpis = kpisByKey(summary),
    splitPackages = `盘盈 ${countText(totals?.surplusPackages)} · 盘亏 ${countText(
      totals ? Math.abs(totals.shortagePackages) : undefined,
    )}`,
    splitGrams = `盘盈 ${gramsText(totals?.surplusGrams)} ${copy.tonnes} · 盘亏 ${gramsText(
      totals ? Math.abs(totals.shortageGrams) : undefined,
    )} ${copy.tonnes}`;
  const accuracyDetail = totals
    ? totals.accuracy == null
      ? `${countText(totals.totalLines)} 行中 ${countText(totals.differenceLines)} 行 · 准确率不可计算`
      : `${countText(totals.totalLines)} 行中 ${countText(totals.differenceLines)} 行 · 准确率 ${formatPercentRatio(totals.accuracy)}`
    : kpis.differenceLines?.detail;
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
      // N12/P20-27：准确率统一 1 位小数（不沿用服务端 2 位详情文本）。
      detail: accuracyDetail,
      reason: kpis.differenceLines?.reason,
      formula: copy.varianceLinesFormula,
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

/** 兼容保留：旧调用方仍可渲染紧凑指标条。 */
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
    <ReportMetricBand
      metrics={cards}
      label={typeof label === 'string' ? label : copy.label}
      testId={testId}
      extra={extra}
    />
  );
}

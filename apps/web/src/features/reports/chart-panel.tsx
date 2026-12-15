import { useMemo, type ReactNode } from 'react';
import { Alert, theme } from 'antd';
import { Link } from '@umijs/max';
import {
  reportEmptyReasonText,
  tonnes,
  type ReportMonthlyChart,
  type ReportTurnoverChart,
  type ReportAgingChart,
} from '@wms/contracts';
import { Chart } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { monthlyPresentation, turnoverPresentation } from './chart-presentations';
import { chartTheme } from './chart-theme';
import { chartTonnes } from './chart-options';
import { chartCopy as copy } from './chart-copy';
import { reportPageCopy } from './report-page-copy';
import type { ListParams } from '../web-lists/keys';
import { chartDrilldown, reportDrilldown } from './drilldown';
import { openReport } from './navigation';

interface ChartQuery<C> {
  data?: { chart: C; viewToken: string };
  isPending: boolean;
  error: Error | null;
}

/** 期间收发趋势：P18 默认折叠，展开显示与本期对齐的连续月份（Web 显式传 trendMonths=12）。 */
export function ReportTrendPanel({
  query,
  params,
  periodLabel,
}: {
  query: ChartQuery<ReportMonthlyChart>;
  params: ListParams;
  periodLabel: string;
}) {
  const { token } = theme.useToken();
  const chart = query.data?.chart,
    presentation = useMemo(() => monthlyPresentation(chart, token), [chart, token]),
    paramsKey = JSON.stringify(params),
    onPointClick = useMemo(
      () => (event: { name: string; seriesIndex?: number }) =>
        openReport(chartDrilldown('monthly', params, event)),
      [paramsKey],
    );
  const state = query.error
    ? 'error'
    : query.isPending || !query.data
      ? 'loading'
      : chart!.empty
        ? 'empty'
        : 'ready';
  const points = chart?.points ?? [];
  const firstMonth = points[0]?.month ?? chart?.range?.fromDay.slice(0, 7) ?? '',
    lastMonth = points[points.length - 1]?.month ?? chart?.range?.toDay.slice(0, 7) ?? '';
  const rangeText = firstMonth && lastMonth
    ? reportPageCopy.trendAligned(firstMonth, lastMonth, periodLabel)
    : reportPageCopy.trendRangeUnknown;
  return (
    <section
      data-testid="report-trend-panel"
      aria-label={reportPageCopy.trendTitle}
      style={{
        display: 'grid',
        gap: spacing[8],
        padding: spacing[16],
        marginBottom: spacing[8],
        background: token.colorBgContainer,
        border: `1px solid ${token.colorBorderSecondary}`,
        borderRadius: token.borderRadiusLG,
        minWidth: 0,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: spacing[8] }}>
        <strong data-testid="report-trend-title">{reportPageCopy.trendTitle}</strong>
        <span
          data-testid="report-trend-range"
          style={{ color: token.colorTextTertiary, fontSize: token.fontSizeSM }}
        >
          {rangeText}
        </span>
      </div>
      {chart && (
        <span
          data-testid="report-trend-totals"
          style={{ color: token.colorTextSecondary, fontSize: token.fontSizeSM }}
        >
          趋势期间合计：入库 {tonnes(chart.totals.inboundGrams)} 吨 · 出库{' '}
          {tonnes(chart.totals.outboundGrams)} 吨 · 净入库 {tonnes(chart.totals.netGrams)} 吨
        </span>
      )}
      <Chart
        option={presentation.option}
        state={state}
        message={state === 'error' ? copy.error : state === 'loading' ? copy.loading : copy[state as 'empty']}
        description={presentation.description}
        onPointClick={onPointClick}
      />
      {!!chart?.reasons.length && (
        <details data-testid="chart-reasons">
          <summary>{copy.unverifiable}</summary>
          <ul>
            {chart.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** 周转趋势：默认折叠；可绘制时展开；不足 2 个完整月/无数据时给出紧凑说明，不画空坐标轴。 */
export function ReportTurnoverTrend({
  query,
  params,
}: {
  query: ChartQuery<ReportTurnoverChart>;
  params: ListParams;
}) {
  const { token } = theme.useToken();
  const chart = query.data?.chart,
    presentation = useMemo(() => turnoverPresentation(chart, token), [chart, token]),
    paramsKey = JSON.stringify(params),
    onPointClick = useMemo(
      () => (event: { name: string; seriesIndex?: number }) =>
        openReport(chartDrilldown('turnover', params, event)),
      [paramsKey],
    );
  const state = query.error
    ? 'error'
    : query.isPending || !query.data
      ? 'loading'
      : chart!.empty
        ? 'empty'
        : presentation.unavailable
          ? 'unverifiable'
          : 'ready';
  const nonNullPoints = chart?.points.filter((point) => point.turnoverDays !== null).length ?? 0;
  const compact =
    state === 'ready' &&
    chart &&
    (chart.emptyReason === 'insufficient-points' || nonNullPoints < 2);
  const message = state === 'ready' ? '' : copy[state];
  return (
    <section
      data-testid="report-trend-panel"
      aria-label={copy.turnover}
      style={{
        display: 'grid',
        gap: spacing[8],
        padding: spacing[16],
        marginBottom: spacing[8],
        background: token.colorBgContainer,
        border: `1px solid ${token.colorBorderSecondary}`,
        borderRadius: token.borderRadiusLG,
        minWidth: 0,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: spacing[8] }}>
        <strong data-testid="report-trend-title">{copy.turnover}</strong>
        <span style={{ color: token.colorTextTertiary, fontSize: token.fontSizeSM }}>
          {chart?.points.length
            ? `${chart.points[0]!.fromDay} 至 ${chart.points[chart.points.length - 1]!.toDay}`
            : ''}
        </span>
      </div>
      {compact ? (
        <div data-testid="report-turnover-compact">
          <Alert
            type="info"
            showIcon
            title={copy.turnoverCompactTitle}
            description={reportEmptyReasonText['insufficient-points']}
            aria-label={copy.turnoverCompactTitle}
          />
        </div>
      ) : (
        <>
          <Chart
            option={presentation.option}
            state={state}
            message={message}
            description={presentation.description}
            onPointClick={onPointClick}
          />
          {!!chart?.reasons.length && (
            <details data-testid="chart-reasons">
              <summary>{copy.unverifiable}</summary>
              <ul>
                {chart.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}

/**
 * 库龄图/构成：P18 第一阶段用 closingGrams − unagedGrams 与 unagedGrams 画两段可核验构成，
 * 五档分项齐全时恢复五档 + 不可归龄；全部不可归龄/零库存/不可验证走紧凑态，不画假分布。
 */
export function ReportAgingVisual({
  query,
  params,
  adjustmentSummary,
}: {
  query: ChartQuery<ReportAgingChart>;
  params: ListParams;
  adjustmentSummary?: ReactNode;
}) {
  const { token } = theme.useToken();
  const chart = query.data?.chart,
    colors = chartTheme(token);
  const state = query.error
    ? 'error'
    : query.isPending || !query.data
      ? 'loading'
      : chart!.empty
        ? 'empty'
        : chart!.closingGrams === null
          ? 'unverifiable'
          : 'ready';
  const compactStyle = {
    padding: spacing[8],
    marginBottom: spacing[8],
    background: token.colorBgContainer,
    border: `1px solid ${token.colorBorderSecondary}`,
    borderRadius: token.borderRadiusLG,
    minWidth: 0,
  };
  if (state === 'error' || state === 'loading' || state === 'empty')
    return (
      <section style={compactStyle} data-testid="report-aging-visual">
        <Chart
          option={null}
          state={state}
          message={state === 'error' ? copy.error : state === 'empty' ? copy.empty : copy.loading}
          description=""
          height={96}
        />
      </section>
    );
  if (!chart) return null;
  const closing = chart.closingGrams,
    unaged = chart.unagedGrams,
    bucketsComplete = chart.buckets.every((value) => value !== null);
  const allUnaged =
    closing !== null &&
    closing > 0 &&
    unaged === closing &&
    chart.buckets.every((value) => value === null || value === 0);
  if (
    state === 'unverifiable' ||
    allUnaged ||
    unaged === null ||
    closing === null ||
    closing === 0
  ) {
    const description = allUnaged
      ? copy.agingAllUnaged
      : closing === 0
        ? copy.agingZero
        : reportEmptyReasonText.unverifiable;
    return (
      <section style={compactStyle} data-testid="report-aging-visual">
        <div data-testid="report-aging-compact">
          <Alert
            type="info"
            showIcon
            title={copy.agingCompactTitle}
            description={description}
            aria-label={copy.agingCompactTitle}
          />
        </div>
        {adjustmentSummary && (
          <div style={{ marginTop: spacing[4], fontSize: token.fontSizeSM, color: token.colorTextTertiary }}>
            {adjustmentSummary}
          </div>
        )}
      </section>
    );
  }
  if (bucketsComplete) {
    const keys = [
      'age0To30Grams',
      'age31To90Grams',
      'age91To180Grams',
      'age181To365Grams',
      'ageOver365Grams',
      'unagedGrams',
    ] as const;
    const labels = [...copy.buckets, copy.unaged];
    const values = [...chart.buckets, unaged];
    const total = values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
    return (
      <section style={compactStyle} data-testid="report-aging-visual">
        <div data-testid="report-aging-five" style={{ display: 'grid', gap: spacing[4] }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: spacing[8] }}>
            <strong>{copy.aging}</strong>
            {adjustmentSummary && (
              <span style={{ color: token.colorTextTertiary, fontSize: token.fontSizeSM }}>
                {adjustmentSummary}
              </span>
            )}
          </div>
          <div className="report-composition-bar" aria-hidden="true" data-testid="report-aging-five-bar">
            {keys.map((key, index) => (
              <span
                key={key}
                data-segment={key}
                style={{
                  width: `${total > 0 ? (((values[index] ?? 0) / total) * 100).toFixed(2) : 0}%`,
                  background: index < 5 ? colors.ages[index] : colors.unaged,
                }}
              />
            ))}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[8] }}>
            {keys.map((key, index) => (
              <Link
                key={key}
                to={reportDrilldown('/reports/aging', params, { band: key })}
                data-testid={`report-aging-legend-${key}`}
                className="report-aging-legend"
              >
                <span
                  className="report-aging-swatch"
                  aria-hidden="true"
                  style={{ background: index < 5 ? colors.ages[index] : colors.unaged }}
                />
                {labels[index]} {chartTonnes(values[index] ?? null)} 吨
              </Link>
            ))}
          </div>
        </div>
      </section>
    );
  }
  const aged = closing - unaged;
  const agedPercent = closing > 0 ? (aged / closing) * 100 : 0,
    unagedPercent = closing > 0 ? (unaged / closing) * 100 : 0;
  return (
    <section style={compactStyle} data-testid="report-aging-visual">
      <div data-testid="report-aging-composition" style={{ display: 'grid', gap: spacing[4] }}>
        <div className="report-composition-bar" aria-hidden="true">
          <span className="report-composition-aged" style={{ width: `${agedPercent.toFixed(1)}%` }} />
          <span className="report-composition-unaged" style={{ width: `${unagedPercent.toFixed(1)}%` }} />
        </div>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: spacing[8],
            fontSize: token.fontSizeSM,
            color: token.colorTextSecondary,
          }}
        >
          <span>
            <strong>{reportPageCopy.agingAged} {tonnes(aged)} 吨</strong>（{agedPercent.toFixed(1)}%，
            {reportPageCopy.agingBucketNotSummable}）
          </span>
          <span>
            <strong>{reportPageCopy.agingUnaged} {tonnes(unaged)} 吨</strong>（{unagedPercent.toFixed(1)}%）
          </span>
        </div>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: spacing[8],
            fontSize: token.fontSizeSM,
            color: token.colorTextTertiary,
            lineHeight: '18px',
          }}
        >
          <span>{reportPageCopy.agingCompositionNote}</span>
          {adjustmentSummary && <span>{adjustmentSummary}</span>}
        </div>
      </div>
    </section>
  );
}

import { useMemo, type ReactNode } from 'react';
import { Alert, theme } from 'antd';
import {
  reportEmptyReasonText,
  type ReportMonthlyChart,
  type ReportTurnoverChart,
  type ReportAgingChart,
  type ReportSummary,
} from '@wms/contracts';
import { Card, Chart } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { ReportStatCards } from './chart-cards';
import { monthlyPresentation, turnoverPresentation, agingPresentation } from './chart-presentations';
import {
  agingKpiCards,
  ReportKpiCards,
  stockSummaryKpiCards,
  turnoverKpiCards,
} from './report-kpis';
import { chartCopy as copy } from './chart-copy';
import type { ListParams } from '../web-lists/keys';
import { cardDrilldown, chartDrilldown } from './drilldown';
import { openReport } from './navigation';

interface ChartQuery<C> {
  data?: { chart: C; viewToken: string };
  isPending: boolean;
  error: Error | null;
}
type Props =
  | { kind: 'monthly'; query: ChartQuery<ReportMonthlyChart> }
  | {
      kind: 'stock-summary';
      query: ChartQuery<ReportMonthlyChart>;
      summary?: ReportSummary;
      kpiHrefs: { inbound: string; outbound: string; all: string; closing: string };
      groupByControl?: ReactNode;
    }
  | { kind: 'turnover'; query: ChartQuery<ReportTurnoverChart>; summary?: ReportSummary }
  | { kind: 'aging'; query: ChartQuery<ReportAgingChart>; summary?: ReportSummary };

/**
 * 库龄紧凑态：全部不可归龄 / 零库存 / 不可验证时不画空坐标轴，也不补 0。
 * 返回 null 表示按常规堆叠横条绘制。
 */
function agingCompactMessage(chart: ReportAgingChart | undefined): string | null {
  if (!chart || chart.empty) return null;
  if (chart.emptyReason === 'unverifiable') return reportEmptyReasonText.unverifiable;
  if (chart.closingGrams === 0) return copy.agingZero;
  if (
    chart.closingGrams !== null &&
    chart.closingGrams > 0 &&
    chart.unagedGrams === chart.closingGrams &&
    chart.buckets.every((value) => value === null || value === 0)
  )
    return copy.agingAllUnaged;
  return null;
}

/** 周转紧凑态：不足 2 个完整月不画大坐标轴，KPI 仍保留；不补 0、不画假趋势。 */
function turnoverCompactMessage(chart: ReportTurnoverChart | undefined): string | null {
  if (!chart || chart.empty) return null;
  // 非空点数 < 2 即走紧凑态；月点数够但只有一个有效周转点仍不画近空坐标轴（F-06）。
  const points = chart.points.filter((point) => point.turnoverDays !== null).length;
  if (chart.emptyReason === 'insufficient-points' || points < 2)
    return reportEmptyReasonText['insufficient-points'];
  return null;
}

export function ReportChartPanel(props: Props & { params: ListParams }) {
  const { token } = theme.useToken();
  const chart = props.query.data?.chart,
    paramsKey = JSON.stringify(props.params),
    presentation = useMemo(
      () =>
        props.kind === 'monthly'
          ? monthlyPresentation(chart as ReportMonthlyChart | undefined, token)
          : props.kind === 'stock-summary'
            ? monthlyPresentation(chart as ReportMonthlyChart | undefined, token)
          : props.kind === 'turnover'
            ? turnoverPresentation(chart as ReportTurnoverChart | undefined, token)
            : agingPresentation(chart as ReportAgingChart | undefined, token),
      [props.kind, chart, token],
    ),
    onPointClick = useMemo(
      () => (event: { name: string; seriesIndex?: number }) =>
        openReport(chartDrilldown(props.kind, props.params, event)),
      [props.kind, paramsKey],
    );
  const { query } = props;
  const state = query.error
    ? 'error'
    : query.isPending || !query.data
      ? 'loading'
      : query.data.chart.empty
        ? 'empty'
        : presentation.unavailable
          ? 'unverifiable'
          : 'ready';
  const message = state === 'ready' ? '' : copy[state];
  const compact =
    (state === 'ready' || state === 'unverifiable') && props.kind === 'aging'
      ? agingCompactMessage(chart as ReportAgingChart)
      : (state === 'ready' || state === 'unverifiable') && props.kind === 'turnover'
        ? turnoverCompactMessage(chart as ReportTurnoverChart)
        : null;
  const compactTitle = props.kind === 'aging' ? copy.agingCompactTitle : copy.turnoverCompactTitle;
  return (
    <div
      data-testid="report-visualization"
      data-view-token={query.data?.viewToken}
      style={{ display: 'grid', gap: spacing[16], minWidth: 0 }}
    >
      {props.kind === 'stock-summary' && props.groupByControl && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', minWidth: 0 }}>{props.groupByControl}</div>
      )}
      {props.kind === 'aging' ? (
        <ReportKpiCards
          cards={agingKpiCards(
            props.summary,
            chart as ReportAgingChart | undefined,
            query.data
              ? {
                  over90: cardDrilldown(props.kind, props.params, 1),
                  unaged: cardDrilldown(props.kind, props.params, 2),
                }
              : {},
          )}
        />
      ) : props.kind === 'turnover' ? (
        <ReportKpiCards
          cards={turnoverKpiCards(props.summary, {
            details: cardDrilldown('turnover', props.params, 0),
          })}
        />
      ) : (
        props.kind !== 'stock-summary' && (
          <ReportStatCards
            stats={presentation.stats}
            hrefs={
              query.data
                ? presentation.stats.map((_, index) => cardDrilldown(props.kind, props.params, index))
                : undefined
            }
          />
        )
      )}
      {props.kind === 'stock-summary' && (
        <ReportKpiCards cards={stockSummaryKpiCards(props.summary, props.kpiHrefs)} />
      )}
      <Card title={presentation.title}>
        {compact ? (
          <div data-testid={props.kind === 'aging' ? 'report-aging-compact' : 'report-turnover-compact'}>
            <Alert
              type="info"
              showIcon
              title={compactTitle}
              description={compact}
              aria-label={compactTitle}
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
            {!!query.data?.chart.reasons.length && (
              <details data-testid="chart-reasons">
                <summary>{copy.unverifiable}</summary>
                <ul>
                  {query.data.chart.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </Card>
    </div>
  );
}

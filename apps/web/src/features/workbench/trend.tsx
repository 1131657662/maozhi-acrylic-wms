import { useEffect, useState } from 'react';
import { Collapse, Table, Tooltip, theme } from 'antd';
import type { TableProps } from 'antd';
import { Link } from '@umijs/max';
import type { Workbench } from '@wms/contracts';
import { Chart } from '../../components/ui/Chart';
import { formatPackages, formatTonnes, text, viewLimits } from './display';
import { useRetry } from './retry';
import { useWorkbench } from './use-workbench';
import { TrendFailure, TrendPanel, trendReportsPath } from './trend-panel';
import { trendOptions, trendView, type DailyRow, type TrendPoints, type TrendView } from './trend-options';

/** 图表刻度（<1360）与明细日期（<1280）是两条独立的响应式断点。 */
function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const change = () => setMatches(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, [query]);
  return matches;
}

/** 未知项只显示「—」，完整原因进 tooltip；不补 0。 */
function Unknown({ reason }: { reason: string | null }) {
  return (
    <Tooltip title={reason ?? text.trendUnknown} trigger={['hover', 'focus']}>
      <span className="wb-trend-unknown" tabIndex={0}>
        {text.unknown}
      </span>
    </Tooltip>
  );
}

function Amount({
  grams,
  packages,
  gramReason,
  packageReason,
}: {
  grams: number | null;
  packages: number | null;
  gramReason: string | null;
  packageReason: string | null;
}) {
  return (
    <>
      {grams === null ? <Unknown reason={gramReason} /> : `${formatTonnes(grams)} ${text.tonnes}`}
      {' · '}
      {packages === null ? <Unknown reason={packageReason} /> : `${formatPackages(packages)} ${text.packages}`}
    </>
  );
}

/** 14 天合计：吨与包逐项独立，净额只依赖两侧重量。 */
function Totals({ view }: { view: TrendView }) {
  const totals = view.totals;
  if (!totals) return null;
  return (
    <div className="wb-trend-total" data-testid="workbench-trend-summary">
      <span>
        <span className="wb-trend-total-label">
          {text.trendSummary} {text.inboundLine}
        </span>{' '}
        <Amount
          grams={totals.inboundGrams.value}
          packages={totals.inboundPackages.value}
          gramReason={totals.inboundGrams.reason}
          packageReason={totals.inboundPackages.reason}
        />
      </span>
      <span>
        <span className="wb-trend-total-label">{text.outboundLine}</span>{' '}
        <Amount
          grams={totals.outboundGrams.value}
          packages={totals.outboundPackages.value}
          gramReason={totals.outboundGrams.reason}
          packageReason={totals.outboundPackages.reason}
        />
      </span>
      <span>
        <span className="wb-trend-total-label">{text.net}</span>{' '}
        {totals.netGrams.value === null ? (
          <Unknown reason={totals.netGrams.reason} />
        ) : (
          `${formatTonnes(totals.netGrams.value)} ${text.tonnes}`
        )}
      </span>
    </div>
  );
}

/** <1280 日期收成 MM-DD；完整日期用可聚焦 tooltip 提供可访问名，不用裸 title。 */
function DailyDate({ row, compact }: { row: DailyRow; compact: boolean }) {
  if (!compact) return <>{row.day}</>;
  return (
    <Tooltip title={row.day} trigger={['hover', 'focus']}>
      <span className="wb-daily-date" tabIndex={0} aria-label={row.day}>
        {row.shortDay}
      </span>
    </Tooltip>
  );
}

function DailyTable({ view, compact }: { view: TrendView; compact: boolean }) {
  const totals = view.totals;
  const columns: TableProps<DailyRow>['columns'] = [
    {
      title: text.dailyDate,
      dataIndex: 'day',
      rowScope: 'row',
      render: (_, row) => <DailyDate row={row} compact={compact} />,
    },
    { title: text.dailyInboundTonnes, dataIndex: 'inboundTonnes', align: 'right' },
    { title: text.dailyInboundPackages, dataIndex: 'inboundPackages', align: 'right' },
    { title: text.dailyOutboundTonnes, dataIndex: 'outboundTonnes', align: 'right' },
    { title: text.dailyOutboundPackages, dataIndex: 'outboundPackages', align: 'right' },
    { title: text.dailyNetTonnes, dataIndex: 'netTonnes', align: 'right' },
  ];
  return (
    <Table<DailyRow>
      className="wb-daily-table"
      rowKey="day"
      size="small"
      tableLayout="fixed"
      pagination={false}
      columns={columns}
      dataSource={view.rows}
      locale={{ emptyText: text.dailyNoRows }}
      summary={
        view.totalsVisible && totals
          ? () => (
              <Table.Summary.Row>
                <Table.Summary.Cell index={0}>{text.total}</Table.Summary.Cell>
                <Table.Summary.Cell index={1} align="right">
                  {formatTonnes(totals.inboundGrams.value)}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={2} align="right">
                  {formatPackages(totals.inboundPackages.value)}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={3} align="right">
                  {formatTonnes(totals.outboundGrams.value)}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={4} align="right">
                  {formatPackages(totals.outboundPackages.value)}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={5} align="right">
                  {formatTonnes(totals.netGrams.value)}
                </Table.Summary.Cell>
              </Table.Summary.Row>
            )
          : undefined
      }
    />
  );
}

function TrendChart({ points, compact }: { points: TrendPoints; compact: boolean }) {
  const { token } = theme.useToken();
  return (
    <div className="wb-plot">
      <Chart
        height={viewLimits.trendHeight}
        state="ready"
        option={trendOptions(points, token, compact)}
        description={text.trend}
        message={text.noTrend}
      />
    </div>
  );
}

export default function Trend({ block }: { block: Workbench['trend14d'] }) {
  const { data } = useWorkbench();
  const retry = useRetry();
  // 规格是严格小于（<1360 / <1280）：断点取 0.02px 差值，1360/1280 本身仍用宽版布局。
  const compactAxis = useMedia('(max-width: 1359.98px)');
  const compactDaily = useMedia('(max-width: 1279.98px)');
  const [dailyOpen, setDailyOpen] = useState<string[]>([]);
  const [recovering, setRecovering] = useState(false);
  // 日期集合以响应根 `asOf` 的上海业务日为准；块内不含 asOf，退回最后一天的统计区间。
  const asOf = data?.asOf ?? (block.data?.length ? block.data[block.data.length - 1]!.inbound.grams.period.to : '');
  const view = block.data && asOf ? trendView(block.data, asOf) : null;

  useEffect(() => {
    if (!recovering || !view) return;
    setRecovering(false);
    document.getElementById('trend-panel')?.focus();
  }, [recovering, view]);

  const recover = () => {
    if (!retry) return;
    setRecovering(true);
    retry();
  };

  if (!view)
    return (
      <TrendPanel>
        <TrendFailure block={block} onRetry={recover} />
      </TrendPanel>
    );

  return (
    <TrendPanel reports={view.note === null}>
      {view.note !== null ? (
        <div className="wb-trend-note" role="status">
          <span>{view.note}</span>
          <Link to={trendReportsPath}>{text.trendViewReports}</Link>
        </div>
      ) : (
        view.chart && view.points && <TrendChart points={view.points} compact={compactAxis} />
      )}
      {view.totalsVisible && <Totals view={view} />}
      <Collapse
        ghost
        className="wb-daily"
        activeKey={dailyOpen}
        onChange={(keys) => setDailyOpen(keys)}
        items={[
          {
            key: 'daily',
            label: (
              <span className="wb-daily-label">
                {text.daily}
                <span className="wb-daily-count">{view.dayCount}</span>
              </span>
            ),
            children: <DailyTable view={view} compact={compactDaily} />,
          },
        ]}
      />
    </TrendPanel>
  );
}

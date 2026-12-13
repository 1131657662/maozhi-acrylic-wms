import { useState, type ReactNode } from 'react';
import { Button, Modal, Table, Tag, Tooltip, theme } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';
import { Link } from '@umijs/max';
import type { Analysis } from '@wms/contracts';
import { chartTheme } from '../reports/chart-theme';
import { sparklineModel } from '../workbench/rows';
import { viewLimits } from '../workbench/display';
import { dashboardCopy as copy, dashboardLimits as limits } from './dashboard-copy';
import { changeText, periodText, relativeWord, signedTonnesValue, tonnesValue } from './dashboard-format';
import { analysisLink, reportEntry } from './drilldown';
import { FailureNotice } from './analysis-section';
import { netGrams, periodSeries, rankingShare, stockEvidence } from './dashboard-evidence';

type Direction = 'inbound' | 'outbound';
type Side = NonNullable<Analysis['comparison']['data']>['current'];

function MiniTrend({ values, kind }: { values: number[]; kind: Direction }) {
  const { token } = theme.useToken();
  const model = sparklineModel(values);
  const color = chartTheme(token)[kind];
  return (
    <svg
      className="an-kpi-sparkline"
      viewBox={`0 0 100 ${viewLimits.sparkHeight}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={kind === 'inbound' ? copy.sparkInbound : copy.sparkOutbound}
      data-testid={`analysis-sparkline-${kind}`}
    >
      <path d={model.path} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      {model.dots.length === 1 && <circle cx={model.dots[0]!.x} cy={model.dots[0]!.y} r={1.5} fill={color} />}
    </svg>
  );
}

function KpiCard({
  kind,
  hint,
  value,
  sub,
  chart,
  onOpen,
}: {
  kind: Direction | 'net' | 'closing';
  hint: string;
  value: number | null;
  sub: ReactNode;
  chart?: ReactNode;
  onOpen: () => void;
}) {
  const label = copy.kpi[kind];
  const text = kind === 'net' ? signedTonnesValue(value) : tonnesValue(value);
  return (
    <div className="an-kpi" data-testid={`analysis-kpi-${kind}`}>
      <button
        type="button"
        className="an-card-trigger"
        aria-label={[
          label,
          text,
          value === null ? '' : copy.tonnes,
          kind === 'closing' ? copy.stockEvidence : copy.reconcile,
        ].join(' ')}
        aria-haspopup="dialog"
        onClick={onOpen}
      />
      <div className="an-kpi-label">
        {label}
        <Tooltip title={hint} trigger={['hover', 'focus']}>
          <button type="button" className="an-meta-info" aria-label={copy.hintTitle(label)}>
            <InfoCircleOutlined />
          </button>
        </Tooltip>
      </div>
      <div className="an-kpi-readout">
        <strong className={value !== null && value < 0 ? 'an-negative' : undefined}>{text}</strong>
        {value !== null && <span>{copy.tonnes}</span>}
        {chart}
      </div>
      <div className="an-kpi-sub">{sub}</div>
    </div>
  );
}

function movementConclusion(current?: Side, previous?: Side) {
  const now = netGrams(current),
    prior = netGrams(previous);
  if (now === null || !current) return copy.conclusion.incomplete;
  if (current.inboundGrams === 0 && current.outboundGrams === 0) return copy.zeroMovement;
  if (prior !== null && prior > 0 && now < 0) return copy.toOut;
  if (prior !== null && prior < 0 && now > 0) return copy.toIn;
  const direction =
    now === 0
      ? copy.conclusion.netFlat
      : now > 0
        ? copy.conclusion.netIn(tonnesValue(now))
        : copy.conclusion.netOut(tonnesValue(-now));
  if (prior === null || !previous) return direction;
  const inbound = relativeWord(current.inboundGrams!, previous.inboundGrams!);
  const outbound = relativeWord(current.outboundGrams!, previous.outboundGrams!);
  const change =
    inbound === outbound
      ? inbound === '高于'
        ? copy.conclusion.bothHigher
        : inbound === '低于'
          ? copy.conclusion.bothLower
          : copy.conclusion.bothFlat
      : copy.conclusion.inbound(inbound) + '、' + copy.conclusion.outbound(outbound);
  return [direction, change].join('，');
}

function Reconciliation({ block }: { block: Analysis['comparison'] }) {
  if (block.verification !== 'verified' || !block.data) return <p>{block.reason ?? copy.conclusion.incomplete}</p>;
  const rows = (['current', 'previous'] as const).map((key) => ({ key, side: block.data![key] }));
  return (
    <div className="an-dialog">
      <p>
        {[copy.comparisonTotal, block.basis === 'posted' ? copy.basisPosted : copy.basisRestated, copy.tonnes].join(
          copy.basisJoin,
        )}
      </p>
      <Table
        rowKey="key"
        dataSource={rows}
        size="small"
        pagination={false}
        scroll={{ x: limits.comparisonTableWidth }}
        columns={[
          {
            title: copy.range,
            render: (_, r) => (
              <>
                {r.key === 'current' ? copy.periodCurrent : copy.periodPrevious}
                <br />
                {periodText(r.side.fromDay, r.side.toDay)}
              </>
            ),
          },
          { title: copy.inbound, align: 'right', render: (_, r) => tonnesValue(r.side.inboundGrams) },
          { title: copy.outbound, align: 'right', render: (_, r) => tonnesValue(r.side.outboundGrams) },
          { title: copy.net, align: 'right', render: (_, r) => signedTonnesValue(netGrams(r.side)) },
          {
            title: copy.checkEvidence,
            align: 'right',
            render: (_, r) => (
              <Link to={analysisLink('comparison', block, r.key)}>
                {r.key === 'current' ? copy.reportCurrent : copy.reportPrevious}
              </Link>
            ),
          },
        ]}
      />
      <p>{copy.intro}</p>
    </div>
  );
}

function StockExplanation({ data }: { data: Analysis }) {
  const { closing, unaged, over90, unagedPercent } = stockEvidence(data.aging);
  return (
    <div className="an-dialog">
      <p>
        {[data.aging.period.toDay, data.aging.basis === 'posted' ? copy.basisPosted : copy.basisRestated].join(
          copy.basisJoin,
        )}
      </p>
      <dl className="an-stock-evidence">
        <div>
          <dt>{copy.closing}</dt>
          <dd>{closing === null ? copy.unknown : tonnesValue(closing) + ' ' + copy.tonnes}</dd>
        </div>
        <div>
          <dt>{copy.unaged}</dt>
          <dd>
            {unaged === null ? copy.unknown : tonnesValue(unaged) + ' ' + copy.tonnes}
            {unagedPercent && copy.basisJoin + unagedPercent}
          </dd>
        </div>
        <div>
          <dt>{copy.agePercent}</dt>
          <dd>{over90 ?? copy.unknown}</dd>
        </div>
      </dl>
      <p>{copy.inventoryHint}</p>
      {!over90 && <p>{data.aging.reason ?? (closing === 0 ? copy.zeroClosing : copy.kpi.over90Unknown)}</p>}
      {data.turnover.reason && (
        <p>
          {copy.turnover}
          {copy.basisJoin}
          {data.turnover.reason}
        </p>
      )}
      <div className="an-evidence-links">
        <Link to={reportEntry('aging', data.aging)}>{copy.checkAging}</Link>
        <Link to={reportEntry('turnover', data.turnover)}>{copy.checkTurnover}</Link>
      </div>
    </div>
  );
}

export function PeriodKpis({ data, onRetry }: { data: Analysis; onRetry: () => void }) {
  const [dialog, setDialog] = useState<'movement' | 'stock' | null>(null);
  const openComparison = () => setDialog('movement'),
    openStock = () => setDialog('stock');
  const comparison = data.comparison.verification === 'verified' ? data.comparison.data : null;
  const current = comparison?.current,
    previous = comparison?.previous;
  const net = netGrams(current),
    prior = netGrams(previous);
  const { closing, unaged, over90, unagedPercent } = stockEvidence(data.aging);
  const share = net !== null ? rankingShare(data, 'products') : null;
  const agingPending = !over90 && closing !== 0;
  const movementHint = data.comparison.reason ?? (net === null ? copy.unknownMovement : copy.movementHint);
  return (
    <div className="an-kpi-block">
      <div className="an-kpis" data-testid="analysis-kpis">
        {(['inbound', 'outbound'] as const).map((kind) => {
          const value = current?.[`${kind}Grams`] ?? null;
          const last = previous?.[`${kind}Grams`] ?? null;
          const series = periodSeries(data, kind);
          return (
            <KpiCard
              key={kind}
              kind={kind}
              hint={movementHint}
              value={value}
              onOpen={openComparison}
              sub={
                last === null ? (
                  copy.kpi.changeUnknown
                ) : (
                  <>
                    {copy.kpi.previous} {tonnesValue(last)} {copy.tonnes}
                    {last > 0 && value !== null && copy.basisJoin + changeText(value, last)}
                  </>
                )
              }
              chart={series && <MiniTrend values={series} kind={kind} />}
            />
          );
        })}
        <KpiCard
          kind="net"
          hint={net === null ? movementHint : copy.kpi.netHint}
          value={net}
          onOpen={openComparison}
          sub={
            prior === null ? (
              copy.kpi.changeUnknown
            ) : (
              <>
                {copy.kpi.previous} {signedTonnesValue(prior)} {copy.tonnes}
              </>
            )
          }
        />
        <KpiCard
          kind="closing"
          hint={closing === null ? (data.aging.reason ?? copy.unknownStock) : copy.kpi.closingHint}
          value={closing}
          onOpen={openStock}
          sub={[data.aging.period.toDay, data.aging.basis === 'posted' ? copy.basisPosted : copy.basisRestated].join(
            copy.basisJoin,
          )}
        />
      </div>
      <section className="an-conclusion" data-testid="analysis-conclusion" aria-label={copy.conclusion.label}>
        <div className="an-conclusion-row">
          <span>
            <strong>{movementConclusion(current, previous)}</strong>
            {share && '，' + copy.share(Math.min(limits.topVisible, data.tops.data?.products.length ?? 0), share)}。
          </span>
          <div className="an-conclusion-actions">
            {previous && (
              <span>
                {copy.kpi.previous} {periodText(previous.fromDay, previous.toDay)}
              </span>
            )}
            <Button size="small" type="link" onClick={openComparison}>
              {copy.reconcile}
            </Button>
          </div>
        </div>
        <div className="an-conclusion-row">
          <span>
            {agingPending && (
              <Tag color="warning" variant="filled">
                {copy.conclusion.agingPending}
              </Tag>
            )}
            {unaged !== null && unaged > 0 && (
              <>
                {copy.unagedSummary(tonnesValue(unaged))}
                {unagedPercent && '，' + copy.percentOfBalance(unagedPercent)}。{' '}
              </>
            )}
            {over90
              ? copy.agePercent + ' ' + over90
              : closing === 0
                ? copy.zeroClosing
                : closing === null
                  ? copy.unknownStock
                  : copy.unavailableAging}
          </span>
          <div className="an-conclusion-actions">
            <Button size="small" type="link" onClick={openStock}>
              {agingPending ? copy.viewReason : copy.stockEvidence}
            </Button>
          </div>
        </div>
      </section>
      {data.comparison.verification === 'failed' && <FailureNotice reason={data.comparison.reason} onRetry={onRetry} />}
      <Modal
        title={copy.reconcile}
        open={dialog === 'movement'}
        destroyOnHidden
        onCancel={() => setDialog(null)}
        footer={null}
        width={limits.comparisonWidth}
      >
        <Reconciliation block={data.comparison} />
      </Modal>
      <Modal
        title={copy.stockEvidence}
        open={dialog === 'stock'}
        destroyOnHidden
        onCancel={() => setDialog(null)}
        footer={null}
        width={limits.stockWidth}
      >
        <StockExplanation data={data} />
      </Modal>
    </div>
  );
}

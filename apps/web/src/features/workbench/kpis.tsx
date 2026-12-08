import type { ReactNode } from 'react';
import { Card, Tooltip } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';
import { Link } from '@umijs/max';
import type { Workbench } from '@wms/contracts';
import { kpiTonnes, paths, text, viewLimits } from './display';
import { Sparkline } from './sparkline';
import { BlockRetry } from './retry';
import './kpis.css';

interface KpiProps {
  kind: 'inbound' | 'outbound' | 'pending' | 'stocktake';
  href: string;
  help: string;
  value: string;
  unit?: string;
  sub?: ReactNode;
  spark?: ReactNode;
  change: ReactNode;
}
function Kpi({ kind, href, help, value, unit, sub, spark, change }: KpiProps) {
  return (
    <Card variant="borderless" className="wb-kpi" data-testid={`workbench-${kind}`}>
      <div className="wb-kpi-label">
        <Link className="wb-card-link" to={href}>
          {text[kind]}
        </Link>
        <Tooltip title={help} trigger={['hover', 'focus']}>
          <button type="button" className="wb-kpi-info" aria-label={`${text[kind]} · ${text.info}`}>
            <InfoCircleOutlined />
          </button>
        </Tooltip>
      </div>
      <div className="wms-workbench-kpi-readout">
        <span>{value}</span>
        {unit && <span className="wms-workbench-kpi-unit">{unit}</span>}
      </div>
      <div className="wb-kpi-sub">{sub}</div>
      <div className="wb-spark-slot">
        {spark ?? <div className="wb-spark" aria-hidden="true" style={{ height: viewLimits.sparkHeight }} />}
      </div>
      <div className="wb-change">{change}</div>
    </Card>
  );
}

function changeText(change: number | null | undefined) {
  if (change == null) return `${text.previous} ${text.unknown}`;
  const arrow = change > 0 ? '↑' : change < 0 ? '↓' : '→';
  return `${text.previous} ${arrow} ${Math.abs(change)}%`;
}

function Movement({ data, kind }: { data: Workbench; kind: 'inbound' | 'outbound' }) {
  const movement = data.today.data,
    quantity = movement?.[kind],
    grams = quantity?.grams.value;
  const help = [kind === 'inbound' ? text.openInbound : text.openOutbound, data.today.reason, quantity?.grams.reason]
    .filter(Boolean)
    .join(' ');
  return (
    <Kpi
      kind={kind}
      href={`/${kind}`}
      help={help}
      value={grams == null ? text.unknown : kpiTonnes(grams)}
      unit={grams == null ? undefined : text.tonnes}
      sub={
        quantity?.packages.value == null
          ? text.unknown
          : `${quantity.packages.value.toLocaleString('zh-CN')} ${text.packages}`
      }
      spark={
        <Sparkline
          points={data.trend14d.data}
          kind={kind}
          reason={data.trend14d.reason ?? data.today.reason ?? quantity?.grams.reason}
        />
      }
      change={data.today.data === null ? <BlockRetry /> : changeText(movement?.[`${kind}Change`].value)}
    />
  );
}

export function Kpis({ data }: { data: Workbench }) {
  const pending = data.pending.data;
  const count = (value?: number | null) => value?.toLocaleString('zh-CN') ?? text.unknown;
  const pendingValue = pending?.total.value,
    stocktakeValue = pending?.stocktake.count.value;
  const pendingReason = [data.pending.reason, pending?.historyReason].filter(Boolean).join(' ');
  return (
    <div className="wms-workbench-kpis">
      <Movement kind="inbound" data={data} />
      <Movement kind="outbound" data={data} />
      <Kpi
        kind="pending"
        href={paths.todos}
        help={[text.openPending, pendingReason].filter(Boolean).join(' ')}
        value={count(pendingValue)}
        unit={pendingValue == null ? undefined : text.documents}
        sub={
          <>
            <Link to={paths.pending}>
              {text.inboundLine} {count(pending?.inbound.count.value)}
            </Link>{' '}
            ·{' '}
            <Link to={paths.pendingOutbound}>
              {text.outboundLine} {count(pending?.outbound.count.value)}
            </Link>
          </>
        }
        change={pending === null ? <BlockRetry /> : text.noHistoryCompare}
      />
      <Kpi
        kind="stocktake"
        href={paths.counting}
        help={[text.openStocktake, text.lockHelp, data.pending.reason].filter(Boolean).join(' ')}
        value={count(stocktakeValue)}
        unit={stocktakeValue == null ? undefined : text.documents}
        sub={text.locked}
        change={pending === null ? <BlockRetry /> : text.noHistoryCompare}
      />
    </div>
  );
}

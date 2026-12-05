import type { ReactNode } from 'react';
import { Card, Tooltip } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';
import { Link } from '@umijs/max';
import type { Workbench } from '@wms/contracts';
import { kpiTonnes, paths, text } from './display';
import './kpis.css';

interface KpiProps {
  kind: 'inbound' | 'outbound' | 'pending' | 'stocktake';
  href: string;
  help: string;
  value: string;
  unit?: string;
  change?: number | null;
  children?: ReactNode;
}
function Kpi({ kind, href, help, value, unit, change, children }: KpiProps) {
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
      <div className="wb-kpi-sub">{children}</div>
      <div className="wb-change">
        {text.previous}{' '}
        {change == null ? text.unknown : `${change > 0 ? '↑' : change < 0 ? '↓' : '→'} ${Math.abs(change)}%`}
      </div>
    </Card>
  );
}
function Movement({ data, kind }: { data: Workbench; kind: 'inbound' | 'outbound' }) {
  const movement = data.today.data,
    quantity = movement?.[kind],
    grams = quantity?.grams.value;
  const help = kind === 'inbound' ? text.openInbound : text.openOutbound;
  return (
    <Kpi
      kind={kind}
      href={`/${kind}`}
      help={[help, data.today.reason, quantity?.grams.reason].filter(Boolean).join(' ')}
      value={grams == null ? text.unknown : kpiTonnes(grams)}
      unit={grams == null ? undefined : text.tonnes}
      change={movement?.[`${kind}Change`].value}
    >
      {quantity?.packages.value == null
        ? text.unknown
        : `${quantity.packages.value.toLocaleString('zh-CN')} ${text.packages}`}
    </Kpi>
  );
}
export function Kpis({ data }: { data: Workbench }) {
  const pending = data.pending.data;
  const count = (value?: number | null) => value?.toLocaleString('zh-CN') ?? text.unknown;
  const pendingValue = pending?.total.value,
    stocktakeValue = pending?.stocktake.count.value;
  return (
    <div className="wms-workbench-kpis">
      <Movement kind="inbound" data={data} />
      <Movement kind="outbound" data={data} />
      <Kpi
        kind="pending"
        href={paths.pending}
        help={[text.openPending, data.pending.reason].filter(Boolean).join(' ')}
        value={count(pendingValue)}
        unit={pendingValue == null ? undefined : text.documents}
      >
        <Link to={paths.pending}>
          {text.inboundLine} {count(pending?.inbound.count.value)}
        </Link>{' '}
        ·{' '}
        <Link to={paths.pendingOutbound}>
          {text.outboundLine} {count(pending?.outbound.count.value)}
        </Link>
      </Kpi>
      <Kpi
        kind="stocktake"
        href={paths.counting}
        help={[text.openStocktake, data.pending.reason].filter(Boolean).join(' ')}
        value={count(stocktakeValue)}
        unit={stocktakeValue == null ? undefined : text.documents}
      />
    </div>
  );
}

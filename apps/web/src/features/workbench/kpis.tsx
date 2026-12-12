import type { ReactNode } from 'react';
import { Card, Tooltip } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';
import { Link } from '@umijs/max';
import type { Workbench } from '@wms/contracts';
import { formatPackages, formatPercent, formatTonnes, paths, text } from './display';
import { Sparkline } from './sparkline';
import { BlockRetry } from './retry';
import './kpis.css';

interface KpiProps {
  kind: 'inbound' | 'outbound' | 'pending' | 'stocktake';
  label: string;
  href: string;
  help: string;
  value: string;
  unit?: string;
  context: ReactNode;
  spark?: ReactNode;
}

/**
 * 数字带单卡固定三行：标签（+ⓘ）/ 数值（迷你线在右侧）/ 一行上下文。
 * 整卡用一个覆盖整张卡的链接承担点击与键盘焦点；ⓘ 与分项链接在覆盖层之上，
 * 悬停它们不触发整卡高亮（内容层 pointer-events 分层，不依赖 `:has()`）。
 */
function Kpi({ kind, label, href, help, value, unit, context, spark }: KpiProps) {
  const helpId = `wb-kpi-help-${kind}`;
  return (
    <Card variant="borderless" className="wb-kpi" data-testid={`workbench-${kind}`}>
      <div className="wb-kpi-content">
        <div className="wb-kpi-label">
          <span className="wb-kpi-title">{label}</span>
          <Tooltip title={help} trigger={['hover', 'focus']}>
            <button type="button" tabIndex={-1} className="wb-kpi-info" aria-label={`${label} · ${text.info}`}>
              <InfoCircleOutlined />
            </button>
          </Tooltip>
        </div>
        <div className="wb-kpi-main">
          <div className="wms-workbench-kpi-readout">
            <span className="wb-kpi-value">{value}</span>
            {unit && <span className="wms-workbench-kpi-unit">{unit}</span>}
          </div>
          {spark}
        </div>
        <div className="wb-kpi-context">{context}</div>
      </div>
      <Link
        className="wb-card-link"
        to={href}
        aria-label={`${label}：${value}${unit ? ` ${unit}` : ''}`}
        aria-describedby={helpId}
      />
      <span id={helpId} className="wb-sr-only">
        {help}
      </span>
    </Card>
  );
}

/** 环比只在有值时出现（无值不显示这一段），完整原因只进 ⓘ。 */
function changeText(change: number) {
  const arrow = change > 0 ? '↑' : change < 0 ? '↓' : '→';
  return `${text.compare} ${arrow} ${formatPercent(Math.abs(change))}%`;
}

function Movement({ data, kind }: { data: Workbench; kind: 'inbound' | 'outbound' }) {
  const movement = data.today.data;
  const quantity = movement?.[kind];
  const grams = quantity?.grams.value ?? null;
  const packages = quantity?.packages.value ?? null;
  const change = movement?.[`${kind}Change`].value ?? null;
  const help = [
    kind === 'inbound' ? text.openInbound : text.openOutbound,
    data.today.reason,
    quantity?.grams.reason,
    movement?.[`${kind}Change`].reason,
  ]
    .filter(Boolean)
    .join(' ');
  const context =
    movement === null ? (
      <>
        <span>{data.today.reason ?? text.quantityUnknown}</span> <BlockRetry />
      </>
    ) : (
      <>
        <span>{grams === null || packages === null ? text.quantityUnknown : `${formatPackages(packages)} ${text.packages}`}</span>
        {grams !== null && change !== null && <span className="wb-change"> · {changeText(change)}</span>}
      </>
    );
  return (
    <Kpi
      kind={kind}
      label={text[kind]}
      href={`/${kind}`}
      help={help}
      value={formatTonnes(grams)}
      unit={grams === null ? undefined : text.tonnes}
      context={context}
      spark={
        <Sparkline
          points={data.trend14d.data}
          kind={kind}
          reason={data.trend14d.reason ?? data.today.reason ?? quantity?.grams.reason}
        />
      }
    />
  );
}

export function Kpis({ data }: { data: Workbench }) {
  const pending = data.pending.data;
  const count = (value?: number | null) => formatPackages(value);
  const pendingValue = pending?.total.value ?? null;
  const stocktakeValue = pending?.stocktake.count.value ?? null;
  const pendingHelp = [text.openPending, data.pending.reason, pending?.historyReason].filter(Boolean).join(' ');
  const stocktakeHelp = [text.openStocktake, text.lockHelp, data.pending.reason, pending?.stocktake.count.reason]
    .filter(Boolean)
    .join(' ');
  return (
    <div className="wms-workbench-kpis">
      <Movement kind="inbound" data={data} />
      <Movement kind="outbound" data={data} />
      <Kpi
        kind="pending"
        label={text.pending}
        href={paths.todos}
        help={pendingHelp}
        value={count(pendingValue)}
        unit={pendingValue === null ? undefined : text.documents}
        context={
          pending === null ? (
            <>
              <span>{data.pending.reason ?? text.quantityUnknown}</span> <BlockRetry />
            </>
          ) : (
            <>
              <Link tabIndex={-1} to={paths.pending}>
                {text.inboundLine} {count(pending.inbound.count.value)}
              </Link>
              {' · '}
              <Link tabIndex={-1} to={paths.pendingOutbound}>
                {text.outboundLine} {count(pending.outbound.count.value)}
              </Link>
            </>
          )
        }
      />
      <Kpi
        kind="stocktake"
        label={text.stocktake}
        href={paths.counting}
        help={stocktakeHelp}
        value={count(stocktakeValue)}
        unit={stocktakeValue === null ? undefined : text.documents}
        context={
          pending === null ? (
            <>
              <span>{text.statusUnknown}</span> <BlockRetry />
            </>
          ) : stocktakeValue === null ? (
            text.statusUnknown
          ) : stocktakeValue > 0 ? (
            text.locked
          ) : (
            text.noStocktake
          )
        }
      />
    </div>
  );
}

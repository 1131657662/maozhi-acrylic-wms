import { Tooltip } from 'antd';
import { Link } from '@umijs/max';
import type { Workbench } from '@wms/contracts';
import { paths, text } from './display';

const items = [
  { key: 'stale', label: text.stale, href: paths.stale },
  { key: 'inbound', label: text.inboundPending, href: paths.pending },
  { key: 'outbound', label: text.outboundPending, href: paths.pendingOutbound },
  { key: 'stocktake', label: text.stocktake, href: paths.counting },
] as const;

function Count({ value, reason }: { value: number | null; reason: string }) {
  if (value === null)
    return (
      <Tooltip title={reason} trigger={['hover', 'focus']}>
        <span className="wb-summary-count" tabIndex={0}>
          {text.unknown}
        </span>
      </Tooltip>
    );
  return <span className="wb-summary-count">{value.toLocaleString('zh-CN')}</span>;
}

/** 「今天先处理」5 秒摘要条：固定顺序、只做导航，不新增业务写操作。 */
export function TodayFirst({ block }: { block: Workbench['pending'] }) {
  const data = block.data;
  const reason = block.reason ?? text.summaryUnknown;
  const clear = data !== null && items.every((item) => data[item.key].count.value === 0);
  return (
    <section className="wb-summary" data-testid="workbench-summary" aria-label={text.summary}>
      <span className="wb-summary-title">{text.summary}</span>
      {clear ? (
        <span className="wb-summary-clear">{text.summaryClear}</span>
      ) : (
        <ol className="wb-summary-items">
          {items.map((item) => (
            <li key={item.key}>
              <Link className="wb-summary-item" to={item.href}>
                <span className="wb-summary-label">{item.label}</span>
                <Count value={data?.[item.key].count.value ?? null} reason={data?.[item.key].count.reason ?? reason} />
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

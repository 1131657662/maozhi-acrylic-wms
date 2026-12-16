import type { ShipmentList } from '@wms/contracts';
import { Button, Typography } from 'antd';
import { OverflowText } from '../../components/OverflowText';
import { outboundListCopy } from './list-copy';
import { objectCopy as t } from './object-copy';
import type { OutboundDocument } from './object-header';
import { shipmentCopy as text } from './shipment-copy';

type Props = { data?: ShipmentList; order: OutboundDocument; error?: unknown; onRetry?: () => void };

/**
 * P15-D B 顺序①：摘要先行——货主/收货人/客户/仓库/业务日期/车号/柜号 + 计划/有效已发/待发。
 * P21 W1：柜号先展示表头计划柜号（空 `—`）；多趟有效趟次摘要待 W2 接 trips[] 契约后替换。
 * 数量只取 useShipments 的 planned/effective/remaining；读取失败显示「暂不可核验」+ 重试，不回退成 0。
 * P15-RV-01：补货主与收货人（与预览一致），摘要沿用 object-facts-grid 一行等宽、值换行不省略；
 * 只有极长值（>WRAP_MAX_CHARS）才退回单行省略 + 悬停/键盘查看，避免单个值把首屏摘要撑高。
 */
const WRAP_MAX_CHARS = 40;

function FactValue({ value }: { value: string }) {
  return value.length > WRAP_MAX_CHARS ? <OverflowText text={value} /> : value;
}

export function ShipmentMetrics({ data, order, error, onRetry }: Props) {
  const rows = [
    [t.owner, order.ownerName || outboundListCopy.missing],
    [t.receiver, order.shipToName || outboundListCopy.missing],
    [t.customer, order.customerName],
    [t.warehouse, order.warehouseName],
    [t.date, order.effectiveBusinessDate],
    [t.plate, order.vehicleNo],
    [t.container, order.containerNo?.trim() || '—'],
  ];
  type MetricRow = readonly [label: string, packs: number | null, grams: number | null];
  const quantities: readonly MetricRow[] = data
    ? [
        [text.planned, data.plannedPackages, data.plannedWeightGrams],
        [text.shipped, data.effectivePackages, data.effectiveWeightGrams],
        [text.pending, data.remainingPackages, data.remainingWeightGrams],
      ]
    : error
      ? [
          [text.planned, null, null],
          [text.shipped, null, null],
          [text.pending, null, null],
        ]
      : [];
  return (
    <section className="object-facts" aria-label={t.facts}>
      <dl className="object-facts-grid">
        {rows.map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <FactValue value={value} />
                </dd>
              </div>
            ),
        )}
      </dl>
      {quantities.length > 0 && (
        <dl data-testid="shipment-metrics">
          {quantities.map(([label, packs, grams]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{packs === null || grams === null ? t.unverified : text.quantity(packs, grams)}</dd>
            </div>
          ))}
        </dl>
      )}
      {error ? (
        <div className="object-facts-failure" role="status">
          <Typography.Text type="secondary">{t.unverifiedHint}</Typography.Text>
          <Button size="small" onClick={onRetry}>
            {t.retry}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

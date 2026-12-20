import { summarizeOutboundTrips, type OutboundTripBrief, type ShipmentList } from '@wms/contracts';
import { Button, Typography } from 'antd';
import { FactValue, useCompactFacts } from '../inbound/fact-value';
import { outboundListCopy } from './list-copy';
import { objectCopy as t } from './object-copy';
import type { OutboundDocument } from './object-header';
import { shipmentCopy as text } from './shipment-copy';
import { OriginalBusinessDateNote } from './business-date';

type Props = {
  data?: ShipmentList;
  order: OutboundDocument;
  trips?: readonly OutboundTripBrief[];
  tripsError?: unknown;
  onRetryTrips?: () => void;
  error?: unknown;
  onRetry?: () => void;
};

/**
 * P15-D B 顺序①：摘要先行——货主/收货人/客户/仓库/业务日期/车号/柜号 + 计划/有效已发/待发。
 * P21 D1/§6.6：车号/柜号按有效趟次（非取消）摘要；无有效趟回退表头计划/当前值（空 `—`）；
 * trips 不可用（加载/失败）时显示「暂不可核验」，不得用计划值冒充。
 * 数量只取 useShipments 的 planned/effective/remaining；读取失败显示「暂不可核验」+ 重试，不回退成 0。
 * P15-RV-01：补货主与收货人（与预览一致），摘要沿用 object-facts-grid 一行等宽、值换行不省略；
 * 只有极长值（>WRAP_MAX_CHARS）才退回单行省略 + 悬停/键盘查看，避免单个值把首屏摘要撑高。
 */
export function ShipmentMetrics({ data, order, trips, tripsError, onRetryTrips, error, onRetry }: Props) {
  const compact = useCompactFacts();
  const summary = trips === undefined ? null : summarizeOutboundTrips(trips);
  const liveTrips = (trips ?? []).filter((trip) => trip.status !== 'cancelled').length;
  const effectiveDate = order.effectiveBusinessDate ?? order.businessDate;
  const vehicleText = summary
    ? summary.hasEffectiveTrips
      ? summary.vehicleSummary ?? '—'
      : order.vehicleNo?.trim() || '—'
    : t.unverified;
  const containerText = summary
    ? summary.hasEffectiveTrips
      ? summary.containerSummary ?? '—'
      : order.containerNo?.trim() || '—'
    : t.unverified;
  const rows = [
    [t.owner, order.ownerName || outboundListCopy.missing],
    [t.receiver, order.shipToName || outboundListCopy.missing],
    [t.customer, order.customerName],
    [t.warehouse, order.warehouseName],
    [t.date, effectiveDate],
    [t.plate, vehicleText],
    [t.container, containerText],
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
                  <FactValue value={value} compact={compact} />
                  {label === t.date && (
                    <>
                      {' '}
                      <OriginalBusinessDateNote
                        effective={effectiveDate}
                        original={order.businessDate}
                        testId="order-original-business-date"
                      />
                    </>
                  )}
                </dd>
              </div>
            ),
        )}
      </dl>
      {liveTrips >= 2 && (
        <Typography.Text type="secondary" data-testid="shipment-multi-trip-date-note">
          {t.multiTripDateNote}
        </Typography.Text>
      )}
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
      {tripsError ? (
        <div className="object-facts-failure" role="status" data-testid="trips-summary-failure">
          <Typography.Text type="secondary">{t.tripsUnverifiedHint}</Typography.Text>
          <Button size="small" onClick={onRetryTrips} data-testid="trips-summary-retry">
            {t.retry}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

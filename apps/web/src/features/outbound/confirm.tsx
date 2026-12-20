import { useEffect, useRef, useState } from 'react';
import { useLocation } from '@umijs/max';
import { dispatchAnchor } from './list-copy';
import { Alert, Button, Flex, Skeleton, Typography } from 'antd';
import { formatTime } from '../../lib/format-time';
import type { ShipmentList } from '@wms/contracts';
import { Workbench } from '../scan-workbench/workbench';
import { ReviewMarksEntry } from './review-marks';
import { RequestError } from '../../components/RequestError';
import { ActualLines } from './actual-lines';
import type { ActualLineInfo } from './bucket-picker';
import { useShipments } from './use-shipments';
import { ShipmentEntry } from './shipment-entry';
import { OrderHeader, type OutboundDocument } from './object-header';
import { BillingFeeEntry } from '../billing/fee-entry';
import { objectCopy as copy } from './object-copy';
import { OrderLookups, ShipmentMoreActions } from './object-sections';
import { DocumentAudit } from '../inbound/receipt-audit';
import { ShipmentMetrics } from './shipment-metrics';
import { CompleteShipmentAction } from './shipment-close-actions';
import { ShipmentRecords, ClosureEvidence } from './shipment-records';
import { shipmentCopy as text } from './shipment-copy';
import { LifecyclePanel } from '../document-lifecycle/panel';
import { CustomFieldReadonlySection, CustomFieldLineValues } from '../custom-fields/values';
import { productLabel } from '../../lib/product-label';
import { lineMeasureMeta } from '../document-lines/measure-format';
import { WorkListPanel } from '../work-list/panel';
import { TripsSection } from './p5-1/trips-section';
import { p51Copy } from './p5-1/copy';
import { usePendingItems } from './p5-1/use-pending-items';
import { useTripDetail, useTrips } from './p5-1/use-trips';
import { shipmentTripBriefs } from './trip-summary';

function DispatchFacts({ data }: { data?: ShipmentList }) {
  if (!data) return null;
  const last = data.items[data.items.length - 1];
  const rows = [
    [text.dispatchPending, copy.balance('', data.remainingPackages, data.remainingWeightGrams).trim()],
    [text.dispatchProgress, text.dispatchProgressValue(data.effectivePackages, data.plannedPackages)],
    [
      text.dispatchLast,
      last
        ? text.dispatchLastValue(last.seq, text.quantity(last.effectivePackages, last.effectiveWeightGrams), formatTime(last.shippedAt))
        : text.dispatchNone,
    ],
  ] as const;
  return (
    <dl className="object-meta" data-testid="dispatch-facts" style={{ marginBottom: 8 }}>
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Confirm({ order, readOnly }: { order: OutboundDocument; readOnly: boolean }) {
  const { data: shipments, error: shipmentError, refetch: reload } = useShipments(order.id);
  const trips = useTrips(order.id, !order.historyReadOnly);
  const trip = trips.data?.current ?? null;
  const tripDetail = useTripDetail(order.id, trip?.id);
  const pending = usePendingItems(order.id, trip?.id);
  const unassigned = pending.data?.items.filter((item) => item.status === 'pending').length ?? 0;
  const tripLabel = trip
    ? p51Copy.confirmTrip(trip.tripNo)
    : trips.data
      ? p51Copy.confirmTripPending(trips.data.nextTripNo)
      : '本单';
  // P21 §5.4/§6.2：
  // - 061 新库：首趟无任何趟/已确认发货带入计划柜号；当前活动趟取其柜号；后续/已有趟为空；
  // - 060 旧库（containerReady=false）：默认已知为空（不预填计划）；
  // - trips 不可用且无法判定旧库：默认未知（undefined），不得当空值提交清空计划/当前趟。
  const defaultContainerNo: string | null | undefined = trips.data
    ? !trips.data.containerReady
      ? null
      : trip
        ? trip.containerNo ?? null
        : trips.data.items.length === 0 && (shipments?.items.length ?? 0) === 0 && trips.data.nextTripNo === 1
          ? order.containerNo?.trim() || null
          : null
    : shipments?.containerReady === false
      ? null
      : undefined;
  // 历史只读不查可写 /trips；从只读 /shipments 已加载的逐趟记录派生摘要输入。
  const tripSummary =
    trips.data?.items ?? (order.historyReadOnly && shipments ? shipmentTripBriefs(shipments.items) : undefined);
  const confirmBlock =
    trip?.status === 'weight_pending'
      ? p51Copy.confirmWeightPending
      : unassigned > 0
        ? p51Copy.confirmPendingUnassigned(unassigned)
        : null;
  const [entry, setEntry] = useState<ShipmentList | null>(null);
  const [awaitingResult, setAwaitingResult] = useState(false);
  const [focusRecords, setFocusRecords] = useState(false);
  const region = useRef<HTMLElement>(null);
  const records = useRef<HTMLDivElement>(null);
  const { hash } = useLocation();
  const ready = !!shipments;
  useEffect(() => {
    if (ready && hash === '#' + dispatchAnchor) {
      region.current?.focus({ preventScroll: true });
      region.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [hash, order.id, ready]);
  // P8-D：确认成功回到阅读态后，焦点落在本次发货记录区。
  useEffect(() => {
    if (!focusRecords || entry) return;
    if (!records.current) return;
    records.current.focus({ preventScroll: true });
    records.current.scrollIntoView({ block: 'nearest' });
    setFocusRecords(false);
  }, [focusRecords, entry, shipments]);
  const baseEditable =
    !!shipments &&
    !readOnly &&
    ['open', 'partially_shipped'].includes(shipments.status) &&
    ['open', 'partially_shipped'].includes(order.status);
  // 新库 /trips 未就绪/失败时不能进入确认（避免用未知默认 null 清空计划/当前趟）；旧库由 containerReady=false 放行。
  const confirmTripsReady = !!trips.data || shipments?.containerReady === false;
  const editable = baseEditable && confirmTripsReady;
  const stale = shipments && entry && (entry.revision !== shipments.revision || entry.digest !== shipments.digest);
  async function prefill() {
    if (!confirmTripsReady) return false;
    const result = await reload();
    if (!result.data || result.error || !['open', 'partially_shipped'].includes(result.data.status)) return false;
    setEntry(result.data);
    return true;
  }
  const entering = entry && !readOnly && (baseEditable || awaitingResult);
  // P3-3a：批次/等级/计量是计划行属性；实发行没有这些列，按 lineId 取计划行说明展示。
  const lineMeasures = new Map<string, string>();
  for (const line of order.lines) {
    const text = lineMeasureMeta(line);
    if (text) lineMeasures.set(line.id, text);
  }
  // P3-3b2a：按件重行在确认区按具体桶选件数；计量模式/型号取计划行（不展示 UUID）。
  const lineInfo = new Map<string, ActualLineInfo>();
  for (const line of order.lines)
    lineInfo.set(line.id, {
      measureMode: line.measureMode ?? 'package_tonne',
      productModel: line.productModel ?? null,
    });
  const closedLineIds = order.lines.filter((line) => line.pendingClosed).map((line) => line.id);
  const remaining = !!shipments && (shipments.remainingPackages !== 0 || shipments.remainingWeightGrams !== 0);
  const subtitle = text.confirmSubtitle(order.customerName, order.warehouseName);
  return (
    <>
      <OrderHeader order={order} data={shipments} readOnly={readOnly} />
      <ShipmentMetrics
        order={order}
        data={shipments}
        trips={tripSummary}
        tripsError={order.historyReadOnly ? undefined : trips.error}
        onRetryTrips={() => void trips.refetch()}
        error={shipmentError}
        onRetry={() => void reload()}
      />
      {/* P15-D B 顺序①：摘要之后先给「本次发货」动作入口（清点工作台/按扫码预填/更多），再进商品明细。 */}
      <section className="outbound-dispatch" data-testid="dispatch-card" aria-label={text.dispatch}>
        <div className="receipt-audit-heading">
          <h2>{text.dispatch}</h2>
          {!entering && shipments && (
            <Typography.Text type="secondary">
              {copy.balance('待发', shipments.remainingPackages, shipments.remainingWeightGrams)}
            </Typography.Text>
          )}
        </div>
        <DispatchFacts data={shipments} />
        <div data-testid="document-bottom-actions" style={{ position: 'relative' }}>
          <Flex wrap gap="small" align="center">
            {shipments && !entry && !readOnly && confirmTripsReady && <Workbench order={order} prefill={prefill} />}
            <ReviewMarksEntry orderId={order.id} />
            {['confirmed', 'short_closed'].includes(order.status) && !order.historyReadOnly && (
              <BillingFeeEntry
                testId="outbound-fee-entry"
                seed={{
                  ownerCode: order.ownerCode ?? '',
                  warehouseCode: order.warehouseCode,
                  occurredOn: order.effectiveBusinessDate ?? undefined,
                  sourceType: 'outbound',
                  sourceDocumentId: order.id,
                  name: '出库附加费',
                  reason: `来源出库单 ${order.orderNo}`,
                }}
              />
            )}
            {editable && !entry && <Button onClick={() => void prefill()}>{text.prefill}</Button>}
            <ShipmentMoreActions order={order} readOnly={readOnly} data={shipments} />
            {!remaining && shipments && editable && !entry && (
              <Typography.Text type="secondary">{text.completeHint}</Typography.Text>
            )}
          </Flex>
        </div>
        {shipments && <ClosureEvidence data={shipments} />}
        {/* 终态回执常显：撤销/作废后即使更多入口隐藏，也要能读到闭环原因与时间。 */}
        <LifecyclePanel kind="outbound" id={order.id} readOnly />
      </section>
      <section className="object-main" ref={region} id={dispatchAnchor} tabIndex={-1} aria-label={text.actual}>
        <h2>{copy.items}</h2>
        {shipmentError && <RequestError error={shipmentError} retry={() => void reload()} />}
        {!shipments && !shipmentError && <Skeleton active />}
        {stale && <Alert type="warning" title={awaitingResult ? text.checkResult : text.stale} />}
        {entering ? (
          <ShipmentEntry
            id={order.id}
            snapshot={entry}
            lineInfo={lineInfo}
            stale={!!stale}
            awaitingResult={awaitingResult}
            trackResult={setAwaitingResult}
            tripId={trip?.id ?? null}
            tripDetail={tripDetail.data ?? null}
            tripLabel={tripLabel}
            defaultContainerNo={defaultContainerNo}
            confirmBlock={confirmBlock}
            closedLineIds={closedLineIds}
            documentLabel={order.orderNo}
            subtitle={subtitle}
            onSaved={() => setFocusRecords(true)}
            close={() => {
              setEntry(null);
              setAwaitingResult(false);
            }}
          />
        ) : (
          shipments && <ActualLines lines={shipments.lines} lineMeasures={lineMeasures} />
        )}
        <CustomFieldLineValues
          objectType="outbound_line"
          lines={order.lines.map((line, index) => ({
            key: line.id,
            label: `第 ${index + 1} 行 · ${productLabel(line.productName, line.productCode)}`,
            values: line.customFields,
          }))}
        />
      </section>

      <div className="object-sections">
        <div
          ref={records}
          tabIndex={-1}
          aria-label={text.records}
          className="outbound-records-anchor"
          data-testid="shipment-records-anchor"
        >
          {shipments && <ShipmentRecords data={shipments} order={order} />}
        </div>
        {/* P8 B1 修复：趟次/历史/行余量折叠下移到发货记录之后，不再挤占首屏。 */}
        {!(
          order.historyReadOnly &&
          trips.data &&
          trips.data.items.length === 0
        ) &&
          (trips.isLoading || trips.error || trips.data) && (
            <details data-testid="trips-fold" open style={{ padding: 0 }}>
              <summary
                style={{ cursor: 'pointer', paddingBlock: 'var(--wms-space-8)', fontSize: 16, fontWeight: 600 }}
              >
                {text.tripsSummary}
              </summary>
              <TripsSection order={order} editable={editable} />
            </details>
          )}
        <WorkListPanel order={order} readOnly={readOnly} />
        <OrderLookups order={order} readOnly={readOnly} tripCount={trips.data?.items.length ?? 0} />
        <CustomFieldReadonlySection objectType="outbound_header" values={order.customFields} />
        <DocumentAudit kind="outbound" id={order.id} />
      </div>
      {baseEditable && !entering && shipments && (
        <section className="object-confirm" aria-label={text.start}>
          <strong>{copy.balance('待发', shipments.remainingPackages, shipments.remainingWeightGrams)}</strong>
          {remaining && confirmTripsReady ? (
            <Button
              type="primary"
              onClick={() => {
                setEntry(shipments);
                region.current?.scrollIntoView({ block: 'nearest' });
                region.current?.focus({ preventScroll: true });
              }}
            >
              {text.start}
            </Button>
          ) : remaining ? (
            <Flex gap="small" align="center" wrap>
              <Typography.Text type="secondary">
                {trips.isError ? text.confirmTripsFailed : text.confirmTripsLoading}
              </Typography.Text>
              {trips.isError && (
                <Button onClick={() => void trips.refetch()} data-testid="confirm-trips-retry">
                  {copy.retry}
                </Button>
              )}
            </Flex>
          ) : (
            <CompleteShipmentAction id={order.id} number={order.orderNo} data={shipments} />
          )}
        </section>
      )}
    </>
  );
}

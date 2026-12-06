import { useEffect, useRef, useState } from 'react';
import { useLocation } from '@umijs/max';
import { dispatchAnchor } from './list-copy';
import { Alert, Button, Flex, Skeleton } from 'antd';
import type { ShipmentList } from '@wms/contracts';
import { Workbench } from '../scan-workbench/workbench';
import { RequestError } from '../../components/RequestError';
import { ActualLines } from './actual-lines';
import type { ActualLineInfo } from './bucket-picker';
import { useShipments } from './use-shipments';
import { ShipmentEntry } from './shipment-entry';
import { OrderHeader, type OutboundDocument } from './object-header';
import { objectCopy as copy } from './object-copy';
import { LifecyclePanel } from '../document-lifecycle/panel';
import { useIsAdmin } from '../auth/role-gate';
import { OrderOperations, OrderLookups } from './object-sections';
import { DocumentAudit } from '../inbound/receipt-audit';
import { ShipmentMetrics } from './shipment-metrics';
import { ShipmentCloseActions } from './shipment-close-actions';
import { ShipmentRecords, ClosureEvidence } from './shipment-records';
import { shipmentCopy as text } from './shipment-copy';
import { CustomFieldReadonlySection, CustomFieldLineValues } from '../custom-fields/values';
import { productLabel } from '../../lib/product-label';
import { lineMeasureMeta } from '../document-lines/measure-format';
import { WorkListPanel } from '../work-list/panel';
import { TripsSection } from './p5-1/trips-section';
import { p51Copy } from './p5-1/copy';
import { usePendingItems } from './p5-1/use-pending-items';
import { useTripDetail, useTrips } from './p5-1/use-trips';

export function Confirm({ order, readOnly }: { order: OutboundDocument; readOnly: boolean }) {
  const admin = useIsAdmin();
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
  const confirmBlock =
    trip?.status === 'weight_pending'
      ? p51Copy.confirmWeightPending
      : unassigned > 0
        ? p51Copy.confirmPendingUnassigned(unassigned)
        : null;
  const [entry, setEntry] = useState<ShipmentList | null>(null);
  const [awaitingResult, setAwaitingResult] = useState(false);
  const region = useRef<HTMLElement>(null);
  const { hash } = useLocation();
  const ready = !!shipments;
  useEffect(() => {
    if (ready && hash === '#' + dispatchAnchor) {
      region.current?.focus({ preventScroll: true });
      region.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [hash, order.id, ready]);
  const editable =
    !!shipments &&
    !readOnly &&
    ['open', 'partially_shipped'].includes(shipments.status) &&
    ['open', 'partially_shipped'].includes(order.status);
  const stale = shipments && entry && (entry.revision !== shipments.revision || entry.digest !== shipments.digest);
  async function prefill() {
    const result = await reload();
    if (!result.data || result.error || !['open', 'partially_shipped'].includes(result.data.status)) return false;
    setEntry(result.data);
    return true;
  }
  const entering = entry && !readOnly && (editable || awaitingResult);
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
  return (
    <>
      <OrderHeader order={order} data={shipments} readOnly={readOnly} />
      <ShipmentMetrics order={order} data={shipments} />
      <TripsSection order={order} editable={editable} />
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
            confirmBlock={confirmBlock}
            closedLineIds={closedLineIds}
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
        <section className="outbound-operations">
          <div data-testid="document-bottom-actions">
            <h2>{copy.actions}</h2>
            <Flex wrap gap="small" align="center">
              {shipments && !entry && !readOnly && <Workbench order={order} prefill={prefill} />}
              {editable && !entry && <Button onClick={() => void prefill()}>{text.prefill}</Button>}
              {editable && !entry && <ShipmentCloseActions id={order.id} number={order.orderNo} data={shipments} />}
              <OrderOperations order={order} readOnly={readOnly} />
            </Flex>
            {shipments && <ClosureEvidence data={shipments} />}
            <LifecyclePanel inline={{}} kind="outbound" id={order.id} readOnly={readOnly || !admin} />
          </div>
          {shipments && <ShipmentRecords data={shipments} />}
        </section>
        <WorkListPanel order={order} readOnly={readOnly} />
        <OrderLookups order={order} readOnly={readOnly} tripCount={trips.data?.items.length ?? 0} />
        <CustomFieldReadonlySection objectType="outbound_header" values={order.customFields} />
        <DocumentAudit kind="outbound" id={order.id} />
      </div>
      {editable && !entering && (
        <section className="object-confirm" aria-label={text.start}>
          <strong>{copy.balance('待发', shipments.remainingPackages, shipments.remainingWeightGrams)}</strong>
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
        </section>
      )}
    </>
  );
}

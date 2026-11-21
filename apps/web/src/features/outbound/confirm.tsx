import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from '@umijs/max';
import { dispatchAnchor } from './list-copy';
import { Alert, Button, Card, Flex, Skeleton } from 'antd';
import type { Detail, ShipmentList } from '@wms/contracts';
import { Workbench } from '../scan-workbench/workbench';
import { RequestError } from '../../components/RequestError';
import { ActualLines } from './actual-lines';
import { useShipments } from './use-shipments';
import { ShipmentEntry } from './shipment-entry';
import { ShipmentMetrics } from './shipment-metrics';
import { ShipmentCloseActions } from './shipment-close-actions';
import { ShipmentRecords } from './shipment-records';
import { shipmentCopy as text } from './shipment-copy';

export function Confirm({ order, readOnly, children }: { order: Detail; readOnly: boolean; children: ReactNode }) {
  const { data: shipments, error: shipmentError, refetch: reload } = useShipments(order.id);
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
  if (!shipments)
    return (
      <>
        {children}
        {shipmentError ? <RequestError error={shipmentError} retry={() => void reload()} /> : <Skeleton active />}
      </>
    );
  const editable =
    !readOnly &&
    ['open', 'partially_shipped'].includes(shipments.status) &&
    ['open', 'partially_shipped'].includes(order.status);
  const stale = entry && (entry.revision !== shipments.revision || entry.digest !== shipments.digest);
  async function prefill() {
    const result = await reload();
    if (!result.data || result.error || !['open', 'partially_shipped'].includes(result.data.status)) return false;
    setEntry(result.data);
    return true;
  }
  return (
    <Flex vertical gap="middle">
      <ShipmentMetrics data={shipments} />
      {children}
      {shipmentError && <RequestError error={shipmentError} retry={() => void reload()} />}
      <section ref={region} id={dispatchAnchor} tabIndex={-1} aria-label={text.actual}>
        <Card
          title={text.title}
          extra={
            <Flex gap="small" wrap>
              {!entry && !readOnly && <Workbench order={order} prefill={prefill} />}
              {editable && !entry && <Button onClick={() => void prefill()}>{text.prefill}</Button>}
              {editable && !entry && (
                <Button type="primary" onClick={() => setEntry(shipments)}>
                  {order.status === 'partially_shipped' ? text.continueShipping : text.start}
                </Button>
              )}
            </Flex>
          }
        >
          {stale && <Alert type="warning" title={awaitingResult ? text.checkResult : text.stale} />}
          {entry && !readOnly && (editable || awaitingResult) ? (
            <ShipmentEntry
              id={order.id}
              snapshot={entry}
              stale={!!stale}
              awaitingResult={awaitingResult}
              trackResult={setAwaitingResult}
              close={() => {
                setEntry(null);
                setAwaitingResult(false);
              }}
            />
          ) : (
            <ActualLines lines={shipments.lines} />
          )}
        </Card>
      </section>
      <ShipmentRecords data={shipments} />
      {editable && !entry && <ShipmentCloseActions id={order.id} number={order.orderNo} data={shipments} />}
    </Flex>
  );
}

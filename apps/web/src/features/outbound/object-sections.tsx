import { DateCorrectionPanel } from '../date-corrections/panel';
import { CorrectionSummaryPanel } from '../corrections/summary';
import { LifecyclePanel } from '../document-lifecycle/panel';
import { CorrectionDetailActions } from '../corrections/detail-actions';
import { Facts } from './facts';
import type { OutboundDocument } from './object-header';

type Props = { order: OutboundDocument; readOnly: boolean };
export function OrderOperations({ order, readOnly }: Props) {
  return (
    <>
      {!readOnly && (
        <CorrectionDetailActions
          inline
          primary={false}
          hidePrint
          hideUnavailable
          kind="outbound"
          id={order.id}
          number={order.orderNo}
          allowed={order.corrections?.allowed ?? false}
        />
      )}
      <LifecyclePanel inline={{}} kind="outbound" id={order.id} readOnly={readOnly} />
    </>
  );
}
export function OrderLookups({ order, readOnly }: Props) {
  return (
    <div>
      {order.corrections && (
        <CorrectionSummaryPanel summary={order.corrections} number={order.orderNo} createdAt={order.createdAt} />
      )}
      <DateCorrectionPanel target={{ kind: 'outbound', id: order.id }} readOnly={readOnly} />
      <Facts order={order} />
    </div>
  );
}

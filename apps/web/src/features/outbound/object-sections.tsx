import { Alert } from 'antd';
import { DateCorrectionPanel } from '../date-corrections/panel';
import { CorrectionSummaryPanel } from '../corrections/summary';
import { CorrectionDetailActions } from '../corrections/detail-actions';
import { useIsAdmin } from '../auth/role-gate';
import { billTypeText, documentExtraCopy } from '@wms/contracts';
import { formatTime } from '../../lib/format-time';
import { spacing } from '../../theme/design-tokens';
import { detailCopy as text } from '../inbound/detail-copy';
import { objectCopy as t } from './object-copy';
import { Facts } from './facts';
import { OwnerCapabilityTag } from '../master-data/owner-capability';
import type { OutboundDocument } from './object-header';

type Props = { order: OutboundDocument; readOnly: boolean };
export function OrderOperations({ order, readOnly }: Props) {
  const admin = useIsAdmin();
  return (
    <>
      {!readOnly && admin && (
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
    </>
  );
}
export function OrderLookups({ order, readOnly, tripCount = 0 }: Props & { tripCount?: number }) {
  const admin = useIsAdmin();
  const bound = order as OutboundDocument & { capabilityVersionNo?: number | null };
  const multipleTrips = tripCount >= 2;
  const fields = [
    [t.owner, order.ownerName ?? '历史未记录'],
    [t.customer, order.customerName],
    [t.warehouse, order.warehouseName],
    [t.plate, order.vehicleNo],
    [t.date, order.effectiveBusinessDate],
    [documentExtraCopy.billType, billTypeText('outbound', order.billType)],
    [documentExtraCopy.containerNo, order.containerNo],
    ['收货人', order.shipToName],
    ['电话', order.shipToPhone],
    ['地址', order.shipToAddress],
    ['备注', order.memo],
    ['建单人', order.createdBy],
    ['建单时间', formatTime(order.createdAt)],
  ];
  return (
    <div className="receipt-lookups">
      {multipleTrips ? (
        <Alert
          type="info"
          showIcon
          title={t.multiTripDateHint}
          style={{ marginBottom: spacing[8] }}
          data-testid="multi-trip-date-hint"
        />
      ) : null}
      <DateCorrectionPanel
        target={{ kind: 'outbound', id: order.id }}
        readOnly={readOnly || !admin || multipleTrips}
        renderHistory={(history, content) => (
          <details>
            <summary>
              {text.changes}
              {order.corrections?.records.length
                ? ' · ' + text.quantityChanges
                : history?.records.length
                  ? ' · ' + text.dateChanges
                  : history && order.corrections
                    ? ' · ' + text.noChanges
                    : ''}
            </summary>
            {order.corrections && (
              <CorrectionSummaryPanel
                inline
                summary={order.corrections}
                number={order.orderNo}
                createdAt={order.createdAt}
              />
            )}
            {content}
          </details>
        )}
      />
      <details className="object-information">
        <summary>{t.metadata}</summary>
        <dl className="object-meta">
          {fields.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value || text.missing}</dd>
            </div>
          ))}
        </dl>
        <Facts order={order} />
        <div style={{ marginTop: spacing[8] }}>
          <OwnerCapabilityTag
            ownerCode={order.ownerCode}
            boundVersionNo={bound.capabilityVersionNo}
            boundVersionProvided={'capabilityVersionNo' in order}
          />
        </div>
      </details>
    </div>
  );
}

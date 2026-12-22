import type { CorrectionKind } from '@wms/contracts';
import { outboundTripBusinessDateSql } from '../inventory/effective-date.ts';

// Called only with static SQL aliases, never request data. Unique version index selects one date per document.
export function effectiveBusinessDateSql(kind: CorrectionKind, alias: 'r' | 'o' | 'outbound_orders') {
  return `COALESCE((SELECT dc.after_date FROM document_date_corrections dc
    WHERE dc.document_kind='${kind}' AND dc.document_id=${alias}.id
    ORDER BY dc.revision DESC LIMIT 1),${alias}.business_date)`;
}

/**
 * R1 F10 订单级显示口径：有已确认趟时取最新已确认趟（trip_no 最大）的统一有效业务日
 * （outboundTripBusinessDateSql：最新趟级更正 > 仅当时已确认趟的历史整单兼容 > 趟原始业务日）；
 * 无已确认趟时沿用既有单据级整单日期更正投影。仅当 tripDatesReady（p52Ready）时引用趟/趟更正表，旧库回退原投影。
 */
export function outboundOrderEffectiveBusinessDateSql(
  alias: 'o' | 'outbound_orders',
  tripDatesReady: boolean,
): string {
  if (!tripDatesReady) return effectiveBusinessDateSql('outbound', alias);
  return `COALESCE((SELECT ${outboundTripBusinessDateSql('t')} FROM outbound_trips t
    WHERE t.order_id=${alias}.id AND t.status='confirmed'
    ORDER BY t.trip_no DESC LIMIT 1),${effectiveBusinessDateSql('outbound', alias)})`;
}

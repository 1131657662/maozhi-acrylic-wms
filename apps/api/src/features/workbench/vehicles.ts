import { WORKBENCH, workbenchCopy as copy, type WorkbenchPeriod } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { sqlDate } from '../../db/dates.ts';
import { businessText } from '../audit/projection.ts';
import { metric, select } from './metrics.ts';
import { outboundLabel } from './pending.ts';

export async function dashboardVehicles(db: Database, period: WorkbenchPeriod) {
  const bounds = [sqlDate(period.from), sqlDate(period.to)];
  const rows = await db.all(
    `WITH associations AS (
    SELECT id,vehicle_no FROM outbound_orders WHERE source_del_flag=0 AND source_id IS NULL AND created_at>=? AND created_at<=?
    UNION
    SELECT h.id,s.vehicle_no FROM outbound_shipments s JOIN outbound_orders h ON h.id=s.order_id
    WHERE h.source_del_flag=0 AND h.source_id IS NULL AND s.shipped_at>=? AND s.shipped_at<=?
  ), documents AS (
    SELECT 'outbound' AS kind,a.vehicle_no,o.id,o.order_no,o.status,o.scan_closed_at
    FROM associations a JOIN outbound_orders o ON o.id=a.id
    UNION ALL
    SELECT 'inbound',vehicle_no,id,receipt_no,posting_state,NULL FROM inbound_receipts
    WHERE source_del_flag=0 AND vehicle_no IS NOT NULL AND created_at>=? AND created_at<=?
  ) ${select} documents.*, (SELECT COUNT(DISTINCT kind,id) FROM documents) AS total,
    COUNT(*) OVER(PARTITION BY vehicle_no) AS vehicle_count FROM documents
    ORDER BY vehicle_no,order_no,id,kind LIMIT ?`,
    [...bounds, ...bounds, ...bounds, WORKBENCH.vehicleLimit],
  );
  return {
    total: metric(Number(rows[0]?.total ?? 0), '单', period),
    items: rows.map((row) => ({
      kind: row.kind === 'inbound' ? ('inbound' as const) : ('outbound' as const),
      vehicle: businessText(row.vehicle_no, copy.noVehicle),
      number: businessText(row.order_no, copy.numberMissing),
      label:
        row.kind === 'inbound'
          ? copy.inboundVehicleStatus[row.status as keyof typeof copy.inboundVehicleStatus]
          : outboundLabel(row),
      href: `/${row.kind}/${encodeURIComponent(String(row.id))}`,
      count: metric(Number(row.vehicle_count), '单', period),
    })),
  };
}

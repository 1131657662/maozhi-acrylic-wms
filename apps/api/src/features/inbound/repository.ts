import { z } from 'zod';
import { inboundReceiptSchema, SNAPSHOT_MISSING_TEXT, type InboundReceipt } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { decimalToGrams } from '../../db/weight.ts';
import { isoDate } from '../../db/dates.ts';
import { AppError } from '../../shared/errors.ts';
import { correctionSummary } from '../corrections/summary.ts';
import { effectiveBusinessDateSql } from '../date-corrections/projection.ts';

const headerSchema = inboundReceiptSchema.omit({ packages: true, weightGrams: true, lines: true });
const lineSchema = inboundReceiptSchema.shape.lines.element.extend({
  packages: z.coerce.number().int(),
  weightGrams: z.string().transform(decimalToGrams),
});
const headerSql = `SELECT r.id,r.receipt_no AS receiptNo,r.status,r.posting_state AS postingState,
  r.confirmation_operation_id AS confirmationOperationId,r.owner_code AS ownerCode,COALESCE(NULLIF(r.owner_name_snapshot,''),'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
  r.warehouse_code AS warehouseCode,COALESCE(NULLIF(r.warehouse_name_snapshot,''),'${SNAPSHOT_MISSING_TEXT}') AS warehouseName,r.memo,r.created_by AS createdBy,r.created_at AS createdAt,
  r.business_date AS businessDate,${effectiveBusinessDateSql('inbound', 'r')} AS effectiveBusinessDate,
  r.bill_type AS billType,r.container_no AS containerNo,r.delivery_no AS deliveryNo,r.vehicle_no AS vehicleNo,r.source_id AS sourceId,r.contact_id AS contactId,
  r.delivery_name AS deliveryName,r.delivery_phone AS deliveryPhone,r.delivery_address AS deliveryAddress,
  COALESCE(r.custom_fields,JSON_OBJECT()) AS customFields
  FROM inbound_receipts r`;
export async function getInbound(db: Database, id: string): Promise<InboundReceipt> {
  const header = await db.get(`${headerSql} WHERE r.source_del_flag=0 AND r.id=?`, [id]);
  if (!header) throw new AppError('NOT_FOUND', '入库单不存在', 404);
  const lines = z.array(lineSchema).parse(
    await db.all(
      `SELECT l.id,l.product_code AS productCode,COALESCE(NULLIF(l.product_name_snapshot,''),'${SNAPSHOT_MISSING_TEXT}') AS productName,
    l.product_model_snapshot AS productModel,l.package_type_snapshot AS packageType,
    l.measure_mode AS measureMode,l.batch_id AS batchId,l.batch_no_snapshot AS batchNo,NULLIF(l.grade,'') AS grade,
    COALESCE(l.piece_weights_json,JSON_ARRAY()) AS pieceWeightsGrams,
    l.packages,l.weight_tonnes AS weightGrams,l.memo,COALESCE(l.custom_fields,JSON_OBJECT()) AS customFields FROM inbound_lines l
    WHERE l.receipt_id=? AND l.source_del_flag=0 ORDER BY CASE WHEN LEFT(l.id, CHAR_LENGTH(l.receipt_id)+1)=CONCAT(l.receipt_id,'-') THEN l.id ELSE l.product_code END,l.id`,
      [id],
    ),
  );
  return inboundReceiptSchema.parse({
    ...headerSchema.parse({ ...header, createdAt: isoDate(header.createdAt) }),
    lines,
    corrections: await correctionSummary(db, {
      kind: 'inbound',
      id,
      lines,
      eligible: header.sourceId === null && header.postingState === 'confirmed' && header.status === 'confirmed',
    }),
    packages: lines.reduce((sum, line) => sum + line.packages, 0),
    weightGrams: lines.reduce((sum, line) => sum + line.weightGrams, 0),
  });
}
export async function listInbound(db: Database, query: { page: number; pageSize: number; keyword: string }) {
  const pattern = query.keyword.replace(/[!%_]/g, '!$&') + '%';
  const total = Number(
    (
      await db.get(
        "SELECT COUNT(*) AS total FROM inbound_receipts WHERE source_del_flag=0 AND receipt_no LIKE ? ESCAPE '!'",
        [pattern],
      )
    )?.total ?? 0,
  );
  const rows = await db.all(
    `${headerSql} WHERE r.source_del_flag=0 AND r.receipt_no LIKE ? ESCAPE '!' ORDER BY r.created_at DESC,r.id DESC LIMIT ? OFFSET ?`,
    [pattern, query.pageSize, (query.page - 1) * query.pageSize],
  );
  const items = await Promise.all(
    z
      .array(headerSchema)
      .parse(rows)
      .map((row) => getInbound(db, row.id)),
  );
  return { items, total, page: query.page, pageSize: query.pageSize };
}

import { shipmentListSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { getOrder } from '../outbound/repository.ts';
import { remainingTotal } from './policy.ts';
import { shipmentBasis } from '../corrections/shipment-basis.ts';
import { effectiveShipment } from '../corrections/effective.ts';
import { shipmentDisplay } from './display.ts';
import { correctionBucketLinesReady, p51Ready, p52Ready, p61Ready, stockJournalLayersReady } from '../../db/schema-support.ts';
import { outboundTripBusinessDateSql } from '../inventory/effective-date.ts';

export async function shipmentList(db: Database, id: string) {
  return db.readSnapshot(async (tx) => {
    const order = await getOrder(tx, id);
    const basis = await shipmentBasis(tx, id);
    const quantities = new Map(
      basis.map((sh) => [sh.shipmentLineId, effectiveShipment(sh, order.corrections?.records ?? [])]),
    );
    const tripReady = await p51Ready(tx);
    const tripDatesReady = tripReady && (await p52Ready(tx));
    const containerReady = tripReady && (await p61Ready(tx));
    const containerTypeReady = containerReady && Boolean(await tx.get("SHOW COLUMNS FROM outbound_trips LIKE 'container_type'"));
    const headers = await tx.all(
      tripReady
        ? `SELECT s.*,t.trip_no AS trip_no,t.status AS trip_status,
            ${containerReady ? 't.container_no' : 'NULL'} AS trip_container_no,
            ${containerTypeReady ? 't.container_type' : 'NULL'} AS trip_container_type,
            ${tripDatesReady ? `COALESCE(${outboundTripBusinessDateSql('t')},s.business_date)` : 'COALESCE(t.business_date,s.business_date)'} AS effective_business_date
            FROM outbound_shipments s
           LEFT JOIN outbound_trips t ON t.id=s.trip_id WHERE s.order_id=? ORDER BY s.seq`
        : 'SELECT s.*,NULL AS trip_container_no,NULL AS trip_container_type,s.business_date AS effective_business_date FROM outbound_shipments s WHERE s.order_id=? ORDER BY s.seq',
      [id],
    );
    const lines = await tx.all(
      `SELECT sl.*,l.product_code,l.product_name,l.measure_mode FROM outbound_shipment_lines sl
      JOIN outbound_shipments sh ON sh.id=sl.shipment_id JOIN outbound_lines l ON l.id=sl.order_line_id
      WHERE sh.order_id=? ORDER BY sl.id`,
      [id],
    );
    const layersReady = await stockJournalLayersReady(tx);
    const bucketRows = layersReady
      ? await tx.all(
          `SELECT j.operation_id,j.source_line_id,j.correction_id,j.batch_id,j.grade,j.piece_weight_grams,
            j.pieces_delta,pb.batch_no
          FROM stock_journal j LEFT JOIN product_batches pb ON pb.id=j.batch_id
          WHERE (j.order_id=? OR j.correction_id IN (${order.corrections?.records?.length ? order.corrections.records.map(() => '?').join(',') : 'NULL'}))
            AND j.inventory_layer='bucket' AND j.source_del_flag=0 ORDER BY j.id`,
          [id, ...(order.corrections?.records ?? []).map((record) => record.id)],
        )
      : [];
    const correctionIds = (order.corrections?.records ?? []).map((record) => record.id);
    const correctionShipment =
      layersReady && (await correctionBucketLinesReady(tx))
        ? new Map(
            (
              await tx.all(
                `SELECT b.correction_id,b.outbound_line_id,b.shipment_line_id FROM document_correction_bucket_lines b
                JOIN document_corrections c ON c.id=b.correction_id WHERE c.outbound_order_id=?`,
                [id],
              )
            ).map((row) => [
              `${String(row.correction_id)}\u0000${String(row.outbound_line_id)}`,
              String(row.shipment_line_id),
            ]),
          )
        : new Map<string, string>();
    const bucketDetails = (line: (typeof lines)[number]) => {
      const rows = bucketRows.filter(
        (row) =>
          row.source_line_id === line.order_line_id &&
          (row.operation_id === headers.find((header) => header.id === line.shipment_id)?.operation_id ||
            (row.correction_id != null &&
              correctionIds.includes(String(row.correction_id)) &&
              correctionShipment.get(`${String(row.correction_id)}\u0000${String(row.source_line_id)}`) ===
                String(line.id))),
      );
      const keys = new Map<
        string,
        {
          batchId: string | null;
          batchNo: string | null;
          grade: string | null;
          pieceWeightGrams: number;
          pieces: number;
          effectivePieces: number;
        }
      >();
      for (const row of rows) {
        const key = `${row.batch_id ?? ''}\u0000${row.grade ?? ''}\u0000${row.piece_weight_grams}`;
        const item = keys.get(key) ?? {
          batchId: row.batch_id == null ? null : String(row.batch_id),
          batchNo: row.batch_no == null ? null : String(row.batch_no),
          grade: row.grade == null ? null : String(row.grade),
          pieceWeightGrams: Number(row.piece_weight_grams),
          pieces: 0,
          effectivePieces: 0,
        };
        const delta = -Number(row.pieces_delta);
        if (row.correction_id == null) item.pieces += delta;
        item.effectivePieces += delta;
        keys.set(key, item);
      }
      const buckets = [...keys.values()]
        .filter((item) => item.pieces > 0 || item.effectivePieces > 0)
        .sort((a, b) => a.pieceWeightGrams - b.pieceWeightGrams)
        .map((item) => ({
          batchId: item.batchId,
          batchNo: item.batchNo,
          grade: item.grade,
          pieceWeightGrams: item.pieceWeightGrams,
          pieces: item.pieces,
          weightGrams: item.pieces * item.pieceWeightGrams,
          effectivePieces: item.effectivePieces,
          effectiveWeightGrams: item.effectivePieces * item.pieceWeightGrams,
        }));
      return {
        buckets,
        effective: {
          packages: buckets.reduce((sum, item) => sum + item.effectivePieces, 0),
          weightGrams: buckets.reduce((sum, item) => sum + item.effectiveWeightGrams, 0),
        },
        original: {
          packages: buckets.reduce((sum, item) => sum + item.pieces, 0),
          weightGrams: buckets.reduce((sum, item) => sum + item.weightGrams, 0),
        },
      };
    };
    const closed = await tx.get(
      'SELECT short_closed_at,short_close_reason,short_closed_packages,short_closed_grams FROM outbound_orders WHERE id=?',
      [id],
    );
    // R1-F05：单头 short_closed_packages/grams 保留为首次短关的原始记录（不随后续更正覆盖）；
    // 当前有效短关量由短关关闭行（plan_change_id IS NULL）有效值汇总得出；旧库（未 053）沿用单头原值。
    const originalShort = {
      packages: Number(closed?.short_closed_packages ?? 0),
      weightGrams: Number(closed?.short_closed_grams ?? 0),
    };
    let effectiveShort = originalShort;
    if (closed?.short_closed_at && tripReady) {
      const sums = await tx.get(
        `SELECT COALESCE(SUM(cancelled_packages),0) AS packages,COALESCE(SUM(cancelled_weight_grams),0) AS weightGrams
         FROM outbound_line_closures WHERE order_id=? AND plan_change_id IS NULL`,
        [id],
      );
      effectiveShort = { packages: Number(sums?.packages ?? 0), weightGrams: Number(sums?.weightGrams ?? 0) };
    }
    const complete = await tx.get(
      `SELECT created_at FROM operation_log WHERE target_id=? AND (action='outbound.complete' OR
        (action IN ('outbound.confirm','outbound.correction') AND JSON_VALID(after_json)
         AND JSON_UNQUOTE(JSON_EXTRACT(after_json,'$.status'))='confirmed')) ORDER BY id DESC LIMIT 1`,
      [id],
    );
    const remaining = ['short_closed', 'cancelled', 'voided'].includes(order.status)
      ? { packages: 0, weightGrams: 0 }
      : remainingTotal(order);
    return shipmentListSchema.parse({
      ...shipmentDisplay(order),
      containerReady,
      nextSeq: tripReady
        ? Number(
            (await tx.get('SELECT COALESCE(MAX(trip_no),0)+1 AS n FROM outbound_trips WHERE order_id=?', [id]))?.n,
          )
        : Number(headers.at(-1)?.seq ?? 0) + 1,
      items: headers.map((row) => ({
        id: row.id,
        seq: Number(row.seq),
        tripId: row.trip_id == null ? null : String(row.trip_id),
        tripNo: row.trip_no == null ? null : Number(row.trip_no),
        tripStatus: row.trip_status == null ? null : String(row.trip_status),
        vehicleNo: row.vehicle_no,
 containerNo: row.trip_container_no == null ? null : String(row.trip_container_no),
 containerType: row.trip_container_type === 'large' || row.trip_container_type === 'small' ? row.trip_container_type : null,
        shippedAt: isoDate(row.shipped_at),
        businessDate: row.business_date,
        effectiveBusinessDate: String(row.effective_business_date ?? row.business_date),
        operator: row.operator,
        packages: lines
          .filter((line) => line.shipment_id === row.id)
          .reduce((sum, line) => sum + Number(line.packages), 0),
        weightGrams: lines
          .filter((line) => line.shipment_id === row.id)
          .reduce((sum, line) => sum + Number(line.weight_grams), 0),
        effectivePackages: lines
          .filter((line) => line.shipment_id === row.id)
          .reduce((sum, line) => sum + quantities.get(String(line.id))!.effective.packages, 0),
        effectiveWeightGrams: lines
          .filter((line) => line.shipment_id === row.id)
          .reduce((sum, line) => sum + quantities.get(String(line.id))!.effective.weightGrams, 0),
        lines: lines
          .filter((line) => line.shipment_id === row.id)
          .map((line) => {
            const bucket = line.measure_mode === 'piece_weight' ? bucketDetails(line) : null;
            const effective = bucket?.effective ?? quantities.get(String(line.id))!.effective;
            const original = bucket?.original ?? quantities.get(String(line.id))!.original;
            return {
              lineId: line.order_line_id,
              shipmentLineId: String(line.id),
              productCode: line.product_code,
              productName: line.product_name,
              lineDisposition: line.line_disposition === 'not_shipped' ? 'not_shipped' : 'shipped',
              notShippedReason: line.not_shipped_reason == null ? null : String(line.not_shipped_reason),
              measureMode: line.measure_mode === 'piece_weight' ? 'piece_weight' : 'package_tonne',
              packages: Number(line.packages),
              weightGrams: Number(line.weight_grams),
              effectivePackages: effective.packages,
              effectiveWeightGrams: effective.weightGrams,
              effectivePieces: line.measure_mode === 'piece_weight' ? effective.packages : 0,
              correctionPackages: effective.packages - original.packages,
              correctionWeightGrams: effective.weightGrams - original.weightGrams,
              overageReason: line.overage_reason,
              buckets: bucket?.buckets ?? [],
            };
          }),
      })),
      remainingPackages: remaining.packages,
      remainingWeightGrams: remaining.weightGrams,
      completedAt: complete
        ? isoDate(complete.created_at)
        : order.status === 'confirmed' && headers.length
          ? isoDate(headers.at(-1)!.shipped_at)
          : null,
      shortClosure: closed?.short_closed_at
        ? {
            at: isoDate(closed.short_closed_at),
            reason: closed.short_close_reason,
            packages: effectiveShort.packages,
            weightGrams: effectiveShort.weightGrams,
            originalPackages: originalShort.packages,
            originalWeightGrams: originalShort.weightGrams,
          }
        : null,
    });
  });
}

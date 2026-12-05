import type { Database, Row } from '../../db/mysql.ts';
import { decimalToGrams } from '../../db/weight.ts';
import { legacyConfirmationFrom } from '../outbound/original-actual.ts';

function validMovement(row: Row, doc: { id: string; warehouse: string }) {
  return (
    row.source_del_flag === 0 &&
    row.order_id === doc.id &&
    row.warehouse_code === doc.warehouse &&
    row.packages_before !== null &&
    row.packages_after !== null &&
    row.tonnes_before !== null &&
    row.tonnes_after !== null &&
    Number(row.packages_after) - Number(row.packages_before) === Number(row.packages_delta) &&
    decimalToGrams(row.tonnes_after) - decimalToGrams(row.tonnes_before) === decimalToGrams(row.tonnes_delta)
  );
}

interface ShipmentLineEvidence {
  id: string;
  shipmentId: string;
  orderLineId: string;
  packages: number;
  weightGrams: number;
  measureMode: 'package_tonne' | 'piece_weight';
  productCode: string;
}

async function shipmentMatches(db: Database, header: Row, journals: Row[], lines: ShipmentLineEvidence[]) {
  const expected = await db.all(
    `SELECT l.product_code,SUM(sl.packages) AS packages,SUM(sl.weight_grams) AS grams
    FROM outbound_shipment_lines sl JOIN outbound_lines l ON l.id=sl.order_line_id
    WHERE sl.shipment_id=? AND l.order_id=? AND l.measure_mode<>'piece_weight'
      AND (sl.packages<>0 OR sl.weight_grams<>0) GROUP BY l.product_code`,
    [String(header.id), String(header.order_id)],
  );
  // 旧确认可能为显式 0/0 行写过零变化流水；P5-0 起不再写零变化行。
  // 两侧都忽略零变化，保证历史发货证据与新发货证据可同样撤销/更正。
  const aggregateRows = journals.filter(
    (row) =>
      row.inventory_layer === 'aggregate' && (Number(row.packages_delta) !== 0 || decimalToGrams(row.tonnes_delta) !== 0),
  );
  const validAggregate =
    expected.length === 0
      ? aggregateRows.length === 0
      : expected.length === aggregateRows.length &&
        new Set(aggregateRows.map((row) => row.product_code)).size === aggregateRows.length &&
        expected.every((line) =>
          aggregateRows.some(
            (row) =>
              row.product_code === line.product_code &&
              Number(row.packages_delta) === -Number(line.packages) &&
              decimalToGrams(row.tonnes_delta) === -Number(line.grams),
          ),
        );
  if (!validAggregate) return false;
  const bucketLines = lines.filter((line) => line.measureMode === 'piece_weight');
  const bucketRows = journals.filter((row) => row.inventory_layer === 'bucket');
  if (
    bucketRows.length !==
    bucketLines.reduce((sum, line) => sum + bucketRows.filter((row) => row.source_line_id === line.orderLineId).length, 0)
  )
    return false;
  return bucketLines.every((line) => {
    const linked = bucketRows.filter((row) => row.source_line_id === line.orderLineId);
    if (line.packages === 0 && line.weightGrams === 0) return linked.length === 0;
    return (
      linked.length > 0 &&
      linked.every(
        (row) =>
          row.product_code === line.productCode &&
          row.pieces_before !== null &&
          row.pieces_after !== null &&
          Number(row.pieces_after) - Number(row.pieces_before) === Number(row.pieces_delta) &&
          Number(row.pieces_after) >= 0 &&
          Number(row.pieces_before) >= 0,
      ) &&
      linked.reduce((sum, row) => sum + Number(row.pieces_delta), 0) === -line.packages &&
      linked.reduce((sum, row) => sum + Number(row.pieces_delta) * Number(row.piece_weight_grams), 0) ===
        -line.weightGrams
    );
  });
}

export async function originalShipmentEvidence(
  db: Database,
  doc: { id: string; warehouse: string },
  operations: Row[],
) {
  const headers = await db.all(
    'SELECT id,order_id,seq,operation_id FROM outbound_shipments WHERE order_id=? ORDER BY seq',
    [doc.id],
  );
  const legacy = await db.all(`SELECT lj.* ${legacyConfirmationFrom} AND lj.order_id=? ORDER BY lj.id`, [doc.id]);
  const legacyOperations = new Set(legacy.map((row) => row.operation_id));
  if (!headers.length) return legacyOperations.size === operations.length ? undefined : null;
  if (
    legacyOperations.size > 1 ||
    headers.length + legacyOperations.size !== operations.length ||
    [...legacyOperations].some((id) => !operations.some((o) => o.id === id)) ||
    headers.some((h, index) => Number(h.seq) !== index + 1 || !operations.some((o) => o.id === h.operation_id))
  )
    return null;
  const journals = await db.all('SELECT * FROM stock_journal WHERE order_id=? ORDER BY id', [doc.id]);
  if (
    journals.some(
      (row) =>
        row.source_del_flag !== 0 ||
        (!legacyOperations.has(row.operation_id) && !headers.some((h) => h.operation_id === row.operation_id)),
    )
  )
    return null;
  const lines = (
    await db.all(
      `SELECT sl.id,sl.shipment_id,sl.order_line_id,sl.packages,sl.weight_grams,l.measure_mode,l.product_code
      FROM outbound_shipment_lines sl JOIN outbound_lines l ON l.id=sl.order_line_id
      JOIN outbound_shipments sh ON sh.id=sl.shipment_id WHERE sh.order_id=?`,
      [doc.id],
    )
  ).map((row) => ({
    id: String(row.id),
    shipmentId: String(row.shipment_id),
    orderLineId: String(row.order_line_id),
    packages: Number(row.packages),
    weightGrams: Number(row.weight_grams),
    measureMode: row.measure_mode === 'piece_weight' ? ('piece_weight' as const) : ('package_tonne' as const),
    productCode: String(row.product_code),
  }));
  if (lines.some((line) => line.packages < 0 || line.weightGrams < 0)) return null;
  if (legacy.length) {
    const firstModern = journals.find((row) => !legacyOperations.has(row.operation_id));
    if (!firstModern || legacy.some((row) => BigInt(String(row.id)) >= BigInt(String(firstModern.id)))) return null;
    const duplicates = await db.all(
      'SELECT product_code FROM outbound_lines WHERE order_id=? GROUP BY product_code HAVING COUNT(*)>1',
      [doc.id],
    );
    if (duplicates.length) return null; // Pre-016 lines were unique by product; never guess a legacy allocation.
  }
  for (const header of headers) {
    const headerLines = lines.filter((line) => line.shipmentId === header.id);
    const operationRows = journals.filter((row) => row.operation_id === header.operation_id);
    if (
      !operationRows.every((row) => row.inventory_layer !== 'aggregate' || validMovement(row, doc)) ||
      !(await shipmentMatches(db, header, operationRows, headerLines))
    )
      return null;
  }
  return { originalOperationId: String(legacy[0]?.operation_id ?? headers[0]!.operation_id), journals };
}

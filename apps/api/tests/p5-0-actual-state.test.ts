import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, actor } from './fixture.ts';
import { createOutboundPlan } from '../src/features/outbound/plans.ts';
import { getOrder } from '../src/features/outbound/repository.ts';
import { confirmOutbound } from '../src/features/outbound/confirm.ts';
import { shipmentList } from '../src/features/shipments/read.ts';
import type { Database } from '../src/db/mysql.ts';

async function plan(db: Database, lines = 2) {
  return createOutboundPlan(
    db,
    {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P50',
      lines: Array.from({ length: lines }, () => ({
        productCode: 'ACR-032',
        plannedPackages: 10,
        plannedWeightGrams: 3000000,
      })),
    },
    randomUUID(),
    actor,
  );
}
async function confirm(db: Database, id: string, lines: unknown[]) {
  const before = await getOrder(db, id);
  return confirmOutbound(db, {
    planId: id,
    expected: before,
    lines: lines as never,
    key: randomUUID(),
    actor,
  });
}

test('P5-0 not_shipped 保留本趟 0/0 记录，未装行零库存/零流水', async () => {
  const c = await fixture();
  try {
    const order = await plan(c.db);
    const stockBefore = await c.db.get('SELECT packages,weight_tonnes FROM stock_aggregate');
    const shipped = await confirm(c.db, order.id, [
      { lineId: order.lines[0]!.id, lineDisposition: 'shipped', actualPackages: 1, actualWeightGrams: 200000 },
      {
        lineId: order.lines[1]!.id,
        lineDisposition: 'not_shipped',
        actualPackages: null,
        actualWeightGrams: null,
        notShippedReason: '上游取消本趟',
      },
    ]);
    assert.equal(shipped.status, 'partially_shipped');
    const lines = await c.db.all(
      `SELECT sl.order_line_id,sl.line_disposition,sl.packages,sl.weight_grams,sl.not_shipped_reason
       FROM outbound_shipment_lines sl JOIN outbound_shipments sh ON sh.id=sl.shipment_id
       WHERE sh.order_id=? ORDER BY sl.id`,
      [order.id],
    );
    assert.deepEqual(
      lines.map((row) => ({
        line: row.order_line_id,
        disposition: row.line_disposition,
        packages: Number(row.packages),
        grams: Number(row.weight_grams),
        reason: row.not_shipped_reason,
      })),
      [
        { line: order.lines[0]!.id, disposition: 'shipped', packages: 1, grams: 200000, reason: null },
        { line: order.lines[1]!.id, disposition: 'not_shipped', packages: 0, grams: 0, reason: '上游取消本趟' },
      ],
    );
    const stockAfter = await c.db.get('SELECT packages,weight_tonnes FROM stock_aggregate');
    assert.deepEqual(stockAfter, { packages: Number(stockBefore!.packages) - 1, weight_tonnes: '1.6000' });
    const journals = await c.db.all(
      'SELECT packages_delta,tonnes_delta,source_line_id FROM stock_journal WHERE order_id=? ORDER BY id',
      [order.id],
    );
    assert.equal(journals.length, 1);
    assert.equal(Number(journals[0]!.packages_delta), -1);
    const read = await shipmentList(c.db, order.id);
    const shipmentLines = read.items.flatMap((item) => item.lines);
    assert.deepEqual(
      shipmentLines.map((line) => [line.lineDisposition, line.notShippedReason, line.packages, line.weightGrams]),
      [
        ['shipped', null, 1, 200000],
        ['not_shipped', '上游取消本趟', 0, 0],
      ],
    );
    const auditRow = await c.db.get(
      "SELECT after_json FROM operation_log WHERE action='outbound.confirm' AND target_id=? ORDER BY id DESC LIMIT 1",
      [order.id],
    );
    const audit = JSON.parse(String(auditRow!.after_json)) as {
      lineDispositions: Array<{ lineNo: number; disposition: string; packages: number; weightGrams: number }>;
    };
    assert.deepEqual(
      audit.lineDispositions.map((line) => [line.lineNo, line.disposition, line.packages, line.weightGrams]),
      [
        [1, 'shipped', 1, 200000],
        [2, 'not_shipped', 0, 0],
      ],
    );
    console.log('P50_NOT_SHIPPED shipped=1/200000 not=0/0 stock=-1/200000 journals=1 read/audit=true');
  } finally {
    await c.dispose();
  }
});

test('P5-0 空白不补零：单边实发 422 ACTUAL_QUANTITY_INCOMPLETE；待补/未录 422 TRIP_NOT_READY', async () => {
  const c = await fixture();
  try {
    const order = await plan(c.db);
    const oneSide = async (line: unknown) =>
      assert.rejects(confirm(c.db, order.id, [line]), (error: Error & { code: string; status: number }) => {
        assert.equal(error.code, 'ACTUAL_QUANTITY_INCOMPLETE');
        assert.equal(error.status, 422);
        return true;
      });
    await oneSide({
      lineId: order.lines[0]!.id,
      lineDisposition: 'shipped',
      actualPackages: 1,
      actualWeightGrams: null,
    });
    await oneSide({
      lineId: order.lines[0]!.id,
      actualPackages: 1,
      actualWeightGrams: null,
      lineDisposition: 'weight_pending',
    });
    await oneSide({
      lineId: order.lines[0]!.id,
      lineDisposition: 'shipped',
      actualPackages: null,
      actualWeightGrams: 301000,
    });

    const pending = await assert.rejects(
      confirm(c.db, order.id, [
        { lineId: order.lines[0]!.id, lineDisposition: 'weight_pending', actualPackages: null, actualWeightGrams: null },
        { lineId: order.lines[1]!.id, lineDisposition: 'shipped', actualPackages: 1, actualWeightGrams: 200000 },
      ]),
      (error: Error & { code: string; status: number; data: { lines: unknown[] } }) => {
        assert.equal(error.code, 'TRIP_NOT_READY');
        assert.equal(error.status, 422);
        assert.equal(error.data.lines.length, 1);
        return true;
      },
    );
    void pending;

    const missing = await assert.rejects(
      confirm(c.db, order.id, [
        { lineId: order.lines[0]!.id, lineDisposition: 'shipped', actualPackages: 1, actualWeightGrams: 200000 },
      ]),
      (error: Error & { code: string }) => {
        assert.equal(error.code, 'TRIP_NOT_READY');
        return true;
      },
    );
    void missing;
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_shipments'))?.n), 0);
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_journal WHERE order_id=?', [order.id]))?.n),
      0,
    );
    console.log('P50_BLANK one_side=422 incomplete pending/missing=422 trip_not_ready writes=0');
  } finally {
    await c.dispose();
  }
});

test('P5-0 not_shipped 带实发/道具/原因字段 422 ACTUAL_QUANTITY_INVALID', async () => {
  const c = await fixture();
  try {
    const order = await plan(c.db, 1);
    await assert.rejects(
      confirm(c.db, order.id, [
        {
          lineId: order.lines[0]!.id,
          lineDisposition: 'not_shipped',
          actualPackages: 1,
          actualWeightGrams: 200000,
        },
      ]),
      (error: Error & { code: string }) => {
        assert.equal(error.code, 'ACTUAL_QUANTITY_INVALID');
        return true;
      },
    );
    await assert.rejects(
      confirm(c.db, order.id, [
        {
          lineId: order.lines[0]!.id,
          lineDisposition: 'not_shipped',
          actualPackages: 0,
          actualWeightGrams: 0,
          notShippedReason: '未装',
          overageReason: '不应填写',
        },
      ]),
      (error: Error & { code: string }) => {
        assert.equal(error.code, 'ACTUAL_QUANTITY_INVALID');
        return true;
      },
    );
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_journal WHERE order_id=?', [order.id]))?.n),
      0,
    );
    console.log('P50_INVALID not_shipped_positive=422 reason/overage=422 writes=0');
  } finally {
    await c.dispose();
  }
});

test('P5-0 旧库（051）shipped 继续可用，not_shipped fail closed', async () => {
  const c = await fixture('051_stock_view_drop');
  try {
    const order = await plan(c.db, 2);
    const ok = await confirm(c.db, order.id, [
      { lineId: order.lines[0]!.id, actualPackages: 1, actualWeightGrams: 200000 },
      { lineId: order.lines[1]!.id, actualPackages: 0, actualWeightGrams: 0 },
    ]);
    assert.equal(ok.status, 'partially_shipped');
    const columns = await c.db.all(
      `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='outbound_shipment_lines'`,
    );
    assert.equal(
      columns.some((row) => row.name === 'line_disposition'),
      false,
    );

    const second = await plan(c.db);
    await assert.rejects(
      confirm(c.db, second.id, [
        {
          lineId: second.lines[0]!.id,
          lineDisposition: 'not_shipped',
          actualPackages: null,
          actualWeightGrams: null,
        },
        { lineId: second.lines[1]!.id, lineDisposition: 'shipped', actualPackages: 1, actualWeightGrams: 200000 },
      ]),
      (error: Error & { code: string; status: number }) => {
        assert.equal(error.code, 'SCHEMA_NOT_MIGRATED');
        assert.equal(error.status, 409);
        return true;
      },
    );
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_shipments WHERE order_id=?', [second.id]))?.n),
      0,
    );
    console.log('P50_OLD_DB shipped=ok not_shipped=409 schema_not_migrated zero_write=true');
  } finally {
    await c.dispose();
  }
});

test('P5-0 A5.6 未进计划行确认 422 LINE_NOT_IN_PLAN 且零写入', async () => {
  const c = await fixture();
  try {
    const order = await plan(c.db, 1);
    const stockBefore = await c.db.get('SELECT packages,weight_tonnes FROM stock_aggregate');
    await assert.rejects(
      confirm(c.db, order.id, [
        {
          lineId: 'P50-NOT-IN-PLAN',
          lineDisposition: 'shipped',
          actualPackages: 1,
          actualWeightGrams: 200000,
        },
      ]),
      (error: Error & { code: string; status: number }) => {
        assert.equal(error.code, 'LINE_NOT_IN_PLAN');
        assert.equal(error.status, 422);
        return true;
      },
    );
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_shipments'))?.n), 0);
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_journal WHERE order_id=?', [order.id]))?.n),
      0,
    );
    assert.deepEqual(await c.db.get('SELECT packages,weight_tonnes FROM stock_aggregate'), stockBefore);
    console.log('P50_A5_6 not_in_plan=422 shipments=0 journals=0 stock_unchanged=true');
  } finally {
    await c.dispose();
  }
});

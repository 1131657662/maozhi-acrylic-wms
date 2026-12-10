import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  listFields,
  reportAgingSchema,
  reportDetailsSchema,
  reportStockSummarySchema,
  reportTurnoverSchema,
} from '@wms/contracts';
import { derivedReportFixture, reportFixture, reportParams } from './report-fixture.ts';

const range = { ...reportParams };

async function read(
  f: Awaited<ReturnType<typeof reportFixture>>,
  kind: string,
  query: Record<string, string>,
) {
  return (
    await f.api
      .get(`/api/v1/web/reports/${kind}`)
      .query(query)
      .set('Cookie', f.cookie)
      .expect(200)
  ).body.data as Record<string, unknown>;
}

test('P9 收发存：groupBy 三口径、期初-期末-差额、同快照同 asOf、单数去重', async () => {
  const f = await reportFixture();
  try {
    const product = reportStockSummarySchema.parse(await read(f, 'stock-summary', { ...range, groupBy: 'product' }));
    assert.equal(product.meta.kind, 'report-stock-summary');
    assert.equal(product.meta.groupBy, 'product');
    assert.equal(product.meta.asOf, product.watermarks.asOf);
    assert.equal(product.meta.asOf, product.meta.watermarks.asOf);
    assert.ok(product.summary.reconciliation);
    assert.equal(product.summary.reconciliation.inboundGrams, product.report.reconciliation.inboundGrams);
    assert.ok(product.summary.kpis.length >= 5);
    assert.ok(product.items.length > 0);
    for (const row of product.items) {
      assert.equal(row.groupBy, 'product');
      assert.notEqual(row.ownerName, '');
      assert.notEqual(row.productCode, '');
      if (row.openingGrams !== null && row.closingGrams !== null && row.differenceGrams !== null) {
        assert.equal(
          row.closingGrams,
          row.openingGrams +
            row.inboundGrams -
            row.outboundGrams +
            row.adjustmentGrams +
            row.otherMovementGrams +
            row.differenceGrams,
        );
      }
    }
    const sum = (rows: { inboundGrams: number }[]) => rows.reduce((total, row) => total + row.inboundGrams, 0);
    assert.equal(sum(product.items), product.totals.inboundGrams);
    assert.equal(product.viewToken.length, 64);
    // 旧 /reports/monthly 重定向参数（scope/basis/sortBy/pageSize）原样兼容。
    const legacy = reportStockSummarySchema.parse(
      await read(f, 'stock-summary', {
        scope: 'inventory',
        basis: 'posted',
        fromDay: '2026-01-01',
        toDay: '2026-03-31',
        product: 'RPT-P',
        groupBy: 'product',
        sortBy: 'period',
        direction: 'asc',
        page: '1',
        pageSize: '20',
      }),
    );
    assert.equal(legacy.meta.filters.basis, 'posted');
    assert.equal(legacy.chart.kind, 'stock-summary');
    assert.ok(legacy.chart.points.length >= 2);
    assert.ok(legacy.chart.series?.length);

    const warehouse = reportStockSummarySchema.parse(
      await read(f, 'stock-summary', { ...range, groupBy: 'warehouse' }),
    );
    assert.ok(warehouse.items.length > 0);
    for (const row of warehouse.items) {
      assert.equal(row.groupBy, 'warehouse');
      assert.equal(row.productCode, '');
      assert.notEqual(row.warehouseCode, '');
      assert.notEqual(row.ownerName, '');
    }
    assert.equal(sum(warehouse.items), warehouse.totals.inboundGrams);

    const owner = reportStockSummarySchema.parse(await read(f, 'stock-summary', { ...range, groupBy: 'owner' }));
    assert.ok(owner.items.length > 0);
    for (const row of owner.items) {
      assert.equal(row.groupBy, 'owner');
      assert.equal(row.productCode, '');
      assert.equal(row.warehouseCode, '');
      assert.notEqual(row.ownerName, '');
    }
    assert.equal(sum(owner.items), owner.totals.inboundGrams);

    // 单数按业务单号去重：分组后的单数不得超过各商品单数之和。
    for (const row of owner.items) {
      const parts = product.items.filter(
        (part) => part.ownerName === row.ownerName && part.period === row.period,
      );
      if (!parts.length || row.inboundDocuments === null) continue;
      const partDocuments = parts.reduce((total, part) => total + (part.inboundDocuments ?? 0), 0);
      assert.ok(row.inboundDocuments <= partDocuments);
    }

    for (const query of [
      { ...range, groupBy: 'product', owner: 'NOPE-OWNER' },
      { ...range, groupBy: 'product', toDay: '2099-01-01' },
    ])
      await f.api
        .get('/api/v1/web/reports/stock-summary')
        .query(query)
        .set('Cookie', f.cookie)
        .expect(422);
    console.log(
      'P9_SUMMARY',
      JSON.stringify({
        productRows: product.items.length,
        warehouseRows: warehouse.items.length,
        ownerRows: owner.items.length,
        asOf: product.meta.asOf,
      }),
    );
  } finally {
    await f.dispose();
  }
});

test('P9 统一信封：明细无图表、meta/summary/related 与 viewToken 同快照', async () => {
  const f = await reportFixture();
  try {
    const details = reportDetailsSchema.parse(await read(f, 'details', range));
    assert.equal(details.chart.kind, 'none');
    assert.equal(details.meta.kind, 'report-details');
    assert.equal(details.meta.asOf, details.watermarks.asOf);
    assert.ok(details.summary.kpis.some((item) => item.key === 'inboundGrams'));
    assert.ok(details.related.some((item) => item.kind === 'report-stock-summary'));
    assert.ok(details.related.every((item) => !('viewToken' in item.params)));
    assert.equal(details.viewToken.length, 64);
  } finally {
    await f.dispose();
  }
});

test('P9 库龄/周转空态原因：不足 2 完整月与无数据不画假图', async () => {
  const f = await derivedReportFixture();
  try {
    const turnover = reportTurnoverSchema.parse(
      await read(f, 'turnover', {
        ...range,
        fromDay: '2026-01-01',
        toDay: '2026-01-31',
      }),
    );
    assert.equal(turnover.chart.kind, 'turnover');
    assert.equal(turnover.chart.emptyReason, 'insufficient-points');
    assert.equal(turnover.meta.asOf, turnover.watermarks.asOf);
    assert.ok(turnover.summary.kpis.some((item) => item.key === 'turns'));

    const aging = reportAgingSchema.parse(
      await read(f, 'aging', {
        ...range,
        cutoffDay: '2026-03-31',
        product: 'RPT-NOT-EXIST',
      }),
    );
    assert.equal(aging.chart.kind, 'aging');
    assert.equal(aging.chart.emptyReason, 'no-data');
    assert.equal(aging.items.length, 0);
    assert.equal(aging.summary.kpis.find((item) => item.key === 'coverage')?.value, null);

    const emptyTurnover = reportTurnoverSchema.parse(
      await read(f, 'turnover', { ...range, product: 'RPT-NOT-EXIST' }),
    );
    assert.equal(emptyTurnover.chart.emptyReason, 'no-data');
  } finally {
    await f.dispose();
  }
});

test('P9 月度汇总下线：report-monthly 读接口与导出 kind 均不再可用', async () => {
  const f = await reportFixture();
  try {
    await f.api
      .get('/api/v1/web/reports/monthly')
      .query(range)
      .set('Cookie', f.cookie)
      .expect(422);
    await f.api
      .post('/api/v1/web/exports')
      .set('Cookie', f.cookie)
      .set('Origin', 'http://localhost:5173')
      .send({
        requestId: randomUUID(),
        kind: 'report-monthly',
        scope: 'all',
        query: range,
        columns: ['period'],
        viewToken: 'a'.repeat(64),
        selected: [],
      })
      .expect(422);
    assert.equal(listFields['report-monthly'], listFields['report-stock-summary']);
  } finally {
    await f.dispose();
  }
});

test('P9 收发存单数按 fromDay/toDay 本地日截断（partial month）', async () => {
  const f = await reportFixture();
  try {
    // 用两笔带来源单号的 1 月入库（5 日/20 日）验证：fromDay=1-10 时只应统计 20 日单。
    const owner = await f.db.get(
      "SELECT owner_code FROM master_products WHERE code='RPT-P1'",
    );
    const ownerCode = String(owner!.owner_code);
    await f.db.run(
      "UPDATE stock_journal SET source_del_flag=1 WHERE warehouse_code='RPT-W1' AND product_code='RPT-P1'",
    );
    const seed = async (sourceId: string, createTime: string, orderNo: string, before: number, after: number) =>
      f.db.run(
        `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,
          created_at,source_id,source_business_type,source_order_no,source_del_flag,source_row_json,
          effective_date,effective_date_source)
        VALUES('RPT-W1',?,'RPT-P1',1,'0.1000',?,?,'inbound',?,0,?,'2026-01-05','created_at')`,
        [
          ownerCode,
          `${createTime.slice(0, 10)} 02:00:00`,
          sourceId,
          orderNo,
          JSON.stringify({
            create_time: createTime,
            before_qty: before,
            after_qty: after,
            before_weight: `${before}.0000`,
            after_weight: `${after}.0000`,
          }),
        ],
      );
    await seed('P9-PARTIAL-EARLY', '2026-01-05 10:00:00', 'P9-DOC-EARLY', 0, 1);
    await seed('P9-PARTIAL-LATE', '2026-01-20 10:00:00', 'P9-DOC-LATE', 1, 2);
    const query = { ...range, product: 'RPT-P1', warehouse: 'RPT-W1', groupBy: 'product' };
    const full = reportStockSummarySchema.parse(await read(f, 'stock-summary', query));
    const partial = reportStockSummarySchema.parse(
      await read(f, 'stock-summary', { ...query, fromDay: '2026-01-10' }),
    );
    const janFull = full.items.find((row) => row.period === '2026-01')!;
    const janPartial = partial.items.find((row) => row.period === '2026-01')!;
    assert.equal(janFull.inboundDocuments, 2);
    assert.equal(janFull.inboundGrams, 200_000);
    assert.equal(janPartial.inboundDocuments, 1, '1 月上旬的入库单不应计入 partial 的月份行');
    assert.equal(janPartial.inboundGrams, 100_000);
    assert.equal(janPartial.outboundDocuments, 0);
    console.log(
      'P9_PARTIAL_DOCS',
      JSON.stringify({ full: janFull.inboundDocuments, partial: janPartial.inboundDocuments }),
    );
  } finally {
    await f.dispose();
  }
});

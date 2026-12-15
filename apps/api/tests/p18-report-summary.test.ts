import test from 'node:test';
import assert from 'node:assert/strict';
import {
  listFields,
  reportDetailsSchema,
  reportStockSummarySchema,
  stockJournalReportSchema,
} from '@wms/contracts';
import { reportFixture } from './report-fixture.ts';

const base = {
  source: 'erp-product',
  fromDay: '2026-01-01',
  toDay: '2026-03-31',
  pageSize: '200',
  direction: 'asc',
};

async function readSummary(
  f: Awaited<ReturnType<typeof reportFixture>>,
  query: Record<string, string>,
) {
  return reportStockSummarySchema.parse(
    (
      await f.api
        .get('/api/v1/web/reports/stock-summary')
        .query(query)
        .set('Cookie', f.cookie)
        .expect(200)
    ).body.data,
  );
}

test('P18 收发存：productModel 来自 master_products.model，details/流水报表同步', async () => {
  for (const kind of [
    'report-details',
    'report-stock-summary',
    'report-turnover',
    'report-aging',
    'report-count-variance',
  ] as const)
    assert.ok(
      listFields[kind].some((field) => field.key === 'productModel'),
      `${kind} 字段声明包含 productModel`,
    );
  const f = await reportFixture();
  try {
    await f.db.run("UPDATE master_products SET model='规格P1', source_model='旧源P1' WHERE code='RPT-P1'");
    const product = await readSummary(f, { ...base, product: 'RPT-P1', groupBy: 'product' });
    assert.ok(product.items.length > 0);
    for (const row of product.items) assert.equal(row.productModel, '规格P1');
    // 仓库分组不绑定单一商品，型号为空串。
    const warehouse = await readSummary(f, { ...base, product: 'RPT-P1', groupBy: 'warehouse' });
    assert.ok(warehouse.items.length > 0);
    for (const row of warehouse.items) assert.equal(row.productModel, '');

    const details = reportDetailsSchema.parse(
      (
        await f.api
          .get('/api/v1/web/reports/details')
          .query({ ...base, product: 'RPT-P1' })
          .set('Cookie', f.cookie)
          .expect(200)
      ).body.data,
    );
    assert.ok(details.items.length > 0);
    for (const row of details.items) assert.equal(row.productModel, '规格P1');

    const journal = stockJournalReportSchema.parse(
      (
        await f.api
          .get('/api/v1/web/stock/journal')
          .query({ fromDay: '2026-01-01', toDay: '2026-03-31', product: 'RPT-P1', pageSize: 20 })
          .set('Cookie', f.cookie)
          .expect(200)
      ).body.data,
    );
    assert.ok(journal.items.length > 0);
    for (const row of journal.items) assert.equal(row.productModel, '规格P1');
  } finally {
    await f.dispose();
  }
});

test('P18 收发存：trendMonths 只扩展图表趋势区间，表格仍按 fromDay/toDay', async () => {
  const f = await reportFixture();
  try {
    const query = { ...base, product: 'RPT-P1', groupBy: 'product' };
    const legacy = await readSummary(f, query);
    assert.equal(legacy.chart.range, undefined);
    assert.deepEqual(
      legacy.chart.points.map((point) => point.month),
      ['2026-01', '2026-02', '2026-03'],
    );

    const trend = await readSummary(f, { ...query, trendMonths: '6' });
    assert.deepEqual(trend.chart.range, { fromDay: '2025-10-01', toDay: '2026-03-31' });
    assert.deepEqual(
      trend.chart.points.map((point) => point.month),
      ['2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03'],
    );
    // 表格/汇总仍按 fromDay/toDay。
    assert.deepEqual(
      [...new Set(trend.items.map((row) => row.period))],
      ['2026-01', '2026-02', '2026-03'],
    );
    assert.equal(trend.total, legacy.total);
    assert.equal(trend.summary.reconciliation!.inboundGrams, legacy.summary.reconciliation!.inboundGrams);
    // 同快照同 asOf/watermark。
    assert.equal(trend.meta.asOf, trend.watermarks.asOf);
    assert.equal(trend.chart.points.at(-1)!.month, '2026-03');

    const oneMonth = await readSummary(f, { ...query, trendMonths: '1' });
    assert.deepEqual(oneMonth.chart.range, { fromDay: '2026-03-01', toDay: '2026-03-31' });
    assert.deepEqual(oneMonth.chart.points.map((point) => point.month), ['2026-03']);

    for (const bad of [{ trendMonths: '0' }, { trendMonths: '25' }, { activity: 'bad' }])
      await f.api
        .get('/api/v1/web/reports/stock-summary')
        .query({ ...query, ...bad })
        .set('Cookie', f.cookie)
        .expect(422);
  } finally {
    await f.dispose();
  }
});

test('P18 收发存：activity 过滤、movementCounts 全量计数、服务端排序与跨页一致', async () => {
  const f = await reportFixture();
  try {
    const gapQuery = { ...base, product: 'RPT-GAP', groupBy: 'product' };
    const gapAll = await readSummary(f, gapQuery);
    assert.equal(gapAll.total, 3);
    assert.deepEqual(gapAll.summary.movementCounts, { total: 3, moved: 1, unmoved: 2 });

    const moved = await readSummary(f, { ...gapQuery, activity: 'moved' });
    assert.deepEqual(moved.items.map((row) => row.period), ['2026-03']);
    assert.deepEqual(moved.summary.movementCounts, gapAll.summary.movementCounts, 'activity 不改变基础计数');
    assert.equal(moved.total, 1);

    const unmoved = await readSummary(f, { ...gapQuery, activity: 'unmoved' });
    assert.deepEqual(unmoved.items.map((row) => row.period), ['2026-01', '2026-02']);
    assert.deepEqual(unmoved.summary.movementCounts, gapAll.summary.movementCounts);
    assert.equal(unmoved.total, 2);

    const activityDesc = await readSummary(f, { ...gapQuery, sortBy: 'activity', direction: 'desc' });
    assert.equal(activityDesc.items[0]!.period, '2026-03', '有变动优先');
    const activityAsc = await readSummary(f, { ...gapQuery, sortBy: 'activity', direction: 'asc' });
    assert.equal(activityAsc.items[0]!.period, '2026-01', '方向反转时无变动优先');

    const byInboundDesc = await readSummary(f, { ...gapQuery, sortBy: 'inboundGrams', direction: 'desc' });
    const inbound = byInboundDesc.items.map((row) => row.inboundGrams);
    assert.deepEqual(inbound, [...inbound].sort((left, right) => right - left));
    assert.equal(inbound[0], 300_000);

    // 跨页：pageSize=20，全量计数不随分页变化。
    const page1 = await readSummary(f, { ...base, product: '', groupBy: 'product', pageSize: '20', page: '1' });
    const page2 = await readSummary(f, { ...base, product: '', groupBy: 'product', pageSize: '20', page: '2' });
    const all = await readSummary(f, { ...base, product: '', groupBy: 'product', pageSize: '200' });
    assert.ok(all.total > 20, `需要超过一页的数据，实际 ${all.total}`);
    assert.equal(page1.items.length, 20);
    assert.ok(page2.items.length > 0);
    assert.deepEqual(page1.summary.movementCounts, all.summary.movementCounts);
    assert.deepEqual(page2.summary.movementCounts, all.summary.movementCounts);
    assert.equal(all.summary.movementCounts!.total, all.total);
    assert.equal(
      all.summary.movementCounts!.moved + all.summary.movementCounts!.unmoved,
      all.summary.movementCounts!.total,
    );
  } finally {
    await f.dispose();
  }
});

test('P18 收发存：非月末 toDay 时趋势末月截至 toDay，不推未来且表格仍按本期', async () => {
  const f = await reportFixture();
  try {
    const tableQuery = {
      ...base,
      fromDay: '2026-11-01',
      toDay: '2026-12-14',
      product: 'RPT-P1',
      groupBy: 'product',
    };
    const plain = await readSummary(f, tableQuery);
    const trend = await readSummary(f, { ...tableQuery, trendMonths: '12' });
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    // 趋势窗口：以表格 toDay 所在月为末月的最近 12 个自然月，结束日仍是表格 toDay（非月末不推未来）。
    assert.deepEqual(trend.chart.range, { fromDay: '2026-01-01', toDay: '2026-12-14' });
    assert.equal(trend.chart.range!.toDay, tableQuery.toDay);
    assert.ok(trend.chart.range!.toDay <= today, '趋势结束日不得晚于上海今天');
    assert.equal(trend.chart.points.length, 12);
    assert.deepEqual(
      trend.chart.points.map((point) => point.month),
      ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'],
    );
    assert.equal(trend.chart.points.at(-1)!.month, '2026-12');
    assert.ok(
      trend.chart.points.every(
        (point) =>
          point.month >= trend.chart.range!.fromDay.slice(0, 7) &&
          point.month <= trend.chart.range!.toDay.slice(0, 7),
      ),
      '趋势点不越过 range 月份',
    );

    // 表格/汇总/对账仍按表格期间，不被趋势窗口拉宽。
    assert.deepEqual([...new Set(trend.items.map((row) => row.period))], ['2026-11', '2026-12']);
    assert.equal(trend.meta.fromDay, '2026-11-01');
    assert.equal(trend.meta.toDay, '2026-12-14');
    assert.equal(trend.meta.filters.trendMonths, '12');
    assert.deepEqual(trend.summary.reconciliation, plain.summary.reconciliation);
    assert.deepEqual(trend.summary.kpis, plain.summary.kpis);
    assert.deepEqual(trend.totals, plain.totals);
    assert.equal(trend.total, plain.total);
    assert.deepEqual(trend.items, plain.items);

    // 未传 trendMonths 保持旧行为：无 range、图表按表格期间。
    assert.equal(plain.chart.range, undefined);
    assert.deepEqual(plain.chart.points.map((point) => point.month), ['2026-11', '2026-12']);

    // 同快照/同 asOf/watermark；chart.totals 与 12 个点合计一致。
    assert.equal(trend.meta.asOf, trend.watermarks.asOf);
    assert.equal(trend.meta.asOf, trend.meta.watermarks.asOf);
    assert.equal(trend.meta.watermarks.journalMaxId, trend.watermarks.journalMaxId);
    for (const key of ['inboundGrams', 'outboundGrams', 'netGrams', 'inboundPackages', 'outboundPackages'] as const) {
      const pointSum = trend.chart.points.reduce((sum, point) => sum + point[key], 0);
      assert.equal(trend.chart.totals[key], pointSum, `chart.totals.${key} 等于趋势点合计`);
    }
  } finally {
    await f.dispose();
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  reportAgingSchema,
  reportCountVarianceSchema,
  reportTurnoverSchema,
} from '@wms/contracts';
import { derivedReportFixture, reportFixture } from './report-fixture.ts';
import { reportMasters } from '../../../scripts/report-fixtures.ts';
import { insertStockCell } from '../../../scripts/stock-fixture.ts';
import type { Database } from '../src/db/mysql.ts';

const HASH = 'a'.repeat(64);
const tonnes = (grams: number) => (grams / 1_000_000).toFixed(4);
const turnoverRange = {
  source: 'erp-product',
  fromDay: '2026-02-01',
  toDay: '2026-05-06',
  product: 'P18-',
};
const agingRange = {
  source: 'erp-product',
  fromDay: '2026-02-01',
  toDay: '2026-05-06',
  cutoffDay: '2026-09-01',
  product: 'P18-',
};

async function readTurnover(
  f: Awaited<ReturnType<typeof derivedReportFixture>>,
  query: Record<string, string>,
) {
  const response = await f.api
    .get('/api/v1/web/reports/turnover')
    .query(query)
    .set('Cookie', f.cookie)
    .expect(200);
  return reportTurnoverSchema.parse(response.body.data);
}

async function readAging(
  f: Awaited<ReturnType<typeof derivedReportFixture>>,
  query: Record<string, string>,
) {
  const response = await f.api
    .get('/api/v1/web/reports/aging')
    .query(query)
    .set('Cookie', f.cookie)
    .expect(200);
  return reportAgingSchema.parse(response.body.data);
}

interface SeedEvent {
  day: string;
  type: 'inbound' | 'outbound' | 'check';
  packages: number;
  grams: number;
}

/**
 * 合成 P18 增量夹具：按时间顺序插入历史流水（保证全局 localTime 单调，逐日余额可验证），
 * 并写入与最后一条流水一致的聚合库存，供周转分类/库龄快捷入口混合样本使用。
 */
async function seedMonotonicProducts(db: Database) {
  const ownerCode = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
  const warehouse = 'P18-WH';
  const fixtures: { code: string; events: SeedEvent[] }[] = [
    // 无出库（净出库 0 且平均库存 > 0）。
    { code: 'P18-NO', events: [{ day: '2026-01-05 10:00:00', type: 'inbound', packages: 5, grams: 5_000_000 }] },
    // 零余额流转（窗口内无收发且可验证 → emptyNotApplicable）。
    {
      code: 'P18-ZERO',
      events: [
        { day: '2026-01-06 10:00:00', type: 'check', packages: 0, grams: 0 },
      ],
    },
    // 可计算（窗口内出库 4t，平均库存 > 0）。
    {
      code: 'P18-CAL',
      events: [
        { day: '2026-01-20 10:00:00', type: 'inbound', packages: 1, grams: 1_000_000 },
        { day: '2026-02-02 10:00:00', type: 'inbound', packages: 10, grams: 10_000_000 },
        { day: '2026-02-20 10:00:00', type: 'outbound', packages: -4, grams: -4_000_000 },
      ],
    },
    // 窗口开始后才有首笔流水（期初未知 → emptyUnverifiable）。
    {
      code: 'P18-EMPTY',
      events: [{ day: '2026-03-01 10:00:00', type: 'inbound', packages: 2, grams: 2_000_000 }],
    },
  ];
  await db.transaction(async (tx) => {
    await reportMasters(tx, warehouse);
    for (const fixture of fixtures) {
      await reportMasters(tx, fixture.code);
      let before = { q: 0, g: 0 };
      for (const event of fixture.events) {
        const after = { q: before.q + event.packages, g: before.g + event.grams };
        const source = JSON.stringify({
          create_time: event.day,
          before_qty: before.q,
          after_qty: after.q,
          before_weight: tonnes(before.g),
          after_weight: tonnes(after.g),
        });
        await tx.run(
          `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,created_at,
            source_id,source_business_type,source_del_flag,source_row_json,packages_before,packages_after,
            tonnes_before,tonnes_after,effective_date,effective_date_source)
           VALUES(?,?,?,?,?,?,?,?,0,?,?,?,?,?,?,?)`,
          [
            warehouse,
            ownerCode,
            fixture.code,
            event.packages,
            tonnes(event.grams),
            event.day,
            randomUUID(),
            event.type,
            source,
            before.q,
            after.q,
            tonnes(before.g),
            tonnes(after.g),
            event.day.slice(0, 10),
            'created_at',
          ],
        );
        before = after;
      }
      await insertStockCell(tx, {
        warehouseCode: warehouse,
        ownerCode,
        productCode: fixture.code,
        packages: before.q,
        tonnes: tonnes(before.g),
        sourceRowJson: JSON.stringify({ stock_qty: before.q, stock_weight: tonnes(before.g) }),
      });
    }
  });
}

test('P18 周转：category 分类/计数、risk 与数值排序、跨页全量计数、productModel', async () => {
  const f = await derivedReportFixture();
  try {
    await seedMonotonicProducts(f.db);
    await f.db.run("UPDATE master_products SET model='规格P18' WHERE code LIKE 'P18-%'");
    const all = await readTurnover(f, turnoverRange);
    assert.equal(all.total, 4);
    assert.deepEqual(all.summary.categories, {
      noOutbound: 1,
      calculable: 1,
      empty: 2,
      emptyNotApplicable: 1,
      emptyUnverifiable: 1,
    });
    const categories = all.summary.categories!;
    assert.equal(categories.noOutbound + categories.calculable + categories.empty, all.total);
    assert.equal(categories.empty, categories.emptyNotApplicable + categories.emptyUnverifiable);
    for (const row of all.items) assert.equal(row.productModel, '规格P18');
    // 整体 KPI 仍沿用 null+原因口径，不因分类计数改公式。
    const turnsKpi = all.summary.kpis.find((item) => item.key === 'turns')!;
    assert.ok(turnsKpi, 'KPI 仍返回 turns');
    assert.ok(turnsKpi.value === null ? Boolean(turnsKpi.reason) : typeof turnsKpi.value === 'number');

    const noOutboundRow = all.items.find((row) => row.productCode === 'P18-NO')!;
    assert.equal(noOutboundRow.turns, '0.0000');
    assert.equal(noOutboundRow.turnoverDays, null);
    assert.equal(noOutboundRow.averageInventory, '5.0000');
    const calculableRow = all.items.find((row) => row.productCode === 'P18-CAL')!;
    assert.notEqual(calculableRow.turns, null);
    assert.notEqual(calculableRow.turnoverDays, null);
    assert.equal(all.items.find((row) => row.productCode === 'P18-EMPTY')!.checkState, '不可验证');
    assert.equal(all.items.find((row) => row.productCode === 'P18-ZERO')!.checkState, '可验证');

    const noOutbound = await readTurnover(f, { ...turnoverRange, category: 'noOutbound' });
    assert.deepEqual(noOutbound.items.map((row) => row.productCode), ['P18-NO']);
    assert.deepEqual(noOutbound.summary.categories, all.summary.categories, 'category 不改基础计数');
    assert.equal(noOutbound.total, 1);
    const calculable = await readTurnover(f, { ...turnoverRange, category: 'calculable' });
    assert.deepEqual(calculable.items.map((row) => row.productCode), ['P18-CAL']);
    const empty = await readTurnover(f, { ...turnoverRange, category: 'empty' });
    assert.deepEqual(
      empty.items.map((row) => row.productCode).sort(),
      ['P18-EMPTY', 'P18-ZERO'],
    );
    assert.deepEqual(empty.summary.categories, all.summary.categories);

    // risk desc：noOutbound（平均库存降序）→ calculable（天数降序）→ empty。
    const riskDesc = await readTurnover(f, { ...turnoverRange, sortBy: 'risk', direction: 'desc' });
    assert.deepEqual(
      riskDesc.items.map((row) => row.productCode),
      ['P18-NO', 'P18-CAL', 'P18-ZERO', 'P18-EMPTY'],
    );
    // risk asc 反向：empty → calculable → noOutbound。
    const riskAsc = await readTurnover(f, { ...turnoverRange, sortBy: 'risk', direction: 'asc' });
    assert.deepEqual(
      riskAsc.items.map((row) => row.productCode),
      ['P18-EMPTY', 'P18-ZERO', 'P18-CAL', 'P18-NO'],
    );

    // 数值排序：null 恒排在已知值之后。
    const byDays = await readTurnover(f, { ...turnoverRange, sortBy: 'turnoverDays', direction: 'desc' });
    assert.equal(byDays.items[0]!.productCode, 'P18-CAL');
    assert.ok(byDays.items.slice(1).every((row) => row.turnoverDays === null));
    const byAverage = await readTurnover(f, { ...turnoverRange, sortBy: 'averageInventory', direction: 'desc' });
    const averages = byAverage.items.map((row) => row.averageInventory);
    assert.equal(averages.at(-1), null, '平均库存未知排在最后');
    const knownAverages = averages
      .filter((value): value is string => value !== null)
      .map(Number);
    assert.deepEqual(knownAverages, [...knownAverages].sort((left, right) => right - left));
    const byNet = await readTurnover(f, { ...turnoverRange, sortBy: 'netOutboundGrams', direction: 'desc' });
    assert.equal(byNet.items[0]!.productCode, 'P18-CAL');
    const nets = byNet.items.map((row) => row.netOutboundGrams ?? Number.NEGATIVE_INFINITY);
    assert.deepEqual(nets, [...nets].sort((left, right) => right - left));

    // 跨页：第 2 页无行但计数仍为全量。
    const page2 = await readTurnover(f, { ...turnoverRange, page: '2', pageSize: '20' });
    assert.equal(page2.items.length, 0);
    assert.equal(page2.total, 4);
    assert.deepEqual(page2.summary.categories, all.summary.categories);

    await f.api
      .get('/api/v1/web/reports/turnover')
      .query({ ...turnoverRange, category: 'bad' })
      .set('Cookie', f.cookie)
      .expect(422);
  } finally {
    await f.dispose();
  }
});

test('P18 库龄：quick 过滤/quickCounts 全量计数，整体超 90 天占比仍为 null+原因', async () => {
  const f = await derivedReportFixture();
  try {
    await seedMonotonicProducts(f.db);
    await f.db.run("UPDATE master_products SET model='规格P18' WHERE code LIKE 'P18-%'");
    await f.db.run("UPDATE master_products SET model='规格COMP' WHERE code='B3C-COMP'");
    const all = await readAging(f, agingRange);
    assert.equal(all.total, 4);
    // P18-NO / P18-CAL / P18-EMPTY 截止日已超 90 天；P18-ZERO 余额为 0；无不可归龄行。
    assert.deepEqual(all.summary.quickCounts, { all: 4, over90: 3, unaged: 0 });
    for (const row of all.items) assert.equal(row.productModel, '规格P18');
    // P20-27/N12：覆盖率 1 位小数；余额为 0 的 P18-ZERO 覆盖率仍为未知（null），不补 0%。
    assert.equal(all.items.find((row) => row.productCode === 'P18-ZERO')!.coverage, null);
    for (const row of all.items)
      if (row.coverage !== null)
        assert.match(row.coverage, /^-?\d+\.\d%$/, `coverage 1 位：${row.coverage}`);

    const over90 = await readAging(f, { ...agingRange, quick: 'over90' });
    assert.deepEqual(
      over90.items.map((row) => row.productCode).sort(),
      ['P18-CAL', 'P18-EMPTY', 'P18-NO'],
    );
    assert.deepEqual(over90.summary.quickCounts, all.summary.quickCounts, 'quick 不改基础计数');
    assert.equal(over90.total, 3);
    assert.notEqual(over90.chart.over90Percent, null, '筛选后全部可验证才给整体占比');
    assert.match(over90.chart.over90Percent!, /^\d+\.\d$/, 'P20-27/N12：超 90 天占比 1 位小数（字符串不带 %）');

    const unaged = await readAging(f, { ...agingRange, quick: 'unaged' });
    assert.equal(unaged.items.length, 0);
    assert.equal(unaged.total, 0);
    assert.deepEqual(unaged.summary.quickCounts, all.summary.quickCounts);
    // 无行不画假图。
    assert.equal(unaged.chart.empty, true);
    assert.equal(unaged.chart.emptyReason, 'no-data');

    const page2 = await readAging(f, { ...agingRange, page: '2', pageSize: '20' });
    assert.equal(page2.items.length, 0);
    assert.equal(page2.total, 4);
    assert.deepEqual(page2.summary.quickCounts, all.summary.quickCounts);

    // 存在不可归龄行时：整体超 90 天占比保持 null+原因，不按行拼整体值。
    const compQuery = {
      source: 'erp-product',
      fromDay: '2026-04-01',
      toDay: '2026-05-06',
      cutoffDay: '2026-09-01',
      product: 'B3C-COMP',
    };
    const comp = await readAging(f, compQuery);
    assert.equal(comp.total, 1);
    assert.deepEqual(comp.summary.quickCounts, { all: 1, over90: 0, unaged: 1 });
    assert.equal(comp.items[0]!.productModel, '规格COMP');
    assert.equal(comp.items[0]!.unagedGrams, 5_000_000);
    assert.equal(comp.chart.over90Percent, null);
    const over90Kpi = comp.summary.kpis.find((item) => item.key === 'over90Grams')!;
    assert.equal(over90Kpi.value, null);
    assert.ok(over90Kpi.reason);
    assert.ok(comp.chart.reasons.some((reason) => reason.includes('无法计算')));
    const compUnaged = await readAging(f, { ...compQuery, quick: 'unaged' });
    assert.deepEqual(compUnaged.items.map((row) => row.productCode), ['B3C-COMP']);
    assert.deepEqual(compUnaged.summary.quickCounts, comp.summary.quickCounts);

    await f.api
      .get('/api/v1/web/reports/aging')
      .query({ ...agingRange, quick: 'bad' })
      .set('Cookie', f.cookie)
      .expect(422);
  } finally {
    await f.dispose();
  }
});

test('P18 盘点差异：行带 productModel（来自 master_products.model），保持默认 scope=diff', async () => {
  const f = await reportFixture();
  try {
    await f.db.run("UPDATE master_products SET model='型号CV' WHERE code='RPT-P1'");
    const warehouse = await f.db.get('SELECT code FROM master_warehouses ORDER BY code LIMIT 1');
    const warehouseCode = String(warehouse!.code);
    const id = randomUUID();
    await f.db.run(
      `INSERT INTO stocktakes(id,number,warehouse_code,scope_kind,inventory_layer,status,snapshot_at,
        journal_watermark,snapshot_hash,revision,line_count,created_by,operation_id)
      VALUES(?,?,?,'warehouse','aggregate','counting','2026-02-10 02:00:00',0,?,0,1,'owner',NULL)`,
      [id, 'P18-ST-0001', warehouseCode, HASH],
    );
    await f.db.run(
      `INSERT INTO stocktake_snapshots(stocktake_id,product_code,product_name,packages,weight_tonnes)
      VALUES(?,'RPT-P1','RPT-P1',5,'5.0000')`,
      [id],
    );
    await f.db.run(
      `INSERT INTO stocktake_readings(stocktake_id,product_code,packages,weight_tonnes,revision)
      VALUES(?,'RPT-P1',4,'4.0000',0)`,
      [id],
    );
    const data = reportCountVarianceSchema.parse(
      (
        await f.api
          .get('/api/v1/web/reports/count-variance')
          .query({ fromDay: '2026-02-01', toDay: '2026-02-28', product: 'RPT-P1' })
          .set('Cookie', f.cookie)
          .expect(200)
      ).body.data,
    );
    const row = data.items.find((item) => item.productCode === 'RPT-P1');
    assert.ok(row, '默认 scope=diff 应返回有差异的盘点行');
    assert.equal(row.productModel, '型号CV');
    assert.equal(row.differencePackages, -1);
  } finally {
    await f.dispose();
  }
});

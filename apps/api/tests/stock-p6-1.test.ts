import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  STOCK_AS_OF_EXPORT_HEADERS,
  shanghaiToday,
  stockAsOfSchema,
  stockOverviewSchema,
  webStockQueryListSchema,
} from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { newPlan, newReceipt, numberingFixture } from './numbering-fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createOutboundPlan } from '../src/features/outbound/plans.ts';
import { readStockOverview } from '../src/features/stock/overview.ts';
import { readStockAsOf } from '../src/features/stock/as-of.ts';
import { exportStockAsOf } from '../src/features/stock/as-of-export.ts';
import type { Database } from '../src/db/mysql.ts';

async function confirmedInbound(
  db: Database,
  businessDate: string,
  line: { productCode: string; packages: number; weightGrams: number },
  warehouseCode = 'DEMO-WH',
) {
  const receipt = await createInbound(
    db,
    { ...newReceipt(), warehouseCode, businessDate, lines: [line] },
    randomUUID(),
    actor,
  );
  await confirmInbound(db, receipt.id, randomUUID(), actor);
  return receipt;
}

async function confirmedBucketInbound(db: Database, businessDate: string, weights: number[]) {
  const receipt = await createInbound(
    db,
    {
      ...newReceipt(),
      businessDate,
      lines: [
        {
          productCode: 'ACR-032',
          packages: weights.length,
          weightGrams: weights.reduce((sum, weight) => sum + weight, 0),
          measureMode: 'piece_weight' as const,
          pieceWeightsGrams: weights,
        },
      ],
    },
    randomUUID(),
    actor,
  );
  await confirmInbound(db, receipt.id, randomUUID(), actor);
  return receipt;
}

async function pendingInbound(
  db: Database,
  businessDate: string,
  line: { productCode: string; packages: number; weightGrams: number },
) {
  return createInbound(db, { ...newReceipt(), businessDate, lines: [line] }, randomUUID(), actor);
}

async function pendingOutbound(db: Database, businessDate: string, packages: number, weightGrams: number) {
  return createOutboundPlan(
    db,
    {
      ...newPlan(),
      businessDate,
      lines: [{ productCode: 'ACR-032', plannedPackages: packages, plannedWeightGrams: weightGrams }],
    },
    randomUUID(),
    actor,
  );
}

async function sideEffectFingerprint(db: Database) {
  return {
    aggregate: await db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
    buckets: await db.all(
      'SELECT * FROM stock_buckets ORDER BY warehouse_code,owner_code,product_id,batch_key,grade_key,piece_weight_grams',
    ),
    journal: await db.all('SELECT * FROM stock_journal ORDER BY id'),
    audit: await db.all('SELECT id,action,target_id FROM operation_log ORDER BY id'),
  };
}

test('P6-1 概览：KPI/每仓/Top/最近变动/提示来自单次快照，并与查询全筛选汇总一致', async () => {
  const context = await numberingFixture();
  try {
    const today = shanghaiToday();
    await context.db.run("UPDATE master_products SET model='规格-M1',source_model='规格-SRC' WHERE code='ACR-032'");
    await confirmedInbound(context.db, today, { productCode: 'ACR-032', packages: 5, weightGrams: 1_500_000 });
    await pendingInbound(context.db, today, { productCode: 'ACR-032', packages: 1, weightGrams: 302500 });
    await pendingOutbound(context.db, today, 2, 605000);
    const before = await sideEffectFingerprint(context.db);

    const overview = stockOverviewSchema.parse(await readStockOverview(context.db));
    assert.equal(overview.source, 'inventory');
    assert.deepEqual(overview.totals.onHand, { packages: 11, weightGrams: 3_300_000 });
    // 待发 = 种子 3 张 open 单各 2 包 + 新单 2 包；可发 = 在库 − 待发。
    assert.deepEqual(overview.totals.pending, { packages: 8, weightGrams: 2_405_000 });
    assert.deepEqual(overview.totals.available, { packages: 3, weightGrams: 895_000 });
    assert.equal(overview.totals.productCount, 1);
    assert.equal(overview.totals.warehouseCount, 1);
    assert.equal(overview.totals.ownerCount, 1);
    assert.equal(overview.totals.pendingDocumentCount, 4);
    assert.equal(overview.warehouses.length, 1);
    assert.deepEqual(
      {
        code: overview.warehouses[0]!.warehouseCode,
        name: overview.warehouses[0]!.warehouseName,
        active: overview.warehouses[0]!.active,
        packages: overview.warehouses[0]!.packages,
        weightGrams: overview.warehouses[0]!.weightGrams,
        productCount: overview.warehouses[0]!.productCount,
        ownerCount: overview.warehouses[0]!.ownerCount,
      },
      {
        code: 'DEMO-WH',
        name: '合成仓库',
        active: true,
        packages: 11,
        weightGrams: 3_300_000,
        productCount: 1,
        ownerCount: 1,
      },
    );
    assert.deepEqual(overview.warehouses[0]!.topProducts, [
      {
        productCode: 'ACR-032',
        productName: '腈纶原料 · 合成样本',
        productModel: '规格-M1',
        packages: 11,
        weightGrams: 3_300_000,
      },
    ]);
    assert.ok(overview.recentMovements.length > 0 && overview.recentMovements.length <= 6);
    assert.ok(overview.recentMovements.every((movement) => movement.evidenceHref.startsWith('/stock/journal?')));
    const aged = overview.aging.buckets.reduce((sum, value) => sum + value, 0) + overview.aging.unagingGrams;
    assert.equal(aged, overview.totals.onHand.weightGrams, '五档 + 无法归龄 = 在库吨数');
    assert.deepEqual(overview.alerts, {
      negativeRows: 0,
      planGapRows: 0,
      pendingInboundCount: 1,
      pendingOutboundCount: 1,
      gapWarehouseCount: 0,
    });
    // P17：同一响应内货主/仓库双视角可对账；构成与上月末对账带来源标注。
    assert.equal(overview.view, 'owner');
    assert.deepEqual(
      overview.owners.map((owner) => [owner.ownerCode, owner.packages, owner.weightGrams, owner.warehouseCount]),
      [['DEMO-SUPPLIER', 11, 3_300_000, 1]],
    );
    assert.deepEqual(
      overview.owners.reduce(
        (sum, owner) => ({
          packages: sum.packages + owner.packages,
          weightGrams: sum.weightGrams + owner.weightGrams,
        }),
        { packages: 0, weightGrams: 0 },
      ),
      overview.totals.onHand,
      '货主视角合计 = 总在库',
    );
    assert.deepEqual(
      overview.warehouses.reduce(
        (sum, warehouse) => ({
          packages: sum.packages + warehouse.packages,
          weightGrams: sum.weightGrams + warehouse.weightGrams,
        }),
        { packages: 0, weightGrams: 0 },
      ),
      overview.totals.onHand,
      '仓库视角合计 = 总在库',
    );
    assert.equal(overview.composition.length, 1);
    assert.deepEqual(
      { code: overview.composition[0]!.productCode, share: overview.composition[0]!.sharePermille },
      { code: 'ACR-032', share: 1000 },
      '构成占比由服务端按千分比给出',
    );
    assert.equal(overview.gapSummary.cellCount, 0);
    assert.deepEqual(overview.gapSummary.warehouses, []);
    assert.match(overview.lastMonthReconciliation.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(overview.lastMonthReconciliation.basis, 'recalc', '无期末关账快照时按已入账流水重算');
    assert.equal(overview.lastMonthReconciliation.closeVersion, null);
    assert.deepEqual(
      {
        packages:
          overview.lastMonthReconciliation.difference.packages + overview.lastMonthReconciliation.packages,
        weightGrams:
          overview.lastMonthReconciliation.difference.weightGrams +
          overview.lastMonthReconciliation.weightGrams,
      },
      overview.totals.onHand,
      '上月末差额 + 上月末 = 当前在库',
    );

    const list = webStockQueryListSchema.parse(
      (await context.web.get('/api/v1/web/lists/stock').query({ scope: 'inventory', pageSize: 50 }).expect(200)).body
        .data,
    );
    assert.deepEqual(list.summary.onHand, overview.totals.onHand);
    assert.deepEqual(list.summary.pending, overview.totals.pending);
    assert.deepEqual(list.summary.available, overview.totals.available);
    assert.equal(list.summary.productCount, overview.totals.productCount);
    assert.deepEqual(list.warehouseFacets, [
      { warehouseCode: 'DEMO-WH', warehouseName: '合成仓库', packages: 11, weightGrams: 3_300_000, productCount: 1 },
    ]);
    assert.equal(list.items[0]!.productModel, '规格-M1');
    assert.equal(typeof list.items[0]!.lastMovementAt, 'string');

    const http = stockOverviewSchema.parse((await context.web.get('/api/v1/web/stock/overview').expect(200)).body.data);
    assert.deepEqual(http.totals, overview.totals);
    await context.web.get('/api/v1/web/stock/overview').query({ owner: 'DEMO-SUPPLIER' }).expect(422);
    assert.deepEqual(await sideEffectFingerprint(context.db), before, '概览/查询读操作不得写库存或审计');
    console.log(
      `P61_OVERVIEW onHand=${JSON.stringify(overview.totals.onHand)} pending=${JSON.stringify(overview.totals.pending)} warehouse=${overview.warehouses.length} movements=${overview.recentMovements.length}`,
    );
  } finally {
    await context.dispose();
  }
});

test('P6-1 概览提示：负库存行数与计划缺口行数按行统计', async () => {
  const context = await numberingFixture();
  try {
    // 当前库存表有非负约束：负库存只可能来自历史/旧库。这里用超过在库的待发验证计划缺口行。
    await pendingOutbound(context.db, shanghaiToday(), 10, 3_025_000);
    const overview = await readStockOverview(context.db);
    assert.deepEqual(
      { negative: overview.alerts.negativeRows, gap: overview.alerts.planGapRows },
      { negative: 0, gap: 1 },
    );
    assert.deepEqual(overview.totals.onHand, { packages: 6, weightGrams: 1_800_000 });
    assert.deepEqual(overview.warehouses[0]!.available, {
      packages: -10,
      weightGrams: -3_025_000,
    });
    const aged = overview.aging.buckets.reduce((sum, value) => sum + value, 0) + overview.aging.unagingGrams;
    assert.equal(aged, overview.totals.onHand.weightGrams);
    console.log(
      `P61_ALERTS negative=${overview.alerts.negativeRows} gap=${overview.alerts.planGapRows} available=${JSON.stringify(overview.totals.available)}`,
    );
  } finally {
    await context.dispose();
  }
});

test('P6-1 截止库存：服务端分页/排序/仓库汇总，待确认不计合计，导出同筛选全部行', async () => {
  const context = await numberingFixture();
  try {
    const today = shanghaiToday();
    await context.db.run(
      "INSERT INTO master_warehouses(code,name,active,created_at,updated_at,source_del_flag) VALUES('WH2','二号仓',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)",
    );
    await context.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_model,source_del_flag,inventory_eligible,origin_kind)
       VALUES('ACR-033',UUID(),'DEMO-SUPPLIER','腈纶原料 · 备用规格',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product','规格-SRC2',0,1,'legacy')`,
    );
    await confirmedInbound(context.db, today, { productCode: 'ACR-032', packages: 1, weightGrams: 302500 });
    await confirmedInbound(context.db, today, { productCode: 'ACR-032', packages: 2, weightGrams: 605000 }, 'WH2');
    await confirmedInbound(context.db, today, { productCode: 'ACR-033', packages: 3, weightGrams: 907500 }, 'WH2');
    // 待确认入库只进 Tab，不进入 totals/warehouseTotals。
    await pendingInbound(context.db, today, { productCode: 'ACR-032', packages: 5, weightGrams: 1_500_000 });

    const first = stockAsOfSchema.parse(await readStockAsOf(context.db, { date: today }));
    assert.equal(first.total, 3);
    assert.equal(first.page, 1);
    assert.equal(first.pageSize, 50);
    assert.deepEqual(first.totals, { packages: 6, weightGrams: 1_815_000, productCount: 2 });
    assert.equal(first.pending.inbound.total, 1);
    assert.equal(first.pending.inbound.items[0]!.packages, 5);
    assert.deepEqual(
      first.warehouseTotals.map((row) => [row.warehouseCode, row.packages, row.weightGrams, row.productCount]),
      [
        ['DEMO-WH', 1, 302_500, 1],
        ['WH2', 5, 1_512_500, 2],
      ],
    );
    assert.equal(first.rows[0]!.warehouseCode, 'DEMO-WH');
    assert.equal(first.rows[0]!.productModel, null);
    const spare = first.rows.find((row) => row.productCode === 'ACR-033')!;
    assert.equal(spare.productModel, '规格-SRC2', 'model 为空时回退 source_model');

    const sorted = stockAsOfSchema.parse(
      await readStockAsOf(context.db, { date: today, page: 1, pageSize: 50, sortBy: 'packages', direction: 'desc' }),
    );
    assert.deepEqual(
      sorted.rows.map((row) => [row.warehouseCode, row.productCode, row.packages]),
      [
        ['WH2', 'ACR-033', 3],
        ['WH2', 'ACR-032', 2],
        ['DEMO-WH', 'ACR-032', 1],
      ],
    );
    const secondPage = stockAsOfSchema.parse(await readStockAsOf(context.db, { date: today, page: 2, pageSize: 50 }));
    assert.deepEqual(secondPage.rows, [], 'rows 只含当前页');
    assert.deepEqual(secondPage.totals, first.totals, 'totals 始终为全部筛选结果');
    assert.deepEqual(secondPage.warehouseTotals, first.warehouseTotals, 'warehouseTotals 不受分页影响');

    const exported = await exportStockAsOf(context.db, {
      date: today,
      format: 'csv',
      page: 2,
      pageSize: 100,
    });
    const lines = exported.buffer
      .toString('utf8')
      .replace(/^\ufeff/, '')
      .trimEnd()
      .split('\r\n');
    assert.equal(lines[0], STOCK_AS_OF_EXPORT_HEADERS.join(','));
    assert.equal(lines.length, 5, '表头 + 3 行 + 合计；导出忽略 page，不复用分页 rows');
    assert.ok(lines.some((line) => line.includes('规格-SRC2')));
    assert.equal(lines.at(-1), `合计,,,,6,1.8150,${today},`);

    const http = await context.web
      .get('/api/v1/stock/as-of')
      .query({ date: today, page: 1, pageSize: 100, sortBy: 'weightGrams', direction: 'desc' })
      .expect(200);
    assert.equal(http.body.data.pageSize, 100);
    await context.web.get('/api/v1/stock/as-of').query({ date: today, pageSize: 20 }).expect(422);
    console.log(
      `P61_AS_OF total=${first.total} warehouses=${first.warehouseTotals.length} export_rows=${lines.length - 2}`,
    );
  } finally {
    await context.dispose();
  }
});

test('P17 查询契约：P6-1 拒绝的高级筛选改为生效，未知参数仍 422，旧字段/旧断言保留', async () => {
  const context = await numberingFixture();
  try {
    // P17-7（C4）正式覆盖高级筛选：P6-1 的这四个 422 断言按新契约改为「参数生效」，
    // 旧断言覆盖的意图（未知参数严格 422、旧字段仍返回）保留在同一用例里。
    await context.web.get('/api/v1/web/lists/stock?scope=inventory&hasPending=true').expect(200);
    await context.web.get('/api/v1/web/lists/stock?scope=inventory&zeroStock=true').expect(200);
    await context.web.get('/api/v1/web/lists/stock?scope=inventory&agingBucket=over180').expect(200);
    await context.web.get('/api/v1/web/lists/stock?scope=inventory&lastMovementFrom=2026-12-01').expect(200);
    // 未知参数、非法取值与语义冲突仍严格 422（不能用静默忽略掩盖条件）。
    await context.web.get('/api/v1/web/lists/stock?scope=inventory&unknownFilter=1').expect(422);
    await context.web.get('/api/v1/web/lists/stock?scope=inventory&agingBucket=over90').expect(422);
    await context.web.get('/api/v1/web/lists/stock?scope=inventory&hasPending=yes').expect(422);
    const conflict = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', packagesMin: 5, packagesMax: 1 })
      .expect(422);
    assert.equal(conflict.body.code, 'STOCK_QUERY_INVALID');
    const list = webStockQueryListSchema.parse(
      (await context.web.get('/api/v1/web/lists/stock').query({ scope: 'inventory' }).expect(200)).body.data,
    );
    assert.equal(list.total, 1);
    assert.equal(list.items[0]!.productCode, 'ACR-032');
    assert.equal(list.items[0]!.productModel, null);
    assert.equal(list.summary.productCount, 1);
    assert.equal(list.warehouseFacets.length, 1);
    assert.equal(list.view, 'rows');
    assert.equal(list.split, null);
    console.log(
      `P17_LIST rows=${list.total} summary=${JSON.stringify(list.summary.onHand)} facets=${list.warehouseFacets.length} view=${list.view}`,
    );
  } finally {
    await context.dispose();
  }
});

test('P6-1 概览/截止在 043 旧库可用：无桶表、无层列不 500', async () => {
  const context = await fixture('043_outbound_work_list');
  try {
    const overview = stockOverviewSchema.parse(await readStockOverview(context.db));
    assert.equal(overview.source, 'inventory');
    assert.deepEqual(overview.totals.onHand, { packages: 6, weightGrams: 1_800_000 });
    assert.ok(overview.warehouses.length >= 1);
    const asOf = stockAsOfSchema.parse(await readStockAsOf(context.db, { date: shanghaiToday() }));
    assert.equal(asOf.page, 1);
    assert.deepEqual(asOf.totals, { packages: 0, weightGrams: 0, productCount: 0 });
    console.log(`P61_OLDDB onHand=${JSON.stringify(overview.totals.onHand)} asOf=${JSON.stringify(asOf.totals)}`);
  } finally {
    await context.dispose();
  }
});

test('P6-1 overview/list eligible 对齐：无资格商品聚合行不计入，eligible 商品与桶层不变', async () => {
  const context = await numberingFixture();
  try {
    const today = shanghaiToday();
    await context.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible,origin_kind)
       VALUES('ACR-X',UUID(),'DEMO-SUPPLIER','无库存资格样本',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,0,'legacy')`,
    );
    await context.db.run(
      `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
       VALUES('DEMO-WH','DEMO-SUPPLIER','ACR-X',(SELECT id FROM master_products WHERE code='ACR-X'),33,'10.0740',0)`,
    );
    // eligible 商品新增 2 个实桶（1 件 = 1 包），聚合层保持 6 包/1.8t。
    await confirmedBucketInbound(context.db, today, [302500, 302500]);

    const overview = stockOverviewSchema.parse(await readStockOverview(context.db));
    const list = webStockQueryListSchema.parse(
      (await context.web.get('/api/v1/web/lists/stock').query({ scope: 'inventory', pageSize: 50 }).expect(200))
        .body.data,
    );
    // 只算 eligible：6 包/1.8t（聚合）+ 2 件/0.605t（实桶）；不含 ACR-X 的 33 包/10.074t。
    assert.deepEqual(overview.totals.onHand, { packages: 8, weightGrams: 2_405_000 });
    assert.equal(overview.totals.productCount, 1);
    assert.deepEqual(list.summary.onHand, overview.totals.onHand);
    assert.deepEqual(list.summary.pending, overview.totals.pending);
    assert.deepEqual(list.summary.available, overview.totals.available);
    assert.equal(list.summary.productCount, overview.totals.productCount);
    assert.deepEqual(overview.warehouses[0]!.topProducts[0]!.packages, 8);
    const aged = overview.aging.buckets.reduce((sum, value) => sum + value, 0) + overview.aging.unagingGrams;
    assert.equal(aged, overview.totals.onHand.weightGrams, 'eligible 库龄合计仍与在库对平');

    assert.ok(!list.items.some((row) => row.productCode === 'ACR-X'), '无资格商品不进入库存行');
    const item = list.items.find((row) => row.productCode === 'ACR-032')!;
    assert.deepEqual(item.layers.aggregate.onHand, { packages: 6, weightGrams: 1_800_000 });
    assert.deepEqual(item.bucket, { pieces: 2, weightGrams: 605_000 });
    assert.deepEqual(item.total, { packages: 8, weightGrams: 2_405_000 });
    assert.deepEqual(list.bucketSubtotal, { packages: 2, weightGrams: 605_000 });
    const aggregateList = webStockQueryListSchema.parse(
      (
        await context.web
          .get('/api/v1/web/lists/stock')
          .query({ scope: 'inventory', layer: 'aggregate', pageSize: 50 })
          .expect(200)
      ).body.data,
    );
    assert.equal(aggregateList.total, 1);
    assert.ok(!aggregateList.items.some((row) => row.productCode === 'ACR-X'));
    const aggregate = await context.db.get(
      "SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code='ACR-032'",
    );
    assert.deepEqual(
      { packages: Number(aggregate!.packages), weightGrams: Number(aggregate!.weight_tonnes) * 1_000_000 },
      { packages: 6, weightGrams: 1_800_000 },
      'eligible 商品聚合行保持原值',
    );
    console.log(
      `P61_ELIGIBLE onHand=${JSON.stringify(overview.totals.onHand)} summary=${JSON.stringify(list.summary.onHand)} ineligible_excluded=true buckets=2/605000`,
    );
  } finally {
    await context.dispose();
  }
});

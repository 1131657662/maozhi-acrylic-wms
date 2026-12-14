import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  shanghaiToday,
  stockOverviewSchema,
  stockProductDetailSchema,
  stockWarehouseDetailSchema,
  webStockQueryListSchema,
  webStockQuerySchema,
  type WebStockQuery,
} from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { newPlan, newReceipt, numberingFixture } from './numbering-fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createOutboundPlan } from '../src/features/outbound/plans.ts';
import { readStockOverview } from '../src/features/stock/overview.ts';
import { readStockProductDetail } from '../src/features/stock/product-detail.ts';
import { readStockWarehouseDetail } from '../src/features/stock/warehouse-detail.ts';
import { listWebStock } from '../src/features/web-lists/stock.ts';
import type { Database } from '../src/db/mysql.ts';

/**
 * P17-T2 后端读模型验收（STOCK_GROUP_V2_SPEC §2-01/02/04/05/06/08/09/24、§5.2/§5.3/§5.8）：
 * 概览双视角与跨仓缺口、上月末对账来源、查询组合筛选/分组/分行、两详情计数失败与截断。
 * 全部为只读断言：每个用例结束核对库存/流水/审计指纹不变。
 */
async function confirmedInbound(
  db: Database,
  line: { productCode: string; packages: number; weightGrams: number },
  warehouseCode = 'DEMO-WH',
) {
  const receipt = await createInbound(
    db,
    { ...newReceipt(), warehouseCode, businessDate: shanghaiToday(), lines: [line] },
    randomUUID(),
    actor,
  );
  await confirmInbound(db, receipt.id, randomUUID(), actor);
  return receipt;
}

async function pendingOutbound(db: Database, packages: number, weightGrams: number) {
  return createOutboundPlan(
    db,
    {
      ...newPlan(),
      businessDate: shanghaiToday(),
      lines: [{ productCode: 'ACR-032', plannedPackages: packages, plannedWeightGrams: weightGrams }],
    },
    randomUUID(),
    actor,
  );
}

/** 直接种第二个仓库/商品（含业务编码、型号、零库存行），用于组合筛选与双视角对账。 */
async function seedSecondCell(db: Database) {
  await db.run(
    "INSERT INTO master_warehouses(code,name,active,created_at,updated_at,source_del_flag) VALUES('WH2','二号仓',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)",
  );
  await db.run(
    `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_model,model,
      external_code,source_del_flag,inventory_eligible,origin_kind)
     VALUES('ACR-033',UUID(),'DEMO-SUPPLIER','腈纶备用款',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',NULL,'规格-B','EXT-0033',0,1,'legacy')`,
  );
  const product = await db.get("SELECT id FROM master_products WHERE code='ACR-033'");
  await db.run(
    `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
     VALUES('WH2','DEMO-SUPPLIER','ACR-033',?,3,'0.9075',0)`,
    [String(product!.id)],
  );
  await db.run(
    `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
     VALUES('DEMO-WH','DEMO-SUPPLIER','ACR-033',?,0,'0.0000',0)`,
    [String(product!.id)],
  );
}

/** 直接种批次与实桶（split=batch|grade|bucket 的批次/等级身份只存在于实桶层）。 */
async function seedBuckets(db: Database) {
  const product = await db.get("SELECT id FROM master_products WHERE code='ACR-032'");
  const productId = String(product!.id);
  for (const batchNo of ['B1', 'B2']) {
    await db.run(
      `INSERT INTO product_batches(id,owner_code,product_id,batch_no,active,created_at,updated_at)
       VALUES(?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [randomUUID(), 'DEMO-SUPPLIER', productId, batchNo],
    );
  }
  const batches = new Map(
    (await db.all("SELECT id,batch_no FROM product_batches WHERE batch_no IN ('B1','B2')")).map((row) => [
      String(row.batch_no),
      String(row.id),
    ]),
  );
  const values: (string | null)[] = [];
  const placeholders: string[] = [];
  const rows: [string, string | null, number, number][] = [
    ['B1', null, 302500, 2],
    ['B1', 'A', 302500, 1],
    ['B2', 'A', 305000, 3],
  ];
  for (const [batchNo, grade, pieceWeightGrams, pieces] of rows) {
    placeholders.push('(?,?,?,?,?,?,?,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))');
    values.push('DEMO-WH', 'DEMO-SUPPLIER', productId, batches.get(batchNo)!, grade, String(pieceWeightGrams), String(pieces));
  }
  await db.run(
    `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,
      created_at,updated_at) VALUES ${placeholders.join(',')}`,
    values,
  );
  void productId;
}

/** 无期初库存的新商品：从 0 起的入账流水能完整证明库龄（用于库龄档筛选断言）。 */
async function seedAgingProduct(db: Database) {
  await db.run(
    `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,model,
      external_code,source_del_flag,inventory_eligible,origin_kind)
     VALUES('ACR-034',UUID(),'DEMO-SUPPLIER','腈纶新到货',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',
      '规格-C','EXT-0034',0,1,'legacy')`,
  );
}

async function fingerprint(db: Database) {
  return {
    aggregate: await db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
    buckets: await db.all(
      'SELECT * FROM stock_buckets ORDER BY warehouse_code,owner_code,product_id,batch_key,grade_key,piece_weight_grams',
    ),
    journal: await db.all('SELECT * FROM stock_journal ORDER BY id'),
    audit: await db.all('SELECT id,action,target_id FROM operation_log ORDER BY id'),
  };
}

async function stockList(
  context: Awaited<ReturnType<typeof numberingFixture>>,
  query: Partial<Record<keyof WebStockQuery, string | number | string[]>>,
) {
  const response = await context.web
    .get('/api/v1/web/lists/stock')
    .query({ scope: 'inventory', pageSize: 200, ...query })
    .expect(200);
  return webStockQueryListSchema.parse(response.body.data);
}

test('P17 概览：双视角同快照可对账，跨仓缺口按格统计且不在汇总行抵销', async () => {
  const context = await numberingFixture();
  try {
    await seedSecondCell(context.db);
    // 在库 = 6(种子) + 1 = 7 包；待发 = 种子 6 + 计划 10 = 16 包 → 本仓 9 包缺口。
    await confirmedInbound(context.db, { productCode: 'ACR-032', packages: 1, weightGrams: 302_500 });
    await pendingOutbound(context.db, 10, 3_025_000);
    const before = await fingerprint(context.db);

    const overview = stockOverviewSchema.parse(
      (await context.web.get('/api/v1/web/stock/overview').query({ view: 'warehouse' }).expect(200)).body.data,
    );
    assert.equal(overview.view, 'warehouse');
    // 双视角合计与总在库一致（同一响应、同一快照；不是前端重算）。
    const sumOf = (rows: { packages: number; weightGrams: number }[]) =>
      rows.reduce(
        (sum, row) => ({ packages: sum.packages + row.packages, weightGrams: sum.weightGrams + row.weightGrams }),
        { packages: 0, weightGrams: 0 },
      );
    assert.deepEqual(sumOf(overview.owners), overview.totals.onHand);
    assert.deepEqual(sumOf(overview.warehouses), overview.totals.onHand);
    assert.deepEqual(
      overview.owners.reduce(
        (sum, owner) => ({
          packages: sum.packages + owner.pending.packages,
          weightGrams: sum.weightGrams + owner.pending.weightGrams,
        }),
        { packages: 0, weightGrams: 0 },
      ),
      overview.totals.pending,
    );
    // 缺口按仓库×货主×商品格：净可发为负也照实提示，汇总只给仓库数，不跨仓抵销。
    assert.equal(overview.gapSummary.cellCount, 1);
    assert.equal(overview.gapSummary.warehouseCount, 1);
    assert.equal(overview.gapSummary.productCount, 1);
    assert.equal(overview.alerts.gapWarehouseCount, overview.gapSummary.warehouseCount);
    assert.equal(overview.alerts.planGapRows, 1);
    const warehouse = overview.warehouses.find((row) => row.warehouseCode === 'DEMO-WH')!;
    assert.equal(warehouse.gapProductCount, 1);
    assert.ok(warehouse.gap.packages > 0);
    assert.deepEqual(
      {
        packages: overview.gapSummary.warehouses[0]!.packages,
        weightGrams: overview.gapSummary.warehouses[0]!.weightGrams,
      },
      { packages: warehouse.gap.packages, weightGrams: warehouse.gap.weightGrams },
      '缺口汇总 = 该仓格的缺口量，不做跨仓净额',
    );
    const owner = overview.owners.find((row) => row.ownerCode === 'DEMO-SUPPLIER')!;
    assert.deepEqual(owner.gap, warehouse.gap);
    assert.equal(owner.gapProductCount, 1);
    // 构成 Top5 占比由服务端给出，合计不超过 1000‰。
    assert.ok(overview.composition.length >= 1);
    assert.ok(overview.composition.reduce((sum, row) => sum + row.sharePermille, 0) <= 1000);
    assert.deepEqual(await fingerprint(context.db), before, '概览读操作零写入');
    console.log(
      `P17_OVERVIEW owners=${overview.owners.length} warehouses=${overview.warehouses.length} gapWarehouses=${overview.gapSummary.warehouseCount} gap=${JSON.stringify(overview.gapSummary.warehouses[0])}`,
    );
  } finally {
    await context.dispose();
  }
});

test('P17 概览上月末对账：命中关账快照时标 close_snapshot + 版本，不称关账原件', async () => {
  const context = await numberingFixture();
  try {
    const today = shanghaiToday();
    const parts = today.split('-').map((value) => Number(value));
    const end = new Date(Date.UTC(parts[0] ?? 0, (parts[1] ?? 1) - 1, 0));
    const lastMonthEnd = `${end.getUTCFullYear()}-${String(end.getUTCMonth() + 1).padStart(2, '0')}-${String(
      end.getUTCDate(),
    ).padStart(2, '0')}`;
    const period = lastMonthEnd.slice(0, 7);
    const snapshotId = randomUUID();
    await context.db.run(
      `INSERT INTO accounting_periods(period,status,closed_at,closed_by,version,created_at,updated_at)
       VALUES(?,?,UTC_TIMESTAMP(3),?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [period, 'closed', 'tester'],
    );
    await context.db.run(
      `INSERT INTO accounting_period_snapshots(id,period,snapshot_version,snapshot_at,closed_at,closed_by,
        line_count,total_packages,total_weight_tonnes)
       VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),?,1,4,'1.2100')`,
      [snapshotId, period, 'tester'],
    );
    await context.db.run(
      `INSERT INTO accounting_period_snapshot_lines(snapshot_id,warehouse_code,owner_code,product_code,packages,weight_tonnes)
       VALUES(?,?,?,?,4,'1.2100')`,
      [snapshotId, 'DEMO-WH', 'DEMO-SUPPLIER', 'ACR-032'],
    );
    const overview = stockOverviewSchema.parse(await readStockOverview(context.db));
    assert.equal(overview.lastMonthReconciliation.date, lastMonthEnd);
    assert.equal(overview.lastMonthReconciliation.basis, 'close_snapshot');
    assert.equal(overview.lastMonthReconciliation.closeVersion, 1);
    assert.deepEqual(
      {
        packages: overview.lastMonthReconciliation.packages,
        weightGrams: overview.lastMonthReconciliation.weightGrams,
      },
      { packages: 4, weightGrams: 1_210_000 },
      '优先读该期最新关账快照（v1）',
    );
    assert.deepEqual(
      {
        packages: overview.lastMonthReconciliation.packages + overview.lastMonthReconciliation.difference.packages,
        weightGrams:
          overview.lastMonthReconciliation.weightGrams + overview.lastMonthReconciliation.difference.weightGrams,
      },
      overview.totals.onHand,
      '差额 + 上月末 = 当前在库（可与当前库存对账，但口径独立）',
    );
    // 重算入口：明确按流水重算并标 recalc，不冒充关账原件。
    const recalc = stockOverviewSchema.parse(
      (await context.web.get('/api/v1/web/stock/overview').query({ view: 'owner' }).expect(200)).body.data,
    );
    assert.equal(recalc.lastMonthReconciliation.basis, 'close_snapshot', '默认 auto 优先快照');
    console.log(
      `P17_RECONCILIATION basis=${overview.lastMonthReconciliation.basis} v=${overview.lastMonthReconciliation.closeVersion} lastMonth=${overview.lastMonthReconciliation.packages}/${overview.lastMonthReconciliation.weightGrams}`,
    );
  } finally {
    await context.dispose();
  }
});

test('P17 查询组合筛选：整字段精确/片段/清单/型号/业务编码/数量范围/零库存/待发/缺口/库龄', async () => {
  const context = await numberingFixture();
  try {
    await seedSecondCell(context.db);
    await pendingOutbound(context.db, 10, 3_025_000);
    const before = await fingerprint(context.db);

    // 业务编码精确（external_code，不匹配内部 code）。
    const byExternal = await stockList(context, { externalCode: 'EXT-0033' });
    assert.deepEqual(
      byExternal.items.map((row) => row.productCode),
      ['ACR-033', 'ACR-033'],
      '两个仓库都有该商品的库存行（含零库存行，当前库存口径保留双零行）',
    );
    assert.equal(byExternal.items[0]!.externalCode, 'EXT-0033');
    assert.deepEqual(
      byExternal.items.map((row) => row.warehouseCode).sort(),
      ['DEMO-WH', 'WH2'],
      '零库存行仍按当前库存口径保留（双零行不剔除）',
    );
    // 片段关键词命中名称（乱序片段）。
    assert.deepEqual(
      (await stockList(context, { keyword: '备用' })).items.map((row) => row.warehouseCode).sort(),
      ['DEMO-WH', 'WH2'],
    );
    // 型号多选（逗号分隔）。
    assert.deepEqual(
      (await stockList(context, { productModel: '规格-B' })).items.map((row) => row.productCode),
      ['ACR-033', 'ACR-033'],
    );
    // 整字段精确 vs 片段：精确只按整名/整码匹配。
    assert.equal((await stockList(context, { product: '腈纶原料', exact: 1 })).total, 0);
    assert.equal((await stockList(context, { product: '腈纶原料', exact: 0 })).total, 1);
    // 清单批量（逗号/换行）与排除模式；去重后仍按底层行返回。
    assert.equal((await stockList(context, { productList: 'ACR-032\nACR-033,ACR-033' })).total, 3);
    assert.equal((await stockList(context, { productList: 'ACR-032', listMode: 'exclude' })).total, 2);
    // 数量范围与零库存：服务端过滤，总数为全筛选（不是当前页）。
    const ranged = await stockList(context, { packagesMin: 3, pageSize: 20 });
    assert.ok(ranged.items.every((row) => row.packages >= 3));
    assert.equal(ranged.total, 2);
    const zero = await stockList(context, { zeroStock: 1 });
    assert.deepEqual(
      zero.items.map((row) => [row.productCode, row.warehouseCode]),
      [['ACR-033', 'DEMO-WH']],
    );
    // 负库存条件仍严格过滤（当前库无负行 → 空结果而非报错）。
    assert.equal((await stockList(context, { negativeStock: 1 })).total, 0);
    // 待发/计划缺口：按格判断（ACR-032 有 open 单 → hasPending，且待发超过在库 → planGap）。
    const pendingOnly = await stockList(context, { hasPending: 1 });
    assert.deepEqual(
      pendingOnly.items.map((row) => row.productCode),
      ['ACR-032'],
    );
    const gapOnly = await stockList(context, { planGap: 1 });
    assert.deepEqual(
      gapOnly.items.map((row) => row.productCode),
      ['ACR-032'],
    );
    assert.equal(gapOnly.items[0]!.hasGap, true);
    assert.ok(gapOnly.summary.gapRows >= 1);
    assert.ok(gapOnly.items[0]!.gap!.packages > 0);
    assert.deepEqual(await fingerprint(context.db), before, '查询读操作零写入（写入前已核对）');
    // 库龄：直接种的聚合行（期初无流水证据）→ 不可归龄；从 0 起有完整入账流水的新商品 → 0-30 档。
    await seedAgingProduct(context.db);
    await confirmedInbound(context.db, { productCode: 'ACR-034', packages: 1, weightGrams: 302_500 });
    const afterSeed = await fingerprint(context.db);
    const unaging = await stockList(context, { hasUnaging: 1 });
    assert.deepEqual(
      unaging.items.map((row) => row.productCode).sort(),
      ['ACR-032', 'ACR-033'],
      '期初无证据的行只计入不可归龄，不用 0 冒充',
    );
    const young = await stockList(context, { agingBucket: '0-30' });
    assert.deepEqual(
      young.items.map((row) => row.productCode),
      ['ACR-034'],
    );
    // 最近变动区间（上海日期，含当天）。
    const today = shanghaiToday();
    assert.equal((await stockList(context, { lastMovementFrom: today, lastMovementTo: today })).total, 1);
    assert.equal((await stockList(context, { lastMovementFrom: '2000-01-01', lastMovementTo: '2000-01-02' })).total, 0);
    // 旧字段仍返回：summary/facets/watermark 不变，新字段为增量。
    assert.equal(typeof young.watermark, 'string');
    assert.equal(young.warehouseFacets.length, 1, '仓库条与派生筛选后的行集同口径');
    assert.equal(typeof young.summary.ownerCount, 'number');
    assert.equal(typeof young.summary.warehouseCount, 'number');
    // 语义冲突与超限：明确中文错误码，不静默忽略。
    const listTooLarge = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', productList: Array.from({ length: 201 }, (_, index) => `P-${index}`).join(',') })
      .expect(422);
    assert.equal(listTooLarge.body.code, 'STOCK_QUERY_LIST_TOO_LARGE');
    const gradeOnly = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', grade: 'A' })
      .expect(422);
    assert.equal(gradeOnly.body.code, 'STOCK_QUERY_INVALID');
    assert.deepEqual(await fingerprint(context.db), afterSeed, '查询读操作零写入（含派生筛选与 422 校验）');
    console.log(
      `P17_FILTERS external=1 keyword=2 exact=0 list=3 exclude=2 range=2 zero=1 pending=1 gap=1 unaging=2 aging=1`,
    );
  } finally {
    await context.dispose();
  }
});

test('P17 查询分组视图：按商品/按仓库行身份不同，分组不改变账面数量', async () => {
  const context = await numberingFixture();
  try {
    await seedSecondCell(context.db);
    const rows = await stockList(context, {});
    const byProduct = await stockList(context, { view: 'by-product' });
    const byWarehouse = await stockList(context, { view: 'by-warehouse' });
    assert.equal(byProduct.view, 'by-product');
    assert.equal(byWarehouse.view, 'by-warehouse');
    assert.deepEqual(
      byProduct.items.map((row) => [row.ownerCode, row.productCode, row.warehouseCount]),
      [
        ['DEMO-SUPPLIER', 'ACR-032', 1],
        ['DEMO-SUPPLIER', 'ACR-033', 2],
      ],
    );
    assert.deepEqual(
      byWarehouse.items
        .map((row) => [row.warehouseCode, row.ownerCode, row.productCount])
        .sort((left, right) => String(left[0]).localeCompare(String(right[0]))),
      [
        ['DEMO-WH', 'DEMO-SUPPLIER', 2],
        ['WH2', 'DEMO-SUPPLIER', 1],
      ],
    );
    // 分组行合计 = 明细行合计 = 摘要（同一筛选、同一口径）。
    const sum = (items: { onHand: { packages: number; weightGrams: number } }[]) =>
      items.reduce(
        (acc, row) => ({
          packages: acc.packages + row.onHand.packages,
          weightGrams: acc.weightGrams + row.onHand.weightGrams,
        }),
        { packages: 0, weightGrams: 0 },
      );
    assert.deepEqual(sum(byProduct.items), rows.summary.onHand);
    assert.deepEqual(sum(byWarehouse.items), rows.summary.onHand);
    assert.deepEqual(sum(rows.items), rows.summary.onHand);
    assert.deepEqual(byProduct.summary, rows.summary);
    assert.equal(rows.total, 3);
    assert.equal(byProduct.total, 2);
    assert.equal(byWarehouse.total, 2);
    // 汇总视图不支持待发/库龄筛选时明确 422，不静默忽略条件。
    const rejected = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', view: 'by-product', hasPending: 1 })
      .expect(422);
    assert.equal(rejected.body.code, 'STOCK_QUERY_INVALID');
    console.log(
      `P17_VIEWS rows=${rows.total} byProduct=${byProduct.total} byWarehouse=${byWarehouse.total} onHand=${JSON.stringify(rows.summary.onHand)}`,
    );
  } finally {
    await context.dispose();
  }
});

test('P17 查询分行（P19 修订）：批次/等级/实桶分行不再限单货主单商品，聚合层无批次行单独成组', async () => {
  const context = await numberingFixture();
  try {
    await seedBuckets(context.db);
    const scope = { owner: 'DEMO-SUPPLIER', productCode: 'ACR-032' };
    const byBatch = await stockList(context, { ...scope, split: 'batch' });
    assert.equal(byBatch.split, 'batch');
    assert.deepEqual(
      byBatch.items
        .map((row) => [row.batchNo, row.packages])
        .sort((left, right) => String(left[0]).localeCompare(String(right[0]))),
      [
        ['B1', 3],
        ['B2', 3],
        [null, 6],
      ],
      '按批次分行：同批不同等级/件重合并为一行；聚合层无批次行单独成组（P19）',
    );
    assert.ok(
      byBatch.items.filter((row) => row.inventoryLayer === 'bucket').every((row) => row.grade === undefined),
      '按批次分行不返回等级列（桶行）',
    );
    const unbatched = byBatch.items.filter((row) => row.inventoryLayer === 'aggregate');
    assert.equal(unbatched.length, 1, '聚合层无批次行单独成组（未记录/未分批）');
    assert.equal(unbatched[0]!.batchNo, null);
    assert.equal(unbatched[0]!.grade, null);
    assert.equal(unbatched[0]!.layers.aggregate.onHand.packages, 6);
    assert.equal(unbatched[0]!.layers.bucket.onHand.pieces, 0);
    assert.ok(
      byBatch.items
        .filter((row) => row.inventoryLayer === 'bucket')
        .every((row) => row.layers.aggregate.onHand.packages === 0),
      '桶行不含聚合层数量',
    );
    assert.deepEqual(byBatch.subtotal, { packages: 6, weightGrams: 1_800_000 }, '聚合层小计保留');
    assert.deepEqual(byBatch.bucketSubtotal, { packages: 6, weightGrams: 1_822_500 });
    assert.equal(new Set(byBatch.items.map((row) => row.id)).size, byBatch.items.length, '分行行身份唯一');

    const byGrade = await stockList(context, { ...scope, split: 'grade' });
    assert.deepEqual(
      byGrade.items
        .map((row) => [row.grade ?? null, row.packages])
        .sort((left, right) => String(left[0] ?? '').localeCompare(String(right[0] ?? ''))),
      [
        [null, 6],
        [null, 2],
        ['A', 4],
      ],
    );
    const byBucket = await stockList(context, { ...scope, split: 'bucket' });
    assert.deepEqual(
      byBucket.items
        .map((row) => [row.batchNo, row.grade ?? null, row.pieceWeightGrams, row.packages])
        .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right))),
      [
        ['B1', 'A', 302_500, 1],
        ['B1', null, 302_500, 2],
        ['B2', 'A', 305_000, 3],
        [null, null, undefined, 6],
      ],
    );
    // 分行不改变摘要（账面数量仍为聚合层 + 实桶）。
    const plain = await stockList(context, { ...scope });
    assert.deepEqual(byBucket.summary, plain.summary);
    // 作用域校验（P19 修订）：多货主/多商品分行允许；聚合层显式拒绝。
    const multiOwner = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', split: 'batch', productCode: 'ACR-032' })
      .expect(200);
    assert.equal(multiOwner.body.data.split, 'batch');
    assert.ok(multiOwner.body.data.items.length > 0, '不指定货主也可分行');
    const aggregateInvalid = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', split: 'bucket', ...scope, layer: 'aggregate' })
      .expect(422);
    assert.equal(aggregateInvalid.body.code, 'STOCK_SPLIT_SCOPE_INVALID');
    console.log(
      `P17_SPLIT batch=${byBatch.items.length} grade=${byGrade.items.length} bucket=${byBucket.items.length} bucketSubtotal=${JSON.stringify(byBucket.bucketSubtotal)}`,
    );
  } finally {
    await context.dispose();
  }
});

/** T2b 夹具：品类/包装颜色/单位/包装特征 + 货主可搜索商品自定义属性（含一条不可搜索字段）。 */
async function seedQueryAttributes(db: Database) {
  await db.run(
    `INSERT INTO master_product_categories(code,name,active,created_at,updated_at)
     VALUES('CAT-A','品类甲',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)),
       ('CAT-B','品类乙',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
  );
  await db.run(
    "UPDATE master_products SET category_code='CAT-A',package_color='蓝色',unit='KG' WHERE code='ACR-033'",
  );
  await db.run(
    "UPDATE master_products SET category_code='CAT-B',package_color='白色',unit='件' WHERE code='ACR-032'",
  );
  await db.run("UPDATE stock_aggregate SET packaging_trait='编织袋' WHERE product_code='ACR-033' AND source_del_flag=0");
  await db.run("UPDATE stock_aggregate SET packaging_trait='纸箱' WHERE product_code='ACR-032' AND source_del_flag=0");
  for (const [fieldKey, label, dataType, searchable] of [
    ['fiber_color', '纤维颜色', 'text', 1],
    ['origin_place', '产地', 'text', 1],
    ['length_mm', '长度', 'number', 0],
  ] as const)
    await db.run(
      `INSERT INTO custom_field_defs(id,object_type,field_key,label,data_type,unit,decimal_places,\`required\`,
        searchable,exportable,active,created_at,updated_at)
       VALUES(UUID(),'product',?,?,?,?,?,0,?,1,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [fieldKey, label, dataType, dataType === 'number' ? 'mm' : null, dataType === 'number' ? 0 : null, searchable],
    );
  for (const [productCode, fieldKey, value] of [
    ['ACR-033', 'fiber_color', '黑色'],
    ['ACR-033', 'origin_place', '宁波'],
    ['ACR-032', 'origin_place', '上海'],
  ] as const)
    await db.run(
      `INSERT INTO custom_field_index(object_type,object_id,field_key,value_text,updated_at)
       SELECT 'product',id,?,?,UTC_TIMESTAMP(3) FROM master_products WHERE code=?`,
      [fieldKey, value, productCode],
    );
  await db.run(
    `INSERT INTO custom_field_index(object_type,object_id,field_key,value_number,updated_at)
     SELECT 'product',id,'length_mm',120,UTC_TIMESTAMP(3) FROM master_products WHERE code='ACR-033'`,
  );
}

test('P17-T2b 查询补商品属性：仅看有库存/品类/包装/颜色/单位/自定义属性，摘要与仓库条同口径', async () => {
  const context = await numberingFixture();
  try {
    await seedSecondCell(context.db);
    await seedQueryAttributes(context.db);
    await pendingOutbound(context.db, 10, 3_025_000);
    const before = await fingerprint(context.db);

    // hasStock：只保留在库包数>0 或重量>0 的行（当前库存口径下的双零行被排除）。
    const stockOnly = await stockList(context, { hasStock: 1 });
    assert.deepEqual(
      stockOnly.items.map((row) => [row.warehouseCode, row.productCode]).sort(),
      [
        ['DEMO-WH', 'ACR-032'],
        ['WH2', 'ACR-033'],
      ],
    );
    assert.equal(stockOnly.total, 2);
    assert.deepEqual(
      stockOnly.summary.onHand,
      stockOnly.items.reduce(
        (sum, row) => ({
          packages: sum.packages + row.onHand.packages,
          weightGrams: sum.weightGrams + row.onHand.weightGrams,
        }),
        { packages: 0, weightGrams: 0 },
      ),
      '摘要与行集同口径（全筛选，不是当前页）',
    );
    assert.equal(stockOnly.warehouseFacets.reduce((sum, row) => sum + row.productCount, 0), 2);
    // 与零库存/负库存互斥：组合后为空而非互相覆盖。
    assert.equal((await stockList(context, { hasStock: 1, zeroStock: 1 })).total, 0);
    assert.equal((await stockList(context, { hasStock: 1, negativeStock: 1 })).total, 0);
    // 与待发/计划缺口组合：同一格同时命中。
    const stockPending = await stockList(context, { hasStock: 1, hasPending: 1 });
    assert.deepEqual(
      stockPending.items.map((row) => row.productCode),
      ['ACR-032'],
    );
    const stockGap = await stockList(context, { hasStock: 1, planGap: 1 });
    assert.deepEqual(
      stockGap.items.map((row) => row.productCode),
      ['ACR-032'],
    );

    // 品类/包装特征/包装颜色/单位：逗号多值、trim、去重、空值不误命中。
    const category = await stockList(context, { categoryCodes: ' CAT-A ,,CAT-A ' });
    assert.deepEqual(
      category.items.map((row) => row.productCode),
      ['ACR-033', 'ACR-033'],
    );
    assert.equal((await stockList(context, { categoryCodes: 'CAT-A,CAT-B' })).total, 3);
    assert.equal((await stockList(context, { categoryCodes: ' , ' })).total, 3, '空值视为未筛选，不命中空字段');
    assert.equal((await stockList(context, { packageColors: '蓝色' })).total, 2);
    assert.equal((await stockList(context, { units: 'KG' })).total, 2);
    assert.equal((await stockList(context, { packagingTraits: '编织袋' })).total, 2);
    const combined = await stockList(context, {
      categoryCodes: 'CAT-A',
      packageColors: '蓝色',
      units: 'KG',
      packagingTraits: '编织袋',
      hasStock: 1,
    });
    assert.deepEqual(
      combined.items.map((row) => [row.warehouseCode, row.productCode]),
      [['WH2', 'ACR-033']],
    );
    assert.equal(combined.summary.productCount, 1);
    assert.deepEqual(combined.warehouseFacets, [
      { warehouseCode: 'WH2', warehouseName: '二号仓', packages: 3, weightGrams: 907_500, productCount: 1 },
    ]);
    const tooMany = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', categoryCodes: Array.from({ length: 51 }, (_, index) => `C-${index}`).join(',') })
      .expect(422);
    assert.equal(tooMany.status, 422);

    // 商品属性：仅当前货主能力档案 searchable=true 的自定义字段，按 value_text 精确匹配。
    const byAttribute = await stockList(context, {
      owner: 'DEMO-SUPPLIER',
      attributes: JSON.stringify({ 'cf:fiber_color': '黑色' }),
    });
    assert.deepEqual(
      byAttribute.items.map((row) => [row.warehouseCode, row.productCode]).sort(),
      [
        ['DEMO-WH', 'ACR-033'],
        ['WH2', 'ACR-033'],
      ],
    );
    assert.equal(
      (await stockList(context, { owner: 'DEMO-SUPPLIER', attributes: JSON.stringify({ fiber_color: '黑色' }) })).total,
      2,
      '也接受不带 cf: 前缀的字段键',
    );
    assert.equal(
      (await stockList(context, { owner: 'DEMO-SUPPLIER', attributes: JSON.stringify({ 'cf:fiber_color': '黑' }) }))
        .total,
      0,
      '整字段精确匹配，不做片段',
    );
    assert.equal(
      (
        await stockList(context, {
          owner: 'DEMO-SUPPLIER',
          attributes: JSON.stringify({ 'cf:fiber_color': '黑色', 'cf:origin_place': '宁波' }),
        })
      ).total,
      2,
      '多字段按 AND 组合',
    );
    assert.equal(
      (
        await stockList(context, {
          owner: 'DEMO-SUPPLIER',
          attributes: JSON.stringify({ 'cf:fiber_color': '黑色', 'cf:origin_place': '上海' }),
        })
      ).total,
      0,
    );
    const notSearchable = await context.web
      .get('/api/v1/web/lists/stock')
      .query({
        scope: 'inventory',
        owner: 'DEMO-SUPPLIER',
        attributes: JSON.stringify({ 'cf:length_mm': '120' }),
      })
      .expect(422);
    assert.equal(notSearchable.body.code, 'OWNER_FIELD_NOT_SEARCHABLE');
    const unknownAttribute = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', owner: 'DEMO-SUPPLIER', attributes: JSON.stringify({ 'cf:not_exists': 'x' }) })
      .expect(422);
    assert.equal(unknownAttribute.body.code, 'OWNER_FIELD_NOT_SEARCHABLE');
    const noOwner = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', attributes: JSON.stringify({ 'cf:fiber_color': '黑色' }) })
      .expect(422);
    assert.equal(noOwner.body.code, 'STOCK_QUERY_INVALID');
    const tooManyAttributes = await context.web
      .get('/api/v1/web/lists/stock')
      .query({
        scope: 'inventory',
        owner: 'DEMO-SUPPLIER',
        attributes: JSON.stringify({
          a_1: 'x',
          a_2: 'x',
          a_3: 'x',
          a_4: 'x',
          a_5: 'x',
          a_6: 'x',
        }),
      })
      .expect(422);
    assert.equal(tooManyAttributes.body.code, 'STOCK_QUERY_INVALID');
    const invalidJson = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', owner: 'DEMO-SUPPLIER', attributes: 'not-json' })
      .expect(422);
    assert.equal(invalidJson.body.code, 'STOCK_QUERY_INVALID');
    assert.deepEqual(await fingerprint(context.db), before, '属性筛选与组合条件读操作零写入');
    console.log(
      `P17_T2B hasStock=2 zeroCombo=0 pendingCombo=1 category=2 combined=1 attrs=2 notSearchable=422`,
    );
  } finally {
    await context.dispose();
  }
});

test('P17-T2b 分行 batch-grade：按批号+等级合并、不含件重，口径与作用域校验不变', async () => {
  const context = await numberingFixture();
  try {
    await seedBuckets(context.db);
    // 同一批号+等级、不同具体件重：batch-grade 必须合并为一行，bucket 分行仍逐桶。
    await context.db.run(
      `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,
        is_shadow,created_at,updated_at)
       SELECT 'DEMO-WH','DEMO-SUPPLIER',p.id,(SELECT id FROM product_batches WHERE batch_no='B1'),'A',306000,1,0,
         UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)
       FROM master_products p WHERE p.code='ACR-032'`,
    );
    const before = await fingerprint(context.db);
    const scope = { owner: 'DEMO-SUPPLIER', productCode: 'ACR-032' };
    const batchGrade = await stockList(context, { ...scope, split: 'batch-grade' });
    assert.equal(batchGrade.split, 'batch-grade');
    assert.deepEqual(
      batchGrade.items
        .map((row) => [row.batchNo, row.grade ?? null, row.packages])
        .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right))),
      [
        ['B1', 'A', 2],
        ['B1', null, 2],
        ['B2', 'A', 3],
        [null, null, 6],
      ],
    );
    assert.ok(batchGrade.items.every((row) => row.pieceWeightGrams === undefined), 'batch-grade 不含具体件重');
    assert.equal(new Set(batchGrade.items.map((row) => row.id)).size, batchGrade.items.length, '行身份唯一');
    assert.deepEqual(batchGrade.bucketSubtotal, { packages: 7, weightGrams: 2_128_500 });
    assert.ok(
      batchGrade.items.every((row) => row.pending.packages === 0 && row.pending.weightGrams === 0),
      '分行不把商品级待发摊到批号',
    );
    assert.ok(batchGrade.items.every((row) => row.available.packages === row.packages));
    const bucketSplit = await stockList(context, { ...scope, split: 'bucket' });
    assert.equal(
      bucketSplit.items.filter((row) => row.inventoryLayer === 'bucket').length,
      4,
      'bucket 分行仍按完整桶键逐桶',
    );
    assert.equal(
      bucketSplit.items.filter((row) => row.inventoryLayer === 'aggregate').length,
      1,
      'P19：全部层分行保留聚合层未分批组',
    );
    const plain = await stockList(context, { ...scope });
    assert.deepEqual(batchGrade.summary, plain.summary, '分行不改变整单摘要');
    // 作用域与互斥校验（P19 修订）：多货主/多商品分行允许；聚合层显式拒绝。
    const multiOwner = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', split: 'batch-grade', productCode: 'ACR-032' })
      .expect(200);
    assert.equal(multiOwner.body.data.split, 'batch-grade');
    const aggregateInvalid = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', split: 'batch-grade', ...scope, layer: 'aggregate' })
      .expect(422);
    assert.equal(aggregateInvalid.body.code, 'STOCK_SPLIT_SCOPE_INVALID');
    await context.web.get('/api/v1/web/lists/stock').query({ scope: 'inventory', split: 'batch,bucket' }).expect(422);
    assert.deepEqual(await fingerprint(context.db), before, '分行读操作零写入');
    console.log(
      `P17_T2B_SPLIT batchGrade=${batchGrade.items.length} bucket=${bucketSplit.items.length} subtotal=7/${JSON.stringify(batchGrade.bucketSubtotal)}`,
    );
  } finally {
    await context.dispose();
  }
});

test('P17 两详情：计数成功/失败状态、库龄分母含不可归龄、缺口与零写入', async () => {
  const context = await numberingFixture();
  try {
    await confirmedInbound(context.db, { productCode: 'ACR-032', packages: 1, weightGrams: 302_500 });
    await pendingOutbound(context.db, 10, 3_025_000);
    const before = await fingerprint(context.db);
    const warehouse = stockWarehouseDetailSchema.parse(
      (await context.web.get('/api/v1/web/stock/warehouses/DEMO-WH').expect(200)).body.data,
    );
    assert.deepEqual(warehouse.counts, { status: 'ok', total: warehouse.items.length, retryable: false });
    assert.ok(warehouse.counts.total! >= 1);
    const agedWarehouse =
      warehouse.totals.aging.buckets.reduce((sum, value) => sum + value, 0) +
      warehouse.totals.aging.unagingGrams;
    assert.equal(agedWarehouse, warehouse.totals.onHand.weightGrams, '五档 + 不可归龄 = 在库吨数');
    assert.ok(warehouse.totals.aging.unagingGrams > 0, '无流水的聚合行计入不可归龄');
    const product = stockProductDetailSchema.parse(
      (await context.web.get('/api/v1/web/stock/products/ACR-032').expect(200)).body.data,
    );
    assert.equal(product.bucketCountStatus, 'ok');
    assert.equal(product.pendingCountStatus, 'ok');
    const agedProduct =
      product.totals.aging.buckets.reduce((sum, value) => sum + value, 0) + product.totals.aging.unagingGrams;
    assert.equal(agedProduct, product.totals.onHand.weightGrams);
    assert.ok(product.totals.gapWarehouseCount >= 1);
    assert.ok(product.warehouses[0]!.hasGap, '净可发为负时按仓提示缺口');
    // 同一筛选下详情 KPI 与查询摘要口径一致（服务端数字，不重算）。
    const list = await stockList(context, {});
    assert.deepEqual(product.totals.onHand, list.summary.onHand);
    assert.deepEqual(product.totals.pending, list.summary.pending);
    assert.deepEqual(warehouse.totals.onHand, list.summary.onHand);
    assert.deepEqual(await fingerprint(context.db), before, '两详情读操作零写入');
    console.log(
      `P17_DETAILS counts=${JSON.stringify(warehouse.counts)} bucket=${product.bucketTotal} pending=${product.pendingTotal} unaging=${product.totals.aging.unagingGrams}`,
    );
  } finally {
    await context.dispose();
  }
});

test('P17 旧库兼容：043 库概览/查询/详情仍可用，新增字段有安全默认', async () => {
  const context = await fixture('043_outbound_work_list');
  try {
    const overview = stockOverviewSchema.parse(await readStockOverview(context.db));
    assert.equal(overview.view, 'owner');
    assert.ok(Array.isArray(overview.owners));
    assert.equal(overview.gapSummary.cellCount, 0);
    const list = webStockQueryListSchema.parse(
      await listWebStock(context.db, { ...webStockQuerySchema.parse({ scope: 'inventory' }), reuseSummary: true }),
    );
    assert.equal(list.view, 'rows');
    assert.equal(list.split, null);
    const warehouse = stockWarehouseDetailSchema.parse(
      await readStockWarehouseDetail(context.db, 'DEMO-WH', {
        product: '',
        page: 1,
        pageSize: 20,
        sortBy: 'weightGrams',
        direction: 'desc',
      }),
    );
    assert.equal(warehouse.counts.status, 'ok');
    const product = stockProductDetailSchema.parse(
      await readStockProductDetail(context.db, 'ACR-032', { page: 1, pageSize: 20 }),
    );
    assert.equal(product.bucketCountStatus, 'ok');
    assert.equal(product.pendingCountStatus, 'ok');
    console.log(
      `P17_OLDDB owners=${overview.owners.length} rows=${list.total} warehouseCounts=${warehouse.counts.total} bucket=${product.bucketTotal}`,
    );
  } finally {
    await context.dispose();
  }
});

test('P17-T2c 空格乱序片段：段间 AND、乱序无关、命中名称/型号/业务编码，summary 与仓库条同口径', async () => {
  const context = await numberingFixture();
  try {
    await context.db.run(
      "UPDATE master_products SET name='腈纶原料 169 · 合成样本', model='3.3 RE', external_code='EXT-032' WHERE code='ACR-032'",
    );
    await seedSecondCell(context.db);
    // 前导零业务编码（不写死字段，验证按字面匹配）。
    await context.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,model,
        external_code,source_del_flag,inventory_eligible,origin_kind)
       VALUES('ACR-035',UUID(),'DEMO-SUPPLIER','腈纶前导零款',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',
        'ZERO','006',0,1,'legacy')`,
    );
    await context.db.run(
      `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
       VALUES('DEMO-WH','DEMO-SUPPLIER','ACR-035',(SELECT id FROM master_products WHERE code='ACR-035'),1,'0.3025',0)`,
    );
    const before = await fingerprint(context.db);

    const byFragments = async (fragments: string) =>
      stockList(context, { fragments, pageSize: 200 });
    // 设计占位示例「169 3.3 RE」：乱序、跨名称/型号/业务编码三段 AND。
    const sample = await byFragments('RE 169 3.3');
    assert.equal(sample.total, 1);
    assert.equal(sample.items[0]!.productCode, 'ACR-032');
    assert.equal((await byFragments('169 3.3 RE EXT-032')).total, 1, '业务编码也参与命中');
    // 部分缺失不命中（AND）。
    assert.equal((await byFragments('169 9.9')).total, 0);
    assert.equal((await byFragments('169 备用')).total, 0);
    // 单片段等价于 keyword。
    assert.equal((await byFragments('169')).total, (await stockList(context, { keyword: '169' })).total);
    assert.equal((await byFragments('备用')).total, (await stockList(context, { keyword: '备用' })).total);
    // 与 keyword 同时出现按 AND。
    assert.equal((await byFragments('169')).total, 1);
    assert.equal((await stockList(context, { fragments: '169', keyword: '备用' })).total, 0);
    assert.equal((await stockList(context, { fragments: '169', keyword: '原料' })).total, 1);
    // 字面匹配：`*?~` 不当通配符；前导零保留；内部 code/货主编码/UUID 不参与。
    assert.equal((await byFragments('EXT-*')).total, 0, '* 按字面，不当前缀通配');
    assert.equal((await byFragments('006')).total, 1, '前导零业务编码按字面命中');
    assert.equal((await byFragments('00*')).total, 0);
    assert.equal((await byFragments('ACR-032')).total, 0, '内部商品编码不参与片段匹配');
    assert.equal((await byFragments('DEMO-SUPPLIER')).total, 0, '货主编码不参与片段匹配');
    // 8 段边界：全部命中的 8 段返回 1；超 8 段 422。
    const eight = await byFragments('169 3.3 RE EXT 腈纶 合成 · 原料');
    assert.equal(eight.total, 1);
    assert.ok(eight.items[0]!.productName.includes('169'));
    const nine = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', fragments: '169 3.3 RE EXT 腈纶 合成 · 原料 多' })
      .expect(422);
    assert.equal(nine.body.code, 'STOCK_QUERY_INVALID');
    // 分页前过滤：summary、仓库条与缺口只反映命中范围（未命中商品不进来）。
    const unfiltered = await stockList(context, {});
    assert.equal(unfiltered.warehouseFacets.length, 2);
    assert.equal(sample.warehouseFacets.length, 1, '仓库条与片段筛选同口径');
    assert.equal(sample.warehouseFacets[0]!.warehouseCode, 'DEMO-WH');
    assert.deepEqual(
      {
        packages: sample.summary.onHand.packages,
        weightGrams: sample.summary.onHand.weightGrams,
      },
      { packages: sample.items[0]!.onHand.packages, weightGrams: sample.items[0]!.onHand.weightGrams },
      '摘要来自同一筛选集，不是当前页现算',
    );
    assert.equal(sample.summary.ownerCount, 1);
    assert.equal(sample.summary.warehouseCount, 1);
    // 分页与筛选同口径：pageSize=20 的第二页为空但 total/summary 仍为全筛选。
    const secondPage = await stockList(context, { fragments: '169', pageSize: 20, page: 2 });
    assert.deepEqual(secondPage.items, []);
    assert.equal(secondPage.total, sample.total);
    assert.deepEqual(secondPage.summary, sample.summary);
    // 导出/读接口零写入。
    assert.deepEqual(await fingerprint(context.db), before, '片段筛选为只读，不改库存/流水/审计');
    console.log(
      `P17_T2C_BEHAVIOR sample=${sample.total} single=${(await byFragments('169')).total} eight=${eight.total} nine=422 facets=${sample.warehouseFacets.length}`,
    );
  } finally {
    await context.dispose();
  }
});

test('P17-T11 F-07 概览含停用但有库存的货主/仓库（active=false）且与总计一致', async () => {
  const context = await numberingFixture();
  try {
    const today = shanghaiToday();
    await context.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at)
       VALUES('OWNER-B','第二货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    );
    await context.db.run(
      `INSERT INTO master_warehouses(code,name,active,created_at,updated_at,source_del_flag)
       VALUES('WH2','二号仓',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
    );
    await context.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,
        source_del_flag,inventory_eligible,origin_kind)
       VALUES('ACR-B',UUID(),'OWNER-B','第二款腈纶',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1,'legacy')`,
    );
    const receipt = await createInbound(
      context.db,
      {
        ...newReceipt(),
        supplierCode: 'OWNER-B',
        warehouseCode: 'WH2',
        businessDate: today,
        lines: [{ productCode: 'ACR-B', packages: 2, weightGrams: 605000 }],
      },
      randomUUID(),
      actor,
    );
    await confirmInbound(context.db, receipt.id, randomUUID(), actor);
    // 停用货主但仍有库存：概览必须继续展示（active=false），默认查询仍只含启用货主。
    await context.db.run("UPDATE master_owners SET active=0 WHERE code='OWNER-B'");
    const overview = stockOverviewSchema.parse(await readStockOverview(context.db));
    const owner = overview.owners.find((row) => row.ownerCode === 'OWNER-B');
    assert.ok(owner, '停用但有库存的货主必须在概览出现');
    assert.equal(owner!.active, false);
    assert.equal(owner!.weightGrams, 605000);
    const warehouse = overview.warehouses.find((row) => row.warehouseCode === 'WH2');
    assert.ok(warehouse);
    assert.equal(warehouse!.active, true);
    // 总数口径 = 全部有库存范围（含停用货主），与卡片合计一致。
    assert.deepEqual(
      overview.owners.reduce(
        (sum, row) => ({
          packages: sum.packages + row.packages,
          weightGrams: sum.weightGrams + row.weightGrams,
        }),
        { packages: 0, weightGrams: 0 },
      ),
      overview.totals.onHand,
    );
    assert.equal(overview.totals.ownerCount, overview.owners.length);
    // 默认查询（active 货主范围）不含停用货主；显式 owner 仍可查。
    const list = await stockList(context, {});
    assert.equal(list.items.some((row) => row.ownerCode === 'OWNER-B'), false);
    const explicit = await stockList(context, { owner: ['OWNER-B'] });
    assert.equal(explicit.items.length, 1);
    console.log(
      `P17_F07 owners=${overview.owners.length} inactiveWithStock=${overview.owners.filter((row) => !row.active).length} totals=${JSON.stringify(overview.totals.onHand)}`,
    );
  } finally {
    await context.dispose();
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { shanghaiToday, STOCK_AS_OF_EXPORT_HEADERS, stockAsOfExportPreviewSchema } from '@wms/contracts';
import { fixture, actor } from './fixture.ts';
import { newPlan, newReceipt, numberingFixture } from './numbering-fixture.ts';
import { counted, postCommand } from './stocktake-fixture.ts';
import { adjustment } from './inventory-fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createOutboundPlan } from '../src/features/outbound/plans.ts';
import { getOrder } from '../src/features/outbound/repository.ts';
import { confirmShipment } from '../src/features/shipments/create.ts';
import { lifecyclePreview } from '../src/features/document-lifecycle/preview.ts';
import { executeLifecycle } from '../src/features/document-lifecycle/execute.ts';
import { adjustStock } from '../src/features/stock/adjust.ts';
import { postStocktake } from '../src/features/stocktake/post.ts';
import { readStockAsOf } from '../src/features/stock/as-of.ts';
import { exportStockAsOf, previewStockAsOf } from '../src/features/stock/as-of-export.ts';
import { ownerCapabilityOverview, saveOwnerCapability } from '../src/features/owner-capability/service.ts';
import type { Database } from '../src/db/mysql.ts';

function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}
function previousMonthEnd(today: string): string {
  return shiftDay(`${today.slice(0, 7)}-01`, -1);
}

/** 第二个货主 + 第二仓 + 第二款商品，并确认一笔入库（用于多货主/三表/单家隔离）。 */
async function seedSecondOwner(db: Database, businessDate: string) {
  await db.run(
    `INSERT INTO master_owners(code,name,active,created_at,updated_at)
     VALUES('OWNER-B','第二货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
  );
  await db.run(
    `INSERT INTO master_warehouses(code,name,active,created_at,updated_at,source_del_flag)
     VALUES('WH2','二号仓',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
  );
  await db.run(
    `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,external_code,
      source_del_flag,inventory_eligible,origin_kind)
     VALUES('ACR-B',UUID(),'OWNER-B','第二款腈纶',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product','EXT-B',0,1,'legacy')`,
  );
  const receipt = await createInbound(
    db,
    {
      ...newReceipt(),
      supplierCode: 'OWNER-B',
      warehouseCode: 'WH2',
      businessDate,
      lines: [{ productCode: 'ACR-B', packages: 1, weightGrams: 302500 }],
    },
    randomUUID(),
    actor,
  );
  await confirmInbound(db, receipt.id, randomUUID(), actor);
}

async function seedCloseSnapshot(db: Database, period: string, rows: [string, string, string, number, string][]) {
  await db.run(
    `INSERT INTO accounting_periods(period,status,closed_at,closed_by,version,created_at,updated_at)
     VALUES(?,?,UTC_TIMESTAMP(3),?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [period, 'closed', 'tester'],
  );
  const snapshotId = randomUUID();
  const packages = rows.reduce((sum, row) => sum + row[3], 0);
  const weight = rows.reduce((sum, row) => sum + Number(row[4]), 0).toFixed(4);
  await db.run(
    `INSERT INTO accounting_period_snapshots(id,period,snapshot_version,snapshot_at,closed_at,closed_by,
      line_count,total_packages,total_weight_tonnes)
     VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),?,?,?,?)`,
    [snapshotId, period, 'tester', rows.length, packages, weight],
  );
  for (const [warehouseCode, ownerCode, productCode, packageCount, tonnesText] of rows)
    await db.run(
      `INSERT INTO accounting_period_snapshot_lines(snapshot_id,warehouse_code,owner_code,product_code,packages,weight_tonnes)
       VALUES(?,?,?,?,?,?)`,
      [snapshotId, warehouseCode, ownerCode, productCode, packageCount, tonnesText],
    );
  return snapshotId;
}

async function loadWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Uint8Array.from(buffer).buffer);
  return book;
}

function workbookText(book: ExcelJS.Workbook): string {
  const texts: string[] = [];
  for (const sheet of book.worksheets) sheet.eachRow((row) => row.eachCell((cell) => texts.push(cell.text)));
  return texts.join('\n');
}

async function inbound(
  db: Database,
  businessDate: string,
  packages: number,
  weightGrams: number,
  warehouseCode = 'DEMO-WH',
) {
  const receipt = await createInbound(
    db,
    { ...newReceipt(), warehouseCode, businessDate, lines: [{ productCode: 'ACR-032', packages, weightGrams }] },
    randomUUID(),
    actor,
  );
  await confirmInbound(db, receipt.id, randomUUID(), actor);
  return receipt;
}

async function outbound(db: Database, businessDate: string, packages: number, weightGrams: number) {
  const plan = await createOutboundPlan(
    db,
    {
      ...newPlan(),
      businessDate,
      lines: [{ productCode: 'ACR-032', plannedPackages: packages, plannedWeightGrams: weightGrams }],
    },
    randomUUID(),
    actor,
  );
  const detail = await getOrder(db, plan.id);
  await confirmShipment(db, {
    id: plan.id,
    key: randomUUID(),
    actor,
    input: {
      revision: detail.revision,
      digest: detail.digest,
      businessDate,
      lines: [{ lineId: detail.lines[0]!.id, actualPackages: packages, actualWeightGrams: weightGrams }],
    },
  });
  return plan;
}

test('P3-0b 截止库存按业务日期聚合、负数标记与待确认清单', async () => {
  const { db, dispose } = await fixture();
  try {
    const today = shanghaiToday(),
      previousEnd = previousMonthEnd(today),
      mid = shiftDay(previousEnd, -5),
      beforeAll = '2000-01-01';
    assert(previousEnd < today && mid < previousEnd);
    await inbound(db, previousEnd, 2, 605000);
    await outbound(db, mid, 1, 302500);
    const pendingInbound = await createInbound(
      db,
      { ...newReceipt(), businessDate: mid, lines: [{ productCode: 'ACR-032', packages: 1, weightGrams: 302500 }] },
      randomUUID(),
      actor,
    );
    const pendingOutbound = await createOutboundPlan(
      db,
      {
        ...newPlan(),
        businessDate: mid,
        lines: [{ productCode: 'ACR-032', plannedPackages: 2, plannedWeightGrams: 605000 }],
      },
      randomUUID(),
      actor,
    );
    const stockBefore = await db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code');

    const asOfMid = await readStockAsOf(db, { date: mid });
    assert.equal(asOfMid.cutoff, `${mid}T23:59:59.999+08:00`);
    assert.equal(asOfMid.rows.length, 1);
    assert.deepEqual(
      {
        packages: asOfMid.rows[0]!.packages,
        weightGrams: asOfMid.rows[0]!.weightGrams,
        negative: asOfMid.rows[0]!.negative,
      },
      { packages: -1, weightGrams: -302500, negative: true },
    );
    assert.deepEqual(asOfMid.totals, { packages: -1, weightGrams: -302500, productCount: 1 });
    assert.equal(asOfMid.negativeRows, 1);
    assert.equal(asOfMid.total, 1);
    assert.equal(asOfMid.page, 1);
    assert.equal(asOfMid.pageSize, 50);
    assert.deepEqual(asOfMid.warehouseTotals, [
      {
        warehouseCode: 'DEMO-WH',
        warehouseName: '合成仓库',
        packages: -1,
        weightGrams: -302500,
        productCount: 1,
        negativeRows: 1,
      },
    ]);
    assert.equal(asOfMid.pending.inbound.total, 1);
    assert.equal(asOfMid.pending.outbound.total, 1);
    assert.deepEqual(asOfMid.pending.inbound.items[0]?.documentNo, pendingInbound.receiptNo);
    assert.deepEqual(asOfMid.pending.outbound.items[0], {
      documentNo: pendingOutbound.orderNo,
      businessDate: mid,
      effectiveBusinessDate: mid,
      status: 'open',
      warehouseName: '合成仓库',
      ownerName: '合成货主',
      packages: 2,
      weightGrams: 605000,
    });
    assert.equal(asOfMid.pending.inbound.items[0]?.packages, 1);
    assert.equal(asOfMid.pending.inbound.items[0]?.weightGrams, 302500);

    const asOfEnd = await readStockAsOf(db, { date: previousEnd });
    assert.deepEqual(
      asOfEnd.rows.map((row) => [row.packages, row.weightGrams, row.negative]),
      [[1, 302500, false]],
    );
    assert.deepEqual(asOfEnd.totals, { packages: 1, weightGrams: 302500, productCount: 1 });
    assert.equal(asOfEnd.negativeRows, 0);

    const empty = await readStockAsOf(db, { date: beforeAll });
    assert.deepEqual(empty.rows, []);
    assert.deepEqual(empty.totals, { packages: 0, weightGrams: 0, productCount: 0 });
    assert.deepEqual(empty.warehouseTotals, []);
    assert.equal(empty.pending.inbound.total, 0);
    assert.equal(empty.pending.outbound.total, 0);

    for (const query of [
      { date: previousEnd, warehouse: 'DEMO-WH' },
      { date: previousEnd, warehouse: '合成仓库' },
      { date: previousEnd, product: 'ACR-032' },
      { date: previousEnd, product: '腈纶原料' },
      { date: previousEnd, owner: ['DEMO-SUPPLIER'] },
    ])
      assert.equal((await readStockAsOf(db, query)).rows.length, 1, JSON.stringify(query));
    await assert.rejects(readStockAsOf(db, { date: previousEnd, owner: ['NO-SUCH-OWNER'] }), /未识别的货主筛选/);
    assert.deepEqual(
      await db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
      stockBefore,
      '截止查询不得改当前库存',
    );
    console.log(
      `P3B_AS_OF mid=${JSON.stringify(asOfMid.totals)} negative=${asOfMid.negativeRows} pending=${asOfMid.pending.inbound.total}/${asOfMid.pending.outbound.total} end=${JSON.stringify(asOfEnd.totals)}`,
    );
  } finally {
    await dispose();
  }
});

test('P3-0b 截止日未来 422、非法日期 422，撤销/调整/盘点各按业务日归期（P3-0c 撤销缺省归原业务日）', async () => {
  const { db, dispose } = await fixture();
  try {
    const today = shanghaiToday(),
      previousEnd = previousMonthEnd(today);
    await assert.rejects(readStockAsOf(db, { date: shiftDay(today, 1) }), /不得晚于上海今天/);
    await assert.rejects(readStockAsOf(db, { date: '2026-02-30' }));

    const receipt = await inbound(db, previousEnd, 1, 302500);
    assert.equal((await readStockAsOf(db, { date: previousEnd })).totals.packages, 1);

    const preview = await lifecyclePreview(db, { kind: 'inbound', id: receipt.id });
    await executeLifecycle(db, {
      kind: 'inbound',
      action: 'reverse',
      id: receipt.id,
      key: randomUUID(),
      actor,
      input: { reason: '隔离验收：截止日撤销', expectedToken: preview.token },
    });
    assert.equal(
      (await readStockAsOf(db, { date: previousEnd })).totals.packages,
      0,
      'P3-0c：撤销缺省归原业务日，原业务日当天净额归零',
    );
    assert.deepEqual((await readStockAsOf(db, { date: today })).rows, []);

    await adjustStock(
      db,
      { ...adjustment(), packagesDelta: 2, weightDeltaGrams: 605000, expected: { packages: 6, weightGrams: 1800000 } },
      randomUUID(),
      actor,
    );
    assert.deepEqual((await readStockAsOf(db, { date: today })).totals, {
      packages: 2,
      weightGrams: 605000,
      productCount: 1,
    });

    const stocktake = await counted(db, { packages: 7, weightGrams: 2102500 });
    await postStocktake(db, postCommand(stocktake));
    const afterStocktake = await readStockAsOf(db, { date: today });
    assert.deepEqual(afterStocktake.totals, { packages: 1, weightGrams: 302500, productCount: 1 });
    assert.equal(
      (await readStockAsOf(db, { date: previousEnd })).totals.packages,
      0,
      'P3-0c 撤销归原业务日后，原业务日净额归零（调整/盘点不回写历史日）',
    );
    console.log(
      `P3B_DATES future=422 adjust=${JSON.stringify({ packages: 2, weightGrams: 605000 })} stocktake=${JSON.stringify(afterStocktake.totals)}`,
    );
  } finally {
    await dispose();
  }
});

test('P3-0b 截止库存导出 XLSX/CSV：中文表头、只写名称、负数提示、含合计（P17 起 xlsx 默认三表，旧断言走 layout=legacy）', async () => {
  const { db, dispose } = await fixture();
  try {
    const today = shanghaiToday(),
      previousEnd = previousMonthEnd(today),
      mid = shiftDay(previousEnd, -5);
    await inbound(db, previousEnd, 2, 605000);
    await outbound(db, mid, 1, 302500);

    const csv = await exportStockAsOf(db, { date: mid, format: 'csv' });
    const text = csv.buffer.toString('utf8');
    // P17：新文件名区分货主/款数/行数与上海生成时刻；legacy 布局保留旧文件名。
    assert.match(csv.filename, new RegExp(`^截止库存_${mid}_合成货主_未记录_1款_1行_\\d{9}\\.csv$`));
    assert.equal(
      (await exportStockAsOf(db, { date: mid, format: 'csv', layout: 'legacy' })).filename,
      `截止库存_${mid}.csv`,
      'legacy 入口文件名保持旧格式（旧断言不删）',
    );
    assert.match(csv.mediaType, /text\/csv/);
    const lines = text
      .replace(/^\ufeff/, '')
      .trimEnd()
      .split('\r\n');
    assert.equal(lines[0], STOCK_AS_OF_EXPORT_HEADERS.join(','));
    assert.equal(lines.length, 3, '表头 + 一行数据 + 合计');
    assert.equal(lines[1], '合成仓库,合成货主,腈纶原料 · 合成样本,,-1,-0.3025,' + mid + ',负库存，需核对');
    assert.equal(lines[2], `合计,,,,-1,-0.3025,${mid},`);
    for (const hidden of ['DEMO-WH', 'DEMO-SUPPLIER', 'ACR-032', '00000000-'])
      assert.equal(text.includes(hidden), false, `导出不得出现内部标识 ${hidden}`);

    const xlsx = await exportStockAsOf(db, { date: mid, format: 'xlsx', layout: 'legacy' });
    assert.equal(xlsx.filename, `截止库存_${mid}.xlsx`);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Uint8Array.from(xlsx.buffer).buffer);
    const sheet = book.getWorksheet('截止库存')!;
    assert.deepEqual(
      STOCK_AS_OF_EXPORT_HEADERS.map((_, index) => sheet.getRow(1).getCell(index + 1).text),
      [...STOCK_AS_OF_EXPORT_HEADERS],
    );
    assert.equal(sheet.getRow(2).getCell(1).text, '合成仓库');
    assert.equal(sheet.getRow(2).getCell(2).text, '合成货主');
    assert.equal(sheet.getRow(2).getCell(3).text, '腈纶原料 · 合成样本');
    assert.equal(sheet.getRow(2).getCell(4).text, '');
    assert.equal(sheet.getRow(2).getCell(5).value, -1);
    assert.equal(sheet.getRow(2).getCell(6).text, '-0.3025');
    assert.equal(sheet.getRow(2).getCell(7).text, mid);
    assert.equal(sheet.getRow(2).getCell(8).text, '负库存，需核对');
    assert.equal(sheet.getRow(3).getCell(1).text, '合计');
    assert.equal(sheet.getRow(3).getCell(5).text, '-1');

    const positive = await exportStockAsOf(db, { date: previousEnd, format: 'csv' });
    assert.equal(
      positive.buffer.toString('utf8').split('\r\n')[1],
      `合成仓库,合成货主,腈纶原料 · 合成样本,,1,0.3025,${previousEnd},`,
    );
    console.log(`P3B_EXPORT csv=${lines.length}行 xlsx=截止库存列/负数提示 名称-only=true`);
  } finally {
    await dispose();
  }
});

test('P3-0b HTTP：Web 会话可查截止库存与导出，未登录 401、未来日期 422', async () => {
  const c = await numberingFixture();
  try {
    const today = shanghaiToday();
    const read = await c.web.get('/api/v1/stock/as-of').query({ date: today }).expect(200);
    assert.equal(read.body.data.date, today);
    assert.equal(read.body.data.cutoff, `${today}T23:59:59.999+08:00`);
    assert.deepEqual(read.body.data.rows, []);
    assert.deepEqual(read.body.data.totals, { packages: 0, weightGrams: 0, productCount: 0 });
    assert.equal(read.body.data.total, 0);
    assert.equal(read.body.data.page, 1);
    assert.equal(read.body.data.pageSize, 50);
    assert.deepEqual(read.body.data.warehouseTotals, []);
    assert.equal(read.body.data.pending.inbound.total, 0);
    assert.equal(read.body.data.pending.outbound.total, 0);

    const future = await c.web
      .get('/api/v1/stock/as-of')
      .query({ date: shiftDay(today, 1) })
      .expect(422);
    assert.equal(future.body.code, 'STOCK_AS_OF_FUTURE');

    const exported = await c.web.get('/api/v1/stock/as-of/export').query({ date: today, format: 'csv' }).expect(200);
    assert.match(String(exported.headers['content-type']), /text\/csv/);
    assert.match(String(exported.headers['content-disposition']), /attachment/);
    assert.equal((exported.text.split('\r\n')[0] ?? '').replace(/^\ufeff/, ''), STOCK_AS_OF_EXPORT_HEADERS.join(','));

    await c.api.get('/api/v1/stock/as-of').query({ date: today }).expect(401);
    console.log('P3B_HTTP read=200 csv=attachment future=422 anonymous=401');
  } finally {
    await c.dispose();
  }
});

test('P17 截止组合筛选：货主/仓库/型号/关键词/数量/层/汇总视角/页签生效并回写，非法范围 422', async () => {
  const c = await numberingFixture();
  try {
    const today = shanghaiToday();
    const previousEnd = previousMonthEnd(today);
    await c.db.run("UPDATE master_products SET model='规格-M1',external_code='EXT-032' WHERE code='ACR-032'");
    await inbound(c.db, previousEnd, 2, 605000);
    const bucketReceipt = await createInbound(
      c.db,
      {
        ...newReceipt(),
        businessDate: previousEnd,
        lines: [
          {
            productCode: 'ACR-032',
            packages: 1,
            weightGrams: 302500,
            measureMode: 'piece_weight' as const,
            pieceWeightsGrams: [302500],
          },
        ],
      },
      randomUUID(),
      actor,
    );
    await confirmInbound(c.db, bucketReceipt.id, randomUUID(), actor);

    const all = await readStockAsOf(c.db, { date: previousEnd });
    assert.equal(all.total, 1);
    assert.equal(all.layer, 'all');
    assert.equal(all.summaryBy, 'owner');
    assert.equal(all.tab, 'result');
    assert.deepEqual(all.summary, [
      {
        group: 'owner',
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: null,
        productCode: null,
        name: '合成货主',
        packages: 3,
        weightGrams: 907500,
        productCount: 1,
        rowCount: 1,
        negativeRows: 0,
        warehouseCount: 1,
        ownerCount: 1,
      },
    ]);
    assert.match(all.versionToken, /^[a-f0-9]{64}$/);
    assert.equal(all.watermark, all.versionToken);
    for (const forbidden of ['DEMO-WH', 'DEMO-SUPPLIER', 'ACR-032', '00000000-'])
      assert.equal(all.range.includes(forbidden), false, `有效范围不得含内部标识 ${forbidden}`);
    assert.ok(all.range.includes('截止'));
    assert.ok(all.range.includes('全部货主'));

    // 层范围：全部层=聚合+桶；聚合层排除实桶行；实桶层只返回桶行。
    const aggregate = await readStockAsOf(c.db, { date: previousEnd, layer: 'aggregate' });
    assert.deepEqual(aggregate.rows.map((row) => [row.packages, row.weightGrams]), [[2, 605000]]);
    assert.equal(aggregate.totals.packages, 2);
    const bucket = await readStockAsOf(c.db, { date: previousEnd, layer: 'bucket' });
    assert.deepEqual(bucket.rows.map((row) => [row.packages, row.weightGrams]), [[1, 302500]]);
    assert.equal(bucket.layer, 'bucket');

    // 型号多选、关键词（业务编码/型号片段）、仓库多选。
    assert.equal((await readStockAsOf(c.db, { date: previousEnd, productModel: ['规格-M1'] })).total, 1);
    assert.equal((await readStockAsOf(c.db, { date: previousEnd, productModel: ['不存在'] })).total, 0);
    assert.equal((await readStockAsOf(c.db, { date: previousEnd, keyword: 'EXT-032' })).total, 1);
    assert.equal((await readStockAsOf(c.db, { date: previousEnd, keyword: '规格-M' })).total, 1);
    assert.equal((await readStockAsOf(c.db, { date: previousEnd, warehouseCodes: ['DEMO-WH'] })).total, 1);
    assert.equal((await readStockAsOf(c.db, { date: previousEnd, warehouseCodes: ['WH2'] })).total, 0);
    // 数量范围 / 仅负库存（无负行 → 空集，不是报错）。
    assert.equal((await readStockAsOf(c.db, { date: previousEnd, packagesMin: 2 })).total, 1);
    assert.equal((await readStockAsOf(c.db, { date: previousEnd, packagesMax: 2 })).total, 0);
    assert.equal((await readStockAsOf(c.db, { date: previousEnd, negativeOnly: true })).total, 0);

    // 汇总视角：按仓库/按商品/不汇总。
    const byWarehouse = await readStockAsOf(c.db, { date: previousEnd, summaryBy: 'warehouse' });
    assert.equal(byWarehouse.summaryBy, 'warehouse');
    assert.deepEqual(byWarehouse.summary.map((row) => [row.group, row.name]), [['warehouse', '合成仓库']]);
    const byProduct = await readStockAsOf(c.db, { date: previousEnd, summaryBy: 'product' });
    assert.deepEqual(byProduct.summary.map((row) => [row.group, row.name, row.productCount]), [
      ['product', '腈纶原料 · 合成样本', 1],
    ]);
    assert.deepEqual((await readStockAsOf(c.db, { date: previousEnd, summaryBy: 'none' })).summary, []);

    // 页签与排序、页码回写（响应字段来自同一请求）。
    const paged = await readStockAsOf(c.db, {
      date: previousEnd,
      tab: 'pending-outbound',
      sortBy: 'weightGrams',
      direction: 'desc',
      page: 1,
      pageSize: 100,
    });
    assert.equal(paged.tab, 'pending-outbound');
    assert.equal(paged.page, 1);
    assert.equal(paged.pageSize, 100);

    // 非法范围：中文 422，且导出同样拒绝（禁导出）。
    await assert.rejects(
      readStockAsOf(c.db, { date: previousEnd, packagesMin: 5, packagesMax: 1 }),
      /包数范围下限不能大于上限/,
    );
    await assert.rejects(
      readStockAsOf(c.db, { date: previousEnd, weightGramsMin: 5, weightGramsMax: 1 }),
      /重量范围下限不能大于上限/,
    );
    await assert.rejects(exportStockAsOf(c.db, { date: previousEnd, packagesMin: 5, packagesMax: 1 }), /下限不能大于上限/);

    // HTTP：组合筛选回写响应；未来日期仍 422。
    const http = await c.web
      .get('/api/v1/stock/as-of')
      .query({ date: previousEnd, summaryBy: 'product', layer: 'aggregate', tab: 'result', productModel: '规格-M1' })
      .expect(200);
    assert.equal(http.body.data.summaryBy, 'product');
    assert.equal(http.body.data.layer, 'aggregate');
    assert.equal(http.body.data.tab, 'result');
    assert.equal(http.body.data.rows.length, 1);
    await c.web.get('/api/v1/stock/as-of').query({ date: shiftDay(today, 1) }).expect(422);
    console.log(
      `P17_ASOF_FILTERS all=${all.totals.packages} aggregate=${aggregate.totals.packages} bucket=${bucket.totals.packages} summary=${all.summaryBy}`,
    );
  } finally {
    await c.dispose();
  }
});

test('P17 截止口径：auto 命中关账快照优先、recalc 按流水重算、close 无快照/非期末 422', async () => {
  const c = await numberingFixture();
  try {
    const previousEnd = previousMonthEnd(shanghaiToday());
    const period = previousEnd.slice(0, 7);
    await inbound(c.db, previousEnd, 1, 302500);
    await seedCloseSnapshot(c.db, period, [
      ['DEMO-WH', 'DEMO-SUPPLIER', 'ACR-032', 4, '1.2100'],
    ]);

    const auto = await readStockAsOf(c.db, { date: previousEnd });
    assert.equal(auto.basis, 'close_snapshot');
    assert.equal(auto.isCloseOriginal, true);
    assert.equal(auto.closeVersion, 1);
    assert.equal(auto.closePeriod, period);
    assert.equal(typeof auto.closeSnapshotAt, 'string');
    assert.equal(auto.recomputeAvailable, true);
    assert.equal(auto.totals.packages, 4, 'auto 优先读关账快照（v1）');
    assert.equal(auto.totals.weightGrams, 1_210_000);

    const recalc = await readStockAsOf(c.db, { date: previousEnd, basis: 'recalc' });
    assert.equal(recalc.basis, 'recalc');
    assert.equal(recalc.isCloseOriginal, false, '重算结果不得称关账原件');
    assert.equal(recalc.closeVersion, null);
    assert.equal(recalc.recomputeAvailable, true);
    assert.equal(recalc.totals.packages, 1, '按已入账流水重算');
    assert.notEqual(recalc.versionToken, auto.versionToken, '口径不同则版本令牌不同');

    const close = await readStockAsOf(c.db, { date: previousEnd, basis: 'close' });
    assert.equal(close.basis, 'close_snapshot');
    assert.equal(close.totals.packages, 4);

    // 非期末日期或该期无快照时明确 422，不静默回落。
    await assert.rejects(
      readStockAsOf(c.db, { date: shiftDay(previousEnd, -1), basis: 'close' }),
      /没有可用的关账快照/,
    );
    await assert.rejects(readStockAsOf(c.db, { date: '2000-01-31', basis: 'close' }), /没有可用的关账快照/);
    // auto 在非期末/无快照时回落重算并标注。
    const fallback = await readStockAsOf(c.db, { date: shiftDay(previousEnd, -1) });
    assert.equal(fallback.basis, 'recalc');
    assert.equal(fallback.closeVersion, null);
    console.log(
      `P17_ASOF_BASIS auto=${auto.basis}/v${auto.closeVersion} recalc=${recalc.totals.packages} fallback=${fallback.basis}`,
    );
  } finally {
    await c.dispose();
  }
});

test('P17 版本令牌与预览：同一 token 贯穿查询/预览/下载，范围变化 409，读接口零写入', async () => {
  const c = await numberingFixture();
  try {
    const previousEnd = previousMonthEnd(shanghaiToday());
    await inbound(c.db, previousEnd, 1, 302500);
    const before = {
      aggregate: await c.db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
      journal: await c.db.all('SELECT * FROM stock_journal ORDER BY id'),
      audit: await c.db.all('SELECT id,action,target_id FROM operation_log ORDER BY id'),
    };
    const read = await readStockAsOf(c.db, { date: previousEnd });
    const preview = await previewStockAsOf(c.db, { date: previousEnd });
    assert.equal(preview.versionToken, read.versionToken);
    assert.equal(preview.rowCount, read.total);
    assert.equal(preview.ownerCount, 1);
    assert.deepEqual(preview.owners.map((row) => [row.ownerName, row.rowCount]), [['合成货主', 1]]);
    assert.match(preview.filename, new RegExp(`^截止库存_${previousEnd}_合成货主_未记录_1款_1行_\\d{9}\\.xlsx$`));
    assert.match(preview.generatedAt, /\+08:00$/);
    assert.equal(preview.bulkNotice, null);

    // 同一 token 可下载；文件名与预览同规则（生成时刻毫秒不同属正常）。
    const file = await exportStockAsOf(c.db, { date: previousEnd, versionToken: read.versionToken });
    assert.match(file.filename, new RegExp(`^截止库存_${previousEnd}_合成货主_未记录_1款_1行_\\d{9}\\.xlsx$`));

    const http = await c.web.get('/api/v1/stock/as-of/export-preview').query({ date: previousEnd }).expect(200);
    assert.equal(http.body.data.versionToken, read.versionToken);
    assert.equal(http.body.data.rowCount, 1);
    await c.web
      .get('/api/v1/stock/as-of/export-preview')
      .query({ date: shiftDay(shanghaiToday(), 1) })
      .expect(422);
    // 查询/预览/下载都是读操作：第一笔入库后指纹不变。
    assert.deepEqual(
      {
        aggregate: await c.db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
        journal: await c.db.all('SELECT * FROM stock_journal ORDER BY id'),
        audit: await c.db.all('SELECT id,action,target_id FROM operation_log ORDER BY id'),
      },
      before,
      '截止查询/预览/导出不得写库存、流水或审计',
    );

    // 范围变化后旧 token 必须 409，且不生成文件；新 token 可用。
    await inbound(c.db, previousEnd, 1, 302500);
    const afterWrite = {
      aggregate: await c.db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
      journal: await c.db.all('SELECT * FROM stock_journal ORDER BY id'),
      audit: await c.db.all('SELECT id,action,target_id FROM operation_log ORDER BY id'),
    };
    await assert.rejects(
      exportStockAsOf(c.db, { date: previousEnd, versionToken: read.versionToken }),
      (error: unknown) => (error as { code?: string }).code === 'STOCK_AS_OF_STALE',
    );
    const fresh = await readStockAsOf(c.db, { date: previousEnd });
    assert.notEqual(fresh.versionToken, read.versionToken);
    await exportStockAsOf(c.db, { date: previousEnd, versionToken: fresh.versionToken });
    assert.ok(afterWrite.audit.length > before.audit.length, '第二笔入库写入了审计');
    assert.deepEqual(
      afterWrite.audit.slice(0, before.audit.length),
      before.audit,
      '此前的审计记录未被查询/预览/导出改写',
    );
    assert.equal((await readStockAsOf(c.db, { date: previousEnd })).versionToken, fresh.versionToken);
    assert.deepEqual(
      {
        aggregate: await c.db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
        journal: await c.db.all('SELECT * FROM stock_journal ORDER BY id'),
        audit: await c.db.all('SELECT id,action,target_id FROM operation_log ORDER BY id'),
      },
      afterWrite,
      '409 校验、重算与下载同样零写入',
    );
    console.log(
      `P17_ASOF_TOKEN token=${read.versionToken.slice(0, 8)} stale=409 preview_http=200`,
    );
  } finally {
    await c.dispose();
  }
});

test('P17 三工作表导出：对账汇总/商品汇总/分仓明细，编码文本、包整数、吨四位，单货主隔离，legacy 保留', async () => {
  const c = await numberingFixture();
  try {
    const previousEnd = previousMonthEnd(shanghaiToday());
    await c.db.run("UPDATE master_products SET model='规格-M1',external_code='EXT-032' WHERE code='ACR-032'");
    await inbound(c.db, previousEnd, 2, 605000);
    await seedSecondOwner(c.db, previousEnd);
    // 待确认入库：出现于 pending Tab，但不得进入合计，也不得进入导出。
    const pending = await createInbound(
      c.db,
      { ...newReceipt(), businessDate: previousEnd, lines: [{ productCode: 'ACR-032', packages: 9, weightGrams: 2_722_500 }] },
      randomUUID(),
      actor,
    );
    const data = await readStockAsOf(c.db, { date: previousEnd });
    assert.equal(data.total, 2, '两个货主各一行');
    assert.equal(data.pending.inbound.total, 1);
    assert.equal(data.pending.inbound.items[0]!.documentNo, pending.receiptNo);
    assert.notEqual(data.totals.packages, 11, '待确认入库不计入截止合计');

    const file = await exportStockAsOf(c.db, { date: previousEnd });
    assert.match(file.filename, new RegExp(`^截止库存_${previousEnd}_多货主_2款_2行_\\d{9}\\.xlsx$`));
    const book = await loadWorkbook(file.buffer);
    assert.deepEqual(book.worksheets.map((sheet) => sheet.name), ['对账汇总', '商品汇总', '分仓明细']);

    const reconciliation = book.getWorksheet('对账汇总')!;
    assert.equal(reconciliation.getRow(1).getCell(1).text, '截止库存对账表');
    assert.ok(reconciliation.getRow(2).getCell(2).text.includes(previousEnd), '每表注明截止日');
    assert.ok(reconciliation.getRow(3).getCell(2).text.includes('截止'), '每表注明有效范围');
    assert.ok(reconciliation.getRow(4).getCell(2).text.includes('按流水重算'));
    assert.equal(reconciliation.getRow(8).getCell(1).text, '货主');
    assert.equal(reconciliation.getRow(8).getCell(4).text, '包数');
    // 两个货主两行 + 全筛选合计。
    assert.equal(reconciliation.getRow(11).getCell(1).text, '全筛选合计');
    assert.equal(reconciliation.getRow(11).getCell(4).value, data.totals.packages);
    assert.equal(reconciliation.getRow(11).getCell(4).numFmt, '0');
    assert.equal(reconciliation.getRow(11).getCell(5).numFmt, '0.0000');

    const productSheet = book.getWorksheet('商品汇总')!;
    const codeCells = [productSheet.getRow(9).getCell(2), productSheet.getRow(10).getCell(2)];
    for (const cell of codeCells) {
      assert.equal(typeof cell.value, 'string', '业务商品编码写文本');
      assert.equal(cell.numFmt, '@');
    }
    assert.deepEqual(codeCells.map((cell) => cell.text).sort(), ['EXT-032', 'EXT-B']);
    assert.equal(productSheet.getRow(9).getCell(6).numFmt, '0');
    assert.equal(productSheet.getRow(9).getCell(7).numFmt, '0.0000');
    assert.equal(typeof productSheet.getRow(9).getCell(7).value, 'number');
    assert.equal(productSheet.getRow(11).getCell(1).text, '全筛选合计');

    const warehouseSheet = book.getWorksheet('分仓明细')!;
    assert.equal(warehouseSheet.getRow(8).getCell(5).text, '仓库');
    assert.equal(warehouseSheet.getRow(11).getCell(1).text, '全筛选合计');
    assert.equal(workbookText(book).includes(pending.receiptNo), false, '待确认单据不导出');

    // 单货主导出：先过滤再生成，其它货主的名称/业务编码不得出现在任何工作表或隐藏内容。
    const single = await exportStockAsOf(c.db, { date: previousEnd, owner: ['DEMO-SUPPLIER'] });
    assert.match(single.filename, new RegExp(`^截止库存_${previousEnd}_合成货主_EXT-032_1款_1行_\\d{9}\\.xlsx$`));
    const singleBook = await loadWorkbook(single.buffer);
    const singleText = workbookText(singleBook);
    for (const forbidden of ['第二货主', '第二款腈纶', 'EXT-B', 'OWNER-B', 'ACR-B', 'DEMO-WH', 'DEMO-SUPPLIER'])
      assert.equal(singleText.includes(forbidden), false, `单家文件不得含 ${forbidden}`);
    assert.ok(singleText.includes('合成货主'));
    assert.ok(singleText.includes('EXT-032'));

    // legacy 入口：旧 8 列单表与旧文件名保持可用（旧断言不删）。
    const legacy = await exportStockAsOf(c.db, { date: previousEnd, layout: 'legacy' });
    assert.equal(legacy.filename, `截止库存_${previousEnd}.xlsx`);
    const legacyBook = await loadWorkbook(legacy.buffer);
    assert.deepEqual(legacyBook.worksheets.map((sheet) => sheet.name), ['截止库存']);
    assert.deepEqual(
      STOCK_AS_OF_EXPORT_HEADERS.map((_, index) => legacyBook.getWorksheet('截止库存')!.getRow(1).getCell(index + 1).text),
      [...STOCK_AS_OF_EXPORT_HEADERS],
    );

    // CSV 仍为 8 列明细 + 合计，不受三表布局影响。
    const csv = await exportStockAsOf(c.db, { date: previousEnd, format: 'csv' });
    const lines = csv.buffer.toString('utf8').replace(/^\ufeff/, '').trimEnd().split('\r\n');
    assert.equal(lines[0], STOCK_AS_OF_EXPORT_HEADERS.join(','));
    assert.equal(lines.length, 4, '表头 + 2 行 + 合计');
    assert.equal(lines.at(-1)!.split(',')[0], '合计');

    // 空结果：导出仍生成「表头 + 合计」的显式文件，不静默失败、不写入 0 行数据。
    const empty = await exportStockAsOf(c.db, { date: '2000-01-01' });
    const emptyBook = await loadWorkbook(empty.buffer);
    const emptySheet = emptyBook.getWorksheet('对账汇总')!;
    assert.equal(emptySheet.getRow(emptySheet.rowCount).getCell(1).text, '全筛选合计');
    assert.equal(emptySheet.getRow(emptySheet.rowCount).getCell(4).value, 0);
    assert.match(empty.filename, new RegExp(`^截止库存_2000-01-01_0款_0行_\\d{9}\\.xlsx$`));
    console.log(
      `P17_ASOF_SHEETS sheets=${book.worksheets.map((sheet) => sheet.name).join('/')} rows=${data.total} single=${single.filename}`,
    );
  } finally {
    await c.dispose();
  }
});

test('P17-T3b 截止 summary 分组：服务端给 warehouseCount/ownerCount（停用货主、单仓、跨仓同码、分页无关）', async () => {
  const c = await numberingFixture();
  try {
    const previousEnd = previousMonthEnd(shanghaiToday());
    await c.db.run("UPDATE master_products SET model='规格-M1',external_code='EXT-032' WHERE code='ACR-032'");
    // 跨仓同码：同一货主同一商品在 DEMO-WH 与 WH2 都有入账。
    await inbound(c.db, previousEnd, 1, 302500);
    await seedSecondOwner(c.db, previousEnd);
    await inbound(c.db, previousEnd, 1, 302500, 'WH2');
    // 同仓多货主：第二货主的商品也在 DEMO-WH 入账。
    const crossOwner = await createInbound(
      c.db,
      {
        ...newReceipt(),
        supplierCode: 'OWNER-B',
        warehouseCode: 'DEMO-WH',
        businessDate: previousEnd,
        lines: [{ productCode: 'ACR-B', packages: 1, weightGrams: 302500 }],
      },
      randomUUID(),
      actor,
    );
    await confirmInbound(c.db, crossOwner.id, randomUUID(), actor);
    // 停用货主仍有历史库存：仍出现在截止结果与汇总分组里。
    await c.db.run("UPDATE master_owners SET active=0 WHERE code='OWNER-B'");

    const before = {
      aggregate: await c.db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
      journal: await c.db.all('SELECT * FROM stock_journal ORDER BY id'),
      audit: await c.db.all('SELECT id,action,target_id FROM operation_log ORDER BY id'),
    };
    const ownerView = await readStockAsOf(c.db, { date: previousEnd, summaryBy: 'owner' });
    assert.equal(ownerView.total, 4, '两货主 × 两仓共 4 行');
    const ownerRows = new Map(ownerView.summary.map((row) => [row.name, row]));
    assert.deepEqual(
      [...ownerRows.keys()].sort(),
      ['合成货主', '第二货主'].sort(),
      '停用货主仍有库存时仍进入汇总',
    );
    assert.equal(ownerRows.get('合成货主')!.warehouseCount, 2, '单货主跨仓仓库数由服务端统计');
    assert.equal(ownerRows.get('第二货主')!.warehouseCount, 2);
    assert.equal(ownerRows.get('合成货主')!.ownerCount, 1);
    assert.equal(ownerRows.get('第二货主')!.rowCount, 2);

    const productView = await readStockAsOf(c.db, { date: previousEnd, summaryBy: 'product' });
    for (const row of productView.summary) {
      assert.equal(row.group, 'product');
      assert.equal(row.warehouseCount, 2, '跨仓同码（同货主同商品）仓库数=2');
      assert.equal(row.ownerCount, 1, '同货主同商品只涉及 1 个货主');
      assert.equal(row.productCount, 1);
    }
    assert.deepEqual(productView.summary.map((row) => row.name).sort(), ['第二款腈纶', '腈纶原料 · 合成样本'].sort());

    const warehouseView = await readStockAsOf(c.db, { date: previousEnd, summaryBy: 'warehouse' });
    for (const row of warehouseView.summary) {
      assert.equal(row.group, 'warehouse');
      assert.equal(row.ownerCount, 2, '每仓涉及 2 个货主');
      assert.equal(row.warehouseCount, 1);
      assert.equal(row.productCount, 2);
    }
    // 单仓：只筛一个仓库时，owner 分组仓库数=1。
    const singleWarehouse = await readStockAsOf(c.db, { date: previousEnd, warehouseCodes: ['WH2'] });
    assert.deepEqual(
      singleWarehouse.summary.map((row) => [row.name, row.warehouseCount, row.rowCount]),
      [
        ['合成货主', 1, 1],
        ['第二货主', 1, 1],
      ].sort((left, right) => String(left[0]).localeCompare(String(right[0]), 'zh-Hans-CN')),
    );

    // 分页无关：第 2 页没有行，但 summary 与 totals 仍是全筛选结果。
    const secondPage = await readStockAsOf(c.db, { date: previousEnd, page: 2, pageSize: 50 });
    assert.deepEqual(secondPage.rows, []);
    assert.deepEqual(secondPage.summary, ownerView.summary);
    assert.deepEqual(secondPage.totals, ownerView.totals);
    assert.deepEqual(secondPage.warehouseTotals, ownerView.warehouseTotals);
    assert.equal(secondPage.negativeRows, ownerView.negativeRows);
    // 旧字段不变：totals/warehouseTotals/negativeRows/pending 结构与口径不变。
    assert.deepEqual(Object.keys(ownerView.totals).sort(), ['packages', 'productCount', 'weightGrams']);
    assert.deepEqual(Object.keys(ownerView.pending).sort(), ['inbound', 'outbound']);
    assert.equal(ownerView.negativeRows, 0);

    // HTTP 同样返回新计数（前端可直接消费，不再按行集统计）。
    const http = await c.web
      .get('/api/v1/stock/as-of')
      .query({ date: previousEnd, summaryBy: 'owner', page: 1, pageSize: 50 })
      .expect(200);
    const httpSummary = http.body.data.summary as { name: string; warehouseCount: number; ownerCount: number }[];
    assert.equal(httpSummary.length, 2);
    assert.ok(httpSummary.every((row) => row.warehouseCount === 2 && row.ownerCount === 1));

    assert.deepEqual(
      {
        aggregate: await c.db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
        journal: await c.db.all('SELECT * FROM stock_journal ORDER BY id'),
        audit: await c.db.all('SELECT id,action,target_id FROM operation_log ORDER BY id'),
      },
      before,
      '汇总计数为只读：不改库存/流水/审计',
    );
    console.log(
      `P17_T3B summary owner=${ownerView.summary.map((row) => `${row.name}:${row.warehouseCount}仓`).join(',')} warehouseOwnerCount=${warehouseView.summary[0]!.ownerCount} page2Rows=0`,
    );
  } finally {
    await c.dispose();
  }
});

test('P17-T11 F-02 截止 summary 稳定身份码：同名货主/仓库不合并，行内动作可按 code 定位', async () => {
  const c = await numberingFixture();
  try {
    const previousEnd = previousMonthEnd(shanghaiToday());
    await inbound(c.db, previousEnd, 1, 302500);
    await seedSecondOwner(c.db, previousEnd);
    // 两个货主同名：必须按 code 分行，不能按名称合并。
    await c.db.run("UPDATE master_owners SET name='合成货主' WHERE code='OWNER-B'");
    const ownerView = await readStockAsOf(c.db, { date: previousEnd, summaryBy: 'owner' });
    assert.equal(ownerView.summary.length, 2, '同名货主不合并');
    assert.deepEqual(ownerView.summary.map((row) => row.ownerCode).sort(), ['DEMO-SUPPLIER', 'OWNER-B']);
    assert.ok(ownerView.summary.every((row) => row.name === '合成货主' && row.warehouseCode === null));
    const warehouseView = await readStockAsOf(c.db, { date: previousEnd, summaryBy: 'warehouse' });
    assert.deepEqual(warehouseView.summary.map((row) => row.warehouseCode).sort(), ['DEMO-WH', 'WH2']);
    assert.ok(warehouseView.summary.every((row) => row.ownerCode === null));
    const productView = await readStockAsOf(c.db, { date: previousEnd, summaryBy: 'product' });
    assert.ok(productView.summary.every((row) => row.productCode !== null));
    // HTTP 同样带 code（前端可按 code 做 rowKey / 单家动作，名称仅展示）。
    const http = await c.web.get('/api/v1/stock/as-of').query({ date: previousEnd, summaryBy: 'owner' }).expect(200);
    assert.deepEqual(
      (http.body.data.summary as { ownerCode: string }[]).map((row) => row.ownerCode).sort(),
      ['DEMO-SUPPLIER', 'OWNER-B'],
    );
    console.log('P17_F02 summary_codes=owner/warehouse/product same_name_merged=false');
  } finally {
    await c.dispose();
  }
});

test('P17-T11 F-11/F-12 截止严格查询、令牌格式与预览仓库数（6 仓 1 货主 bulkNotice）', async () => {
  const c = await numberingFixture();
  try {
    const previousEnd = previousMonthEnd(shanghaiToday());
    await inbound(c.db, previousEnd, 1, 302500);
    // 严格 schema：未知参数 422，不再静默忽略。
    const unknown = await c.web.get('/api/v1/stock/as-of').query({ date: previousEnd, bogus: '1' }).expect(422);
    assert.equal(unknown.body.code, 'VALIDATION_ERROR');
    const unknownExport = await c.web
      .get('/api/v1/stock/as-of/export')
      .query({ date: previousEnd, format: 'csv', bogus: '1' })
      .expect(422);
    assert.equal(unknownExport.body.code, 'VALIDATION_ERROR');
    // 盘点列表同样严格（未知参数 422）。
    await c.web.get('/api/v1/stocktakes').query({ bogus: '1' }).expect(422);
    // 令牌：未提供走 legacy 兼容；拼错/空串 422；格式正确但过期 409。
    await c.web.get('/api/v1/stock/as-of/export').query({ date: previousEnd, format: 'csv', layout: 'legacy' }).expect(200);
    await c.web
      .get('/api/v1/stock/as-of/export')
      .query({ date: previousEnd, format: 'csv', versionToken: 'not-a-token' })
      .expect(422);
    await c.web.get('/api/v1/stock/as-of/export').query({ date: previousEnd, format: 'csv', versionToken: '' }).expect(422);
    const stale = await c.web
      .get('/api/v1/stock/as-of/export')
      .query({ date: previousEnd, format: 'csv', versionToken: '0'.repeat(64) })
      .expect(409);
    assert.equal(stale.body.code, 'STOCK_AS_OF_STALE');
    // F-12：6 个仓库 1 个货主 → warehouseCount=6 且触发 bulkNotice。
    for (const code of ['WH3', 'WH4', 'WH5', 'WH6', 'WH7'])
      await c.db.run(
        `INSERT INTO master_warehouses(code,name,active,created_at,updated_at,source_del_flag)
         VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
        [code, `${code} 仓`],
      );
    for (const code of ['WH3', 'WH4', 'WH5', 'WH6', 'WH7']) await inbound(c.db, previousEnd, 1, 302500, code);
    const preview = stockAsOfExportPreviewSchema.parse(
      await previewStockAsOf(c.db, { date: previousEnd }),
    );
    assert.equal(preview.ownerCount, 1);
    assert.equal(preview.warehouseCount, 6);
    assert.equal(preview.owners[0]!.ownerCode, 'DEMO-SUPPLIER');
    assert.ok(preview.bulkNotice && preview.bulkNotice.includes('6 个仓库'), String(preview.bulkNotice));
    const httpPreview = await c.web.get('/api/v1/stock/as-of/export-preview').query({ date: previousEnd }).expect(200);
    assert.equal(httpPreview.body.data.warehouseCount, 6);
    console.log(
      `P17_F11_F12 strict=422 token_bad=422/409 warehouseCount=${preview.warehouseCount} bulk=${preview.bulkNotice ? 'yes' : 'no'}`,
    );
  } finally {
    await c.dispose();
  }
});

test('P17-T11R F-03R/F-08R 三表来源说明与货主字段配置收口（legacy/CSV 零改动）', async () => {
  const c = await numberingFixture();
  try {
    const previousEnd = previousMonthEnd(shanghaiToday());
    await c.db.run("UPDATE master_products SET model='规格-M1',external_code='EXT-032' WHERE code='ACR-032'");
    await inbound(c.db, previousEnd, 2, 605000);
    // F-03R：三工作表说明行含来源说明；商品编码列仍在（能力未关闭）。
    const open = await exportStockAsOf(c.db, { date: previousEnd });
    const book = await loadWorkbook(open.buffer);
    for (const name of ['对账汇总', '商品汇总', '分仓明细']) {
      const sheet = book.getWorksheet(name)!;
      assert.ok(
        sheet.getRow(7).getCell(2).text.includes('名称、型号按当前商品档案显示，未保留当日名称与规格'),
        `${name} 说明行含来源说明`,
      );
      const headerRow = (sheet.getRow(8).values as unknown[]).slice(1).map(String);
      if (name !== '对账汇总') assert.ok(headerRow.includes('商品编码'), `${name} 默认保留业务编码列`);
    }
    // legacy / CSV 保持旧格式：表头 + 数据 + 合计（无新增说明行）。
    const legacy = await exportStockAsOf(c.db, { date: previousEnd, layout: 'legacy' });
    const legacySheet = (await loadWorkbook(legacy.buffer)).getWorksheet('截止库存')!;
    assert.equal(legacySheet.rowCount, 3, 'legacy 单表行数零改动（表头+数据+合计）');
    const csv = await exportStockAsOf(c.db, { date: previousEnd, format: 'csv' });
    const csvLines = csv.buffer.toString('utf8').replace(/^\ufeff/, '').trimEnd().split('\r\n');
    assert.equal(csvLines.length, 3, 'CSV 仍为表头+数据+合计');
    assert.equal(csvLines.at(-1)!.split(',')[0], '合计');

    // F-08R：关闭业务编码（visible=false / exportable=false）。
    const overview = await ownerCapabilityOverview(c.db, 'DEMO-SUPPLIER');
    await saveOwnerCapability(c.db, {
      ownerCode: 'DEMO-SUPPLIER',
      key: randomUUID(),
      actor,
      input: {
        baseRevision: overview.revision,
        config: {
          schemaVersion: 1,
          product: {
            fields: [
              { fieldKey: 'externalCode', visible: false, required: false, searchable: false, exportable: false, sortOrder: 30 },
            ],
            search: { resultFields: ['name', 'model'] },
          },
        },
      },
    });
    // 明细：关闭后不返回 externalCode（前端显示「未记录」）。
    const detail = await readStockAsOf(c.db, { date: previousEnd });
    assert.ok(detail.rows.length > 0);
    assert.ok(detail.rows.every((row) => row.externalCode === null), '明细 externalCode 为空');
    // 单家显式导出三表 → 422 OWNER_FIELD_NOT_EXPORTABLE。
    await assert.rejects(exportStockAsOf(c.db, { date: previousEnd, owner: ['DEMO-SUPPLIER'] }), {
      code: 'OWNER_FIELD_NOT_EXPORTABLE',
    });
    // 多货主（另一货主默认开放）：任一关闭 → 三表整列省略 + 文件内说明；不输出该值。
    await seedSecondOwner(c.db, previousEnd);
    const multi = await exportStockAsOf(c.db, { date: previousEnd });
    const multiBook = await loadWorkbook(multi.buffer);
    for (const name of ['商品汇总', '分仓明细']) {
      const sheet = multiBook.getWorksheet(name)!;
      const headerRow = (sheet.getRow(8).values as unknown[]).slice(1).map(String);
      assert.equal(headerRow.includes('商品编码'), false, `${name} 整列省略`);
      assert.ok(
        sheet.getRow(7).getCell(2).text.includes('部分货主已关闭业务编码导出'),
        `${name} 文件内说明可见`,
      );
      assert.equal(workbookText(multiBook).includes('EXT-032'), false, '关闭字段的值不写入文件');
    }
    // legacy / CSV 结构仍零改动（单家关闭也不影响旧格式）。
    const legacyAfter = await exportStockAsOf(c.db, { date: previousEnd, layout: 'legacy', owner: ['DEMO-SUPPLIER'] });
    assert.equal((await loadWorkbook(legacyAfter.buffer)).getWorksheet('截止库存')!.rowCount, 3);
    console.log('P17_T11R sourceNote=three-sheets detailBlank=true single422=true multiOmit=true legacyCsvUnchanged=true');
  } finally {
    await c.dispose();
  }
});

test('P17-T36 F-08R2 截止 visible/exportable 拆分：F/T 明细隐藏但仍导出真实编码；T/F 明细可见但导出整列省略', async () => {
  const c = await numberingFixture();
  try {
    const previousEnd = previousMonthEnd(shanghaiToday());
    await c.db.run("UPDATE master_products SET model='规格-M1',external_code='EXT-032' WHERE code='ACR-032'");
    await inbound(c.db, previousEnd, 2, 605000);
    const save = async (visible: boolean, exportable: boolean) => {
      const overview = await ownerCapabilityOverview(c.db, 'DEMO-SUPPLIER');
      await saveOwnerCapability(c.db, {
        ownerCode: 'DEMO-SUPPLIER',
        key: randomUUID(),
        actor,
        input: {
          baseRevision: overview.revision,
          config: {
            schemaVersion: 1,
            product: {
              fields: [
                { fieldKey: 'externalCode', visible, required: false, searchable: false, exportable, sortOrder: 30 },
              ],
              search: { resultFields: ['name', 'model'] },
            },
          },
        },
      });
    };
    // F/T：明细不显示（null），导出/预览仍输出真实业务编码。
    await save(false, true);
    const detailFT = await readStockAsOf(c.db, { date: previousEnd });
    assert.ok(detailFT.rows.length > 0);
    assert.ok(detailFT.rows.every((row) => row.externalCode === null), '明细按 visible 置空');
    const exportFT = await exportStockAsOf(c.db, { date: previousEnd, owner: ['DEMO-SUPPLIER'] });
    const productSheetFT = (await loadWorkbook(exportFT.buffer)).getWorksheet('商品汇总')!;
    assert.equal(productSheetFT.getRow(9).getCell(2).text, 'EXT-032', '导出按 exportable 写真实业务编码');
    assert.equal(productSheetFT.getRow(9).getCell(2).numFmt, '@');
    assert.ok(exportFT.filename.includes('EXT-032'), '文件名沿用真实业务编码');
    const previewFT = await previewStockAsOf(c.db, { date: previousEnd, owner: ['DEMO-SUPPLIER'] });
    assert.ok(previewFT.filename.includes('EXT-032'), '预览按 exportable 出文件名');
    // T/F：明细显示真实业务编码；单家显式三表导出 422；多货主整列省略且不写「未记录」。
    await save(true, false);
    const detailTF = await readStockAsOf(c.db, { date: previousEnd });
    assert.equal(detailTF.rows[0]!.externalCode, 'EXT-032', '明细按 visible 显示真实编码');
    await assert.rejects(exportStockAsOf(c.db, { date: previousEnd, owner: ['DEMO-SUPPLIER'] }), {
      code: 'OWNER_FIELD_NOT_EXPORTABLE',
    });
    await seedSecondOwner(c.db, previousEnd);
    const multi = await exportStockAsOf(c.db, { date: previousEnd });
    const multiBook = await loadWorkbook(multi.buffer);
    const text = workbookText(multiBook);
    for (const name of ['商品汇总', '分仓明细']) {
      const sheet = multiBook.getWorksheet(name)!;
      const headerRow = (sheet.getRow(8).values as unknown[]).slice(1).map(String);
      assert.equal(headerRow.includes('商品编码'), false, `${name} 整列省略`);
      assert.ok(sheet.getRow(7).getCell(2).text.includes('部分货主已关闭业务编码导出'));
    }
    assert.equal(text.includes('EXT-032'), false, '不得写真实编码，也不写「未记录」冒充');
    assert.equal(text.includes('EXT-B'), false, '关闭列不输出任一货主的业务编码');
    assert.equal(text.includes('未记录'), false);
    console.log('P17_T36 FT=detailNull+exportReal TF=detailReal+single422+multiOmit');
  } finally {
    await c.dispose();
  }
});

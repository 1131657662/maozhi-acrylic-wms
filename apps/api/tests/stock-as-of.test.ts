import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { shanghaiToday, STOCK_AS_OF_EXPORT_HEADERS } from '@wms/contracts';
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
import { exportStockAsOf } from '../src/features/stock/as-of-export.ts';
import type { Database } from '../src/db/mysql.ts';

function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}
function previousMonthEnd(today: string): string {
  return shiftDay(`${today.slice(0, 7)}-01`, -1);
}

async function inbound(db: Database, businessDate: string, packages: number, weightGrams: number) {
  const receipt = await createInbound(
    db,
    { ...newReceipt(), businessDate, lines: [{ productCode: 'ACR-032', packages, weightGrams }] },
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

test('P3-0b 截止库存导出 XLSX/CSV：中文表头、只写名称、负数提示、含合计', async () => {
  const { db, dispose } = await fixture();
  try {
    const today = shanghaiToday(),
      previousEnd = previousMonthEnd(today),
      mid = shiftDay(previousEnd, -5);
    await inbound(db, previousEnd, 2, 605000);
    await outbound(db, mid, 1, 302500);

    const csv = await exportStockAsOf(db, { date: mid, format: 'csv' });
    const text = csv.buffer.toString('utf8');
    assert.equal(csv.filename, `截止库存_${mid}.csv`);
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

    const xlsx = await exportStockAsOf(db, { date: mid, format: 'xlsx' });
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

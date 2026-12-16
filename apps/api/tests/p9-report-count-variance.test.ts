import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  listCellText,
  listFields,
  reportCountVarianceQuerySchema,
  reportCountVarianceSchema,
} from '@wms/contracts';
import { reportFixture } from './report-fixture.ts';

const HASH = 'a'.repeat(64);

async function masters(f: Awaited<ReturnType<typeof reportFixture>>) {
  const warehouse = await f.db.get('SELECT code FROM master_warehouses ORDER BY code LIMIT 1');
  const products = await f.db.all(
    `SELECT p.code,p.id,p.owner_code,p.name FROM master_products p
    JOIN master_owners o ON o.code=p.owner_code AND o.active=1
    WHERE p.inventory_eligible=1 ORDER BY p.code LIMIT 5`,
  );
  assert.ok(products.length >= 5, '需要至少 5 个启用货主的库存商品');
  return { warehouseCode: String(warehouse!.code), products };
}

async function stocktake(
  f: Awaited<ReturnType<typeof reportFixture>>,
  options: {
    number: string;
    warehouseCode: string;
    status: 'counting' | 'completed';
    snapshotAt: string;
    operationId?: string;
    lines: { productCode: string; book: number; actual: number | null }[];
  },
) {
  const id = randomUUID();
  await f.db.run(
    `INSERT INTO stocktakes(id,number,warehouse_code,scope_kind,inventory_layer,status,snapshot_at,
      journal_watermark,snapshot_hash,revision,line_count,created_by,operation_id)
    VALUES(?,?,?,'warehouse','aggregate',?,?,0,?,0,?, 'owner',?)`,
    [
      id,
      options.number,
      options.warehouseCode,
      options.status,
      options.snapshotAt,
      HASH,
      options.lines.length,
      options.operationId ?? null,
    ],
  );
  for (const line of options.lines) {
    await f.db.run(
      `INSERT INTO stocktake_snapshots(stocktake_id,product_code,product_name,packages,weight_tonnes)
      VALUES(?,?,?,?,?)`,
      [id, line.productCode, line.productCode, line.book, `${line.book}.0000`],
    );
    await f.db.run(
      `INSERT INTO stocktake_readings(stocktake_id,product_code,packages,weight_tonnes,revision)
      VALUES(?,?,?,?,0)`,
      [
        id,
        line.productCode,
        line.actual,
        line.actual === null ? null : `${line.actual}.0000`,
      ],
    );
  }
  return id;
}

test('P9 盘点差异：默认只看差异行、准确率分母可见、行关联盘点详情', async () => {
  const f = await reportFixture();
  try {
    const { warehouseCode, products } = await masters(f);
    const a = products[0]!,
      b = products[1]!,
      c = products[2]!,
      d = products[3]!,
      e = products[4]!;
    const operationId = randomUUID();
    await f.db.run(
      `INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at)
      VALUES(?,'stocktake.post','p9-count','盘点确认','owner',UTC_TIMESTAMP(3))`,
      [operationId],
    );
    const completed = await stocktake(f, {
      number: 'P9-ST-0001',
      warehouseCode,
      status: 'completed',
      snapshotAt: '2026-02-10 02:00:00',
      operationId,
      lines: [
        { productCode: String(a.code), book: 10, actual: 8 },
        { productCode: String(b.code), book: 5, actual: 5 },
      ],
    });
    const counting = await stocktake(f, {
      number: 'P9-ST-0002',
      warehouseCode,
      status: 'counting',
      snapshotAt: '2026-02-11 02:00:00',
      lines: [{ productCode: String(c.code), book: 4, actual: null }],
    });
    await f.db.run(
      `INSERT INTO stocktake_discovery_lines(id,stocktake_id,warehouse_code,owner_code,product_code,packages,
        weight_grams,reason,actor,created_at,updated_at,version)
      VALUES(?,?,?,?,?,3,3000000,'盘盈发现','owner',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
      [randomUUID(), counting, warehouseCode, String(d.owner_code), String(d.code)],
    );
    const cycleId = randomUUID();
    await f.db.run(
      `INSERT INTO cycle_counts(id,number,warehouse_code,inventory_layer,cycle_type,scope_kind,
        business_date,status,snapshot_at,journal_watermark,snapshot_hash,revision,line_count,created_by,created_at)
      VALUES(?,?,?,'aggregate','monthly','products','2026-02-15','counting','2026-02-15 02:00:00',0,?,0,1,'owner',UTC_TIMESTAMP(3))`,
      [cycleId, 'P9-CC-0001', warehouseCode, HASH],
    );
    await f.db.run(
      `INSERT INTO cycle_count_snapshots(cycle_count_id,owner_code,product_id,product_code,product_name,packages,weight_tonnes)
      VALUES(?,?,?,?,?,5,'5.0000')`,
      [cycleId, String(e.owner_code), String(e.id), String(e.code), String(e.name)],
    );
    await f.db.run(
      `INSERT INTO cycle_count_readings(cycle_count_id,owner_code,product_code,packages,weight_tonnes,revision)
      VALUES(?,?,?,4,'4.0000',0)`,
      [cycleId, String(e.owner_code), String(e.code)],
    );

    const base = { fromDay: '2026-01-01', toDay: '2026-03-31', pageSize: '200' };
    const read = async (query: Record<string, string>) =>
      reportCountVarianceSchema.parse(
        (
          await f.api
            .get('/api/v1/web/reports/count-variance')
            .query({ ...base, ...query })
            .set('Cookie', f.cookie)
            .expect(200)
        ).body.data,
      );
    const diff = await read({});
    assert.equal(diff.chart.kind, 'none');
    assert.equal(diff.meta.asOf, diff.meta.watermarks.asOf);
    assert.equal(diff.basis, 'posted');
    assert.equal(diff.balanceMode, 'posted');
    assert.equal(diff.inventoryBasis, 'posted');
    assert.equal(diff.watermarks.asOf, diff.meta.asOf);
    assert.equal('report' in diff, false, '盘点差异不返回收发存对账 report');
    assert.equal(diff.items.length, 3);
    assert.equal(diff.totals.totalLines, 5);
    assert.equal(diff.totals.differenceLines, 3);
    assert.equal(diff.totals.unreadLines, 1);
    assert.equal(diff.summary.accuracy?.value, 0.4);
    assert.equal(
      diff.summary.kpis.find((item) => item.key === 'differenceLines')?.detail,
      '5 行中 3 行 · 准确率 40.0%',
      'P20-27/N12：准确率文案 1 位小数（全精度计算后格式化）',
    );
    assert.equal(diff.totals.unconfirmedDocuments, 2);
    assert.equal(diff.totals.differencePackages, null, '存在未盘行时差异合计不补 0');
    assert.equal(diff.totals.surplusPackages, 3);
    assert.equal(diff.totals.shortagePackages, -3);
    assert.ok(diff.items.every((row) => row.differenceGrams !== null && row.differenceGrams !== 0));
    const shortage = diff.items.find((row) => row.productCode === String(a.code))!;
    assert.equal(shortage.countKind, 'stocktake');
    assert.equal(shortage.countKindLabel, '全盘');
    assert.equal(shortage.documentId, completed);
    assert.equal(shortage.documentNo, 'P9-ST-0001');
    assert.equal(shortage.statusLabel, '已确认');
    assert.equal(shortage.confirmedBy, 'owner');
    assert.ok(shortage.confirmedAt);
    assert.equal(shortage.directionLabel, '盘亏');
    const cycle = diff.items.find((row) => row.countKind === 'cycle-count')!;
    assert.equal(cycle.documentId, cycleId);
    assert.equal(cycle.directionLabel, '盘亏');
    assert.equal(cycle.statusLabel, '待复核');

    const all = await read({ scope: 'all' });
    assert.equal(all.items.length, 5);
    const unread = all.items.find((row) => row.actualPackages === null)!;
    // 独立审查 01：未盘行不得显示为「无差异」；direction 仍为空、checkState 仍为不可验证、原因保持。
    assert.equal(unread.directionLabel, '未盘');
    assert.equal(unread.direction, null);
    assert.equal(unread.checkState, '不可验证');
    assert.ok(unread.reasons.some((reason) => reason.includes('尚未录入实盘数')));
    // 已录且包吨均相等 → 相符（direction 仍为空、可验证、差值为 0）。
    const equal = all.items.find((row) => row.productCode === String(b.code))!;
    assert.equal(equal.actualPackages, 5);
    assert.equal(equal.directionLabel, '相符');
    assert.equal(equal.direction, null);
    assert.equal(equal.checkState, '可验证');
    assert.equal(equal.differencePackages, 0);
    assert.equal(equal.differenceGrams, 0);
    assert.equal(equal.reasons.length, 0);

    // API 表格/导出同源：listCellText 读取同一 directionLabel（四态原样输出）。
    const directionField = listFields['report-count-variance'].find((field) => field.key === 'directionLabel')!;
    for (const row of all.items)
      assert.equal(
        listCellText('report-count-variance', directionField, row),
        row.directionLabel,
        `${row.productCode}/${row.actualPackages === null ? '未盘' : row.direction ?? '相符'} 导出同源`,
      );

    const surplus = await read({ direction: 'surplus' });
    assert.equal(surplus.items.length, 1);
    assert.equal(surplus.items[0]!.productCode, String(d.code));
    assert.equal(surplus.items[0]!.directionLabel, '盘盈');
    assert.equal(surplus.items[0]!.direction, 'surplus');

    // N11（P20）：表头排序（sortBy+sortDirection）与差异方向（direction）互不覆盖；
    // 排序方向不得写入/解释为差异方向，旧排序 URL 的 direction=asc|desc 交由 Web 归一化（API 422）。
    const parsed = reportCountVarianceQuerySchema.parse({
      fromDay: base.fromDay,
      toDay: base.toDay,
    });
    assert.equal(parsed.direction, 'all');
    assert.equal(parsed.sortBy, 'countDate');
    assert.equal(parsed.sortDirection, 'desc');
    assert.equal(
      'sortDirection' in reportCountVarianceQuerySchema.parse({ ...base, direction: 'surplus' }),
      true,
    );

    const allByDateAsc = await read({ scope: 'all', sortBy: 'countDate', sortDirection: 'asc' });
    const datesAsc = allByDateAsc.items.map((row) => row.countDate);
    assert.deepEqual(datesAsc, [...datesAsc].sort(), 'countDate asc 行顺序');
    const allByDateDesc = await read({ scope: 'all', sortBy: 'countDate', sortDirection: 'desc' });
    assert.deepEqual(
      allByDateDesc.items.map((row) => row.countDate),
      [...allByDateDesc.items.map((row) => row.countDate)].sort().reverse(),
      'countDate desc 行顺序',
    );

    // 差异方向筛选 + 排序方向组合：shortage 仅剩盘亏行，按盘点日期倒序；direction 未被 sortDirection 覆盖。
    const shortageDesc = await read({ direction: 'shortage', sortBy: 'countDate', sortDirection: 'desc' });
    assert.equal(shortageDesc.items.length, 2);
    assert.ok(shortageDesc.items.every((row) => row.direction === 'shortage'));
    assert.deepEqual(
      shortageDesc.items.map((row) => row.countDate),
      [...shortageDesc.items.map((row) => row.countDate)].sort().reverse(),
    );
    const shortageAsc = await read({ direction: 'shortage', sortBy: 'countDate', sortDirection: 'asc' });
    assert.deepEqual(
      shortageAsc.items.map((row) => row.countDate),
      [...shortageDesc.items.map((row) => row.countDate)].sort(),
    );
    const surplusAsc = await read({ direction: 'surplus', sortBy: 'documentNo', sortDirection: 'asc' });
    assert.deepEqual(
      surplusAsc.items.map((row) => row.productCode),
      [String(d.code)],
    );

    // 旧排序方向值不是差异方向值域；API 明确拒绝，由 Web 规范化旧 URL。
    await f.api
      .get('/api/v1/web/reports/count-variance')
      .query({ ...base, direction: 'asc' })
      .set('Cookie', f.cookie)
      .expect(422);
    await f.api
      .get('/api/v1/web/reports/count-variance')
      .query({ ...base, sortDirection: 'up' })
      .set('Cookie', f.cookie)
      .expect(422);

    await f.api
      .get('/api/v1/web/reports/count-variance')
      .query({ ...base, owner: 'NOPE-OWNER' })
      .set('Cookie', f.cookie)
      .expect(422);
    await f.api
      .get('/api/v1/web/reports/count-variance')
      .query({ ...base, toDay: '2099-01-01' })
      .set('Cookie', f.cookie)
      .expect(422);
    console.log(
      'P9_COUNT_VARIANCE',
      JSON.stringify({
        diffRows: diff.items.length,
        totalLines: diff.totals.totalLines,
        differenceLines: diff.totals.differenceLines,
        accuracy: diff.summary.accuracy?.value,
      }),
    );
  } finally {
    await f.dispose();
  }
});

test('P9 盘点差异：包差/吨差任一不同即差异行，方向先吨后包', async () => {
  const f = await reportFixture();
  try {
    const { warehouseCode, products } = await masters(f);
    const a = products[0]!,
      b = products[1]!;
    const id = randomUUID();
    await f.db.run(
      `INSERT INTO stocktakes(id,number,warehouse_code,scope_kind,inventory_layer,status,snapshot_at,
        journal_watermark,snapshot_hash,revision,line_count,created_by)
      VALUES(?,?,?,'warehouse','aggregate','completed','2026-02-12 02:00:00',0,?,0,2,'owner')`,
      [id, 'P9-ST-PKG', warehouseCode, HASH],
    );
    await f.db.run(
      `INSERT INTO stocktake_snapshots(stocktake_id,product_code,product_name,packages,weight_tonnes)
      VALUES(?,?,?,10,'10.0000'),(?,?,?,5,'5.0000')`,
      [id, String(a.code), String(a.code), id, String(b.code), String(b.code)],
    );
    await f.db.run(
      `INSERT INTO stocktake_readings(stocktake_id,product_code,packages,weight_tonnes,revision)
      VALUES(?,?,8,'10.0000',0),(?,?,5,'6.0000',0)`,
      [id, String(a.code), id, String(b.code)],
    );
    const base = { fromDay: '2026-01-01', toDay: '2026-03-31', pageSize: '200' };
    const read = async (query: Record<string, string> = {}) =>
      reportCountVarianceSchema.parse(
        (
          await f.api
            .get('/api/v1/web/reports/count-variance')
            .query({ ...base, ...query })
            .set('Cookie', f.cookie)
            .expect(200)
        ).body.data,
      );
    const diff = await read();
    assert.equal(diff.items.length, 2);
    assert.equal(diff.totals.totalLines, 2);
    assert.equal(diff.totals.differenceLines, 2);
    assert.equal(diff.summary.accuracy?.value, 0);
    assert.equal(
      diff.summary.kpis.find((item) => item.key === 'differenceLines')?.detail,
      '2 行中 2 行 · 准确率 0.0%',
      '真实零准确率输出 0.0%（不显示为未知）',
    );
    const shortage = diff.items.find((row) => row.productCode === String(a.code))!;
    assert.equal(shortage.differencePackages, -2);
    assert.equal(shortage.differenceGrams, 0);
    assert.equal(shortage.direction, 'shortage');
    assert.equal(shortage.directionLabel, '盘亏');
    const surplus = diff.items.find((row) => row.productCode === String(b.code))!;
    assert.equal(surplus.differencePackages, 0);
    assert.equal(surplus.differenceGrams, 1_000_000);
    assert.equal(surplus.direction, 'surplus');
    assert.equal(surplus.directionLabel, '盘盈');
    assert.equal(diff.totals.differencePackages, -2);
    assert.equal(diff.totals.differenceGrams, 1_000_000);
    assert.equal(diff.totals.shortagePackages, -2);
    assert.equal(diff.totals.shortageGrams, 0);
    assert.equal(diff.totals.surplusPackages, 0);
    assert.equal(diff.totals.surplusGrams, 1_000_000);
    const shortageOnly = await read({ direction: 'shortage' });
    assert.deepEqual(
      shortageOnly.items.map((row) => row.productCode),
      [String(a.code)],
    );
    const surplusOnly = await read({ direction: 'surplus' });
    assert.deepEqual(
      surplusOnly.items.map((row) => row.productCode),
      [String(b.code)],
    );
    assert.equal((await read({ scope: 'all' })).items.length, 2);
    const empty = await read({ fromDay: '2025-01-01', toDay: '2025-01-31' });
    assert.equal(empty.totals.totalLines, 0);
    assert.equal(empty.summary.accuracy?.value, null);
    assert.equal(
      empty.summary.kpis.find((item) => item.key === 'differenceLines')?.detail,
      '0 行中 0 行 · 准确率不可计算',
      '无盘点行时准确率不补 0/100%，未知文案保留',
    );
    console.log(
      'P9_VARIANCE_DIFF_KIND',
      JSON.stringify({ packageOnly: shortage.differencePackages, gramOnly: surplus.differenceGrams }),
    );
  } finally {
    await f.dispose();
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backupBaselineSchema, type OwnerBaseline } from '@wms/contracts';
import { fixture } from './fixture.ts';
import { captureBaseline } from '../src/features/maintenance/baseline.ts';
import { buildRestoreReport } from '../src/features/maintenance/restore-report.ts';
import { insertStockCell } from '../../../scripts/stock-fixture.ts';

async function owners(db: Awaited<ReturnType<typeof fixture>>['db']) {
  await db.run(
    `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
     VALUES('R2-OWNER-B','第二货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0),
           ('R2-OWNER-C','第三货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
  );
}

function cellOf(baseline: OwnerBaseline, ownerCode: string, product: string) {
  const cell = baseline.inventory.cells.find((row) => row.ownerCode === ownerCode && row.product === product);
  assert.ok(cell, `缺少 ${ownerCode}/${product} 库存行`);
  return cell;
}

test('F20 基线 v3：同仓同品同删除标志不同货主逐格比较，不碰撞且只定位到变化货主', async () => {
  const { db, dispose } = await fixture();
  try {
    await owners(db);
    await db.run("UPDATE stock_aggregate SET packages=1,weight_tonnes='0.2000' WHERE product_code='ACR-032'");
    await insertStockCell(db, {
      warehouseCode: 'DEMO-WH',
      ownerCode: 'R2-OWNER-B',
      productCode: 'ACR-032',
      packages: 2,
      tonnes: '0.9000',
    });
    await insertStockCell(db, {
      warehouseCode: 'DEMO-WH',
      ownerCode: 'R2-OWNER-C',
      productCode: 'ACR-032',
      packages: 3,
      tonnes: '1.5000',
    });

    const baseline = await captureBaseline(db);
    assert.equal(baseline.version, 3);
    const rows = baseline.inventory.cells.filter((row) => row.product === 'ACR-032');
    assert.deepEqual(
      rows.map((row) => [row.ownerCode, row.ownerName, row.packages, row.sourceDelFlag]),
      [
        ['DEMO-SUPPLIER', '合成货主', '1', 0],
        ['R2-OWNER-B', '第二货主', '2', 0],
        ['R2-OWNER-C', '第三货主', '3', 0],
      ],
    );

    // 复现 F20：总包数不变、按旧键排序的最后一行（第三货主）不变，只交换前两家货主的包数。
    // 旧键只按仓+商品+删除标志会让三行互相覆盖，最终看到同一格而漏报；新键必须分别命中。
    const actual = structuredClone(baseline);
    cellOf(actual, 'DEMO-SUPPLIER', 'ACR-032').packages = '2';
    cellOf(actual, 'R2-OWNER-B', 'ACR-032').packages = '1';
    cellOf(actual, 'R2-OWNER-C', 'ACR-032').packages = '3';

    const report = buildRestoreReport(baseline, actual);
    assert.equal(report.outcome, 'mismatch');
    const mismatches = report.items.filter((item) => item.conclusion === 'mismatch');
    assert.deepEqual(
      mismatches.map((item) => [item.label, item.expected, item.actual, item.difference]),
      [
        ['仓库 DEMO-WH / 货主 合成货主 / 商品 ACR-032 / 有效记录包数', '1', '2', '差额 +1'],
        ['仓库 DEMO-WH / 货主 第二货主 / 商品 ACR-032 / 有效记录包数', '2', '1', '差额 -1'],
      ],
    );
    assert.ok(mismatches.every((item) => !item.label.includes('DEMO-SUPPLIER') && !item.label.includes('R2-OWNER')));
  assert.equal(
    report.items.find((item) => item.label === '按包数和吨数登记的包数合计（含已删除记录，不含按件重登记）')?.conclusion,
    'passed',
  );
  } finally {
    await dispose();
  }
});

test('F20 基线 v3：按件重登记的件数/重量按货主×商品独立核对并单独列项', async () => {
  const { db, dispose } = await fixture();
  try {
    await owners(db);
    await db.run(
      `INSERT INTO master_products(code,owner_code,name,model,active,created_at,updated_at)
       VALUES('R2-P-B','R2-OWNER-B','第二货主件重商品','R2-M',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)),
             ('R2-P-C','R2-OWNER-C','第三货主件重商品','R2-M',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    );
    const bucket = (ownerCode: string, productCode: string, weightGrams: number, pieces: number) =>
      db.run(
        `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,piece_weight_grams,pieces,is_shadow,created_at,updated_at)
         SELECT 'DEMO-WH',?,id,?,?,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3) FROM master_products WHERE code=?`,
        [ownerCode, weightGrams, pieces, productCode],
      );
    await bucket('DEMO-SUPPLIER', 'ACR-032', 302500, 2);
    await bucket('DEMO-SUPPLIER', 'ACR-032', 250000, 1);
    await bucket('R2-OWNER-B', 'R2-P-B', 100000, 4);
    await bucket('R2-OWNER-C', 'R2-P-C', 200000, 2);

    const baseline = await captureBaseline(db);
    assert.deepEqual(
      baseline.inventory.bucketCells.map((row) => [row.ownerCode, row.product, row.pieces, row.weightGrams]),
      [
        ['DEMO-SUPPLIER', 'ACR-032', 3, 855000],
        ['R2-OWNER-B', 'R2-P-B', 4, 400000],
        ['R2-OWNER-C', 'R2-P-C', 2, 400000],
      ],
    );
    assert.deepEqual(baseline.inventory.buckets, { rows: 4, pieces: 9, weightGrams: 1655000 });

    const actual = structuredClone(baseline);
    const b = actual.inventory.bucketCells.find((row) => row.ownerCode === 'R2-OWNER-B')!;
    b.weightGrams = 500000; // 件数不变、重量变化：必须单列重量差异，不能拿总账抵消。
    const report = buildRestoreReport(baseline, actual);
    assert.equal(report.outcome, 'mismatch');
    const mismatches = report.items.filter((item) => item.conclusion === 'mismatch');
    assert.deepEqual(
      mismatches.map((item) => [item.label, item.expected, item.actual, item.difference]),
      [['仓库 DEMO-WH / 货主 第二货主 / 商品 R2-P-B / 按件重登记重量（吨）', '0.4000', '0.5000', '差额 +0.1000']],
    );
    const pieces = report.items.find(
      (item) => item.label === '仓库 DEMO-WH / 货主 第二货主 / 商品 R2-P-B / 按件重登记件数',
    );
    assert.equal(pieces?.expected, '4');
    assert.equal(pieces?.actual, '4');
    assert.equal(pieces?.conclusion, 'passed');
    assert.ok(report.items.every((item) => !item.label.includes('实桶')));
  } finally {
    await dispose();
  }
});

test('F20 旧 v1/v2 基线保留解析但库存明细标未核验，整表内容指纹仍能兜底判失配', async () => {
  const { db, dispose } = await fixture();
  try {
    await owners(db);
    const baseline = await captureBaseline(db);
    const v2 = backupBaselineSchema.parse({ ...baseline, version: 2 });
    const v1 = backupBaselineSchema.parse({ ...baseline, version: 1 });
    assert.equal(v2.version, 2);
    assert.equal(v1.version, 1);

    for (const legacy of [v1, v2]) {
      const report = buildRestoreReport(legacy, baseline);
      assert.equal(report.outcome, 'limited');
      const unverified = report.items.filter((item) => item.conclusion === 'unverified');
      assert.equal(unverified.length, 1);
      assert.equal(unverified[0]?.label, '库存逐货主及按件重登记明细');
      assert.match(unverified[0]?.difference ?? '', /旧备份未记录.*货主.*按件重登记明细/);
      // 旧基线仍不能对按货主逐格结果误报通过。
      assert.equal(
        report.items.some((item) => item.conclusion === 'mismatch'),
        false,
      );
    }

    const fingerprintChanged = structuredClone(baseline);
    fingerprintChanged.tables[0] = { ...fingerprintChanged.tables[0]!, content: 'e'.repeat(64) };
    const report = buildRestoreReport(v2, fingerprintChanged);
    assert.equal(report.outcome, 'mismatch');
    assert.ok(report.items.some((item) => item.label === '数据表 1内容' && item.conclusion === 'mismatch'));
    assert.equal(report.items.find((item) => item.label === '库存逐货主及按件重登记明细')?.conclusion, 'unverified');
  } finally {
    await dispose();
  }
});

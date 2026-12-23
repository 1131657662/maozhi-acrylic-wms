import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backupBaselineSchema } from '@wms/contracts';
import { fixture } from './fixture.ts';
import { captureBaseline } from '../src/features/maintenance/baseline.ts';
import { buildRestoreReport } from '../src/features/maintenance/restore-report.ts';
import { insertStockCell } from '../../../scripts/stock-fixture.ts';

test('F03 同仓同品两条物理行换序无差异，改动只定位到对应行；旧基线不猜归属', async () => {
  const { db, dispose } = await fixture();
  try {
    await db.run("UPDATE stock_aggregate SET packages=1 WHERE product_code='ACR-032'");
    await insertStockCell(db, {
      warehouseCode: 'DEMO-WH',
      productCode: 'ACR-032',
      packages: 2,
      tonnes: 0.4,
      sourceDelFlag: 1,
    });
    const baseline = await captureBaseline(db);
    assert.deepEqual(
      baseline.inventory.cells.map((row) => [row.sourceDelFlag, row.packages]),
      [
        [0, '1'],
        [1, '2'],
      ],
    );
    const reordered = structuredClone(baseline);
    reordered.inventory.cells.reverse();
    const same = buildRestoreReport(baseline, reordered);
    assert.equal(same.outcome, 'passed');
    assert.deepEqual(
      same.items
        .filter((item) => item.label.startsWith('仓库') && item.label.endsWith('包数'))
        .map((item) => item.actual),
      ['1', '2'],
    );
    const legacy = backupBaselineSchema.parse({ ...baseline, version: 1 });
    const limited = buildRestoreReport(legacy, reordered);
    assert.equal(limited.outcome, 'limited');
    assert.equal(limited.items.filter((item) => item.conclusion === 'unverified').length, 1);
    reordered.inventory.cells[0]!.packages = '3';
    const different = buildRestoreReport(baseline, reordered);
    assert.deepEqual(
      different.items.filter((item) => item.conclusion === 'mismatch').map((item) => [item.label, item.difference]),
      [['仓库 DEMO-WH / 货主 合成货主 / 商品 ACR-032 / 已删除记录包数', '差额 +1']],
    );
    // v1/v2 没有货主维度：旧基线不能对库存明细断言通过或定位单格差异，只能标未核验；
    // 真正失配由整表 content 指纹兜底。
    assert.equal(buildRestoreReport(legacy, reordered).outcome, 'limited');
    const fingerprintChanged = structuredClone(reordered);
    fingerprintChanged.tables[0] = { ...fingerprintChanged.tables[0]!, content: 'f'.repeat(64) };
    assert.equal(buildRestoreReport(legacy, fingerprintChanged).outcome, 'mismatch');
  } finally {
    await dispose();
  }
});

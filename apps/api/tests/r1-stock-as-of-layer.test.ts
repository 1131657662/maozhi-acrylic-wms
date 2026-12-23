import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { shanghaiToday, stockAsOfModelOptionsQuerySchema } from '@wms/contracts';
import { numberingFixture, newReceipt } from './numbering-fixture.ts';
import { readStockAsOf } from '../src/features/stock/as-of.ts';
import { exportStockAsOf, previewStockAsOf } from '../src/features/stock/as-of-export.ts';
import { readStockAsOfModelOptions } from '../src/features/stock/as-of-models.ts';
import type { Database } from '../src/db/mysql.ts';

// R1-F03（U-02 自动重算方案）：关账快照仅保存合并值，不得当聚合层/实桶层使用；
// 全部层 auto/close 用快照、recalc 按流水；单层 auto 必按流水重算并标 layer_scope；显式 close+单层 422 且给切换入口。

const AGG = { packages: 2, weightGrams: 605_000 };
const BKT = { packages: 1, weightGrams: 302_500 };
const BOTH = { packages: 3, weightGrams: 907_500 };

function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}
async function seedCloseSnapshot(db: Database, period: string) {
  await db.run(
    `INSERT INTO accounting_periods(period,status,closed_at,closed_by,version,created_at,updated_at)
     VALUES(?,?,UTC_TIMESTAMP(3),?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [period, 'closed', 'tester'],
  );
  const snapshotId = randomUUID();
  await db.run(
    `INSERT INTO accounting_period_snapshots(id,period,snapshot_version,snapshot_at,closed_at,closed_by,
      line_count,total_packages,total_weight_tonnes) VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),?,?,?,?)`,
    [snapshotId, period, 'tester', 1, BOTH.packages, '0.9075'],
  );
  await db.run(
    `INSERT INTO accounting_period_snapshot_lines(snapshot_id,warehouse_code,owner_code,product_code,packages,weight_tonnes)
     VALUES(?,?,?,?,?,?)`,
    [snapshotId, 'DEMO-WH', 'DEMO-SUPPLIER', 'ACR-032', BOTH.packages, '0.9075'],
  );
  return snapshotId;
}

test('R1-F03 三来源×三层：全部层用合并快照、单层 auto 按流水重算标注、显式 close+单层 422、预览/导出同源', async () => {
  const c = await numberingFixture();
  try {
    const today = shanghaiToday();
    const previousEnd = shiftDay(`${today.slice(0, 7)}-01`, -1);
    const period = previousEnd.slice(0, 7);
    const post = (path: string, input: object) =>
      c.web.post(`/api/v1${path}`).set('origin', 'http://127.0.0.1:5173').set('idempotency-key', randomUUID()).send(input);
    // 聚合层流水：2 包 / 0.6050 吨；实桶层流水：1 件 / 302500 克；两笔均在 previousEnd 确认入账。
    const aggregateReceipt = (
      await post('/inbound', {
        ...newReceipt(),
        businessDate: previousEnd,
        lines: [{ productCode: 'ACR-032', packages: AGG.packages, weightGrams: AGG.weightGrams }],
      }).expect(200)
    ).body.data as { id: string };
    await post(`/inbound/${aggregateReceipt.id}/confirm`, {}).expect(200);
    const bucketReceipt = (
      await post('/inbound', {
        ...newReceipt(),
        businessDate: previousEnd,
        lines: [
          {
            productCode: 'ACR-032',
            packages: BKT.packages,
            weightGrams: BKT.weightGrams,
            measureMode: 'piece_weight',
            pieceWeightsGrams: [302_500],
          },
        ],
      }).expect(200)
    ).body.data as { id: string };
    await post(`/inbound/${bucketReceipt.id}/confirm`, {}).expect(200);
    await seedCloseSnapshot(c.db, period);

    // 1/2：全部层 auto/close → 关账合并快照 v1。
    for (const basis of ['auto', 'close'] as const) {
      const data = await readStockAsOf(c.db, { date: previousEnd, basis });
      assert.equal(data.basis, 'close_snapshot');
      assert.equal(data.basisReason, 'snapshot');
      assert.equal(data.isCloseOriginal, true);
      assert.equal(data.closeVersion, 1);
      assert.deepEqual(
        [data.totals.packages, data.totals.weightGrams, data.rows.length],
        [BOTH.packages, BOTH.weightGrams, 1],
      );
    }
    // 3：全部层 recalc → 按流水重算（两层合计仍 3/0.9075），标人工重算。
    const allRecalc = await readStockAsOf(c.db, { date: previousEnd, basis: 'recalc' });
    assert.equal(allRecalc.basis, 'recalc');
    assert.equal(allRecalc.basisReason, 'manual_recalc');
    assert.equal(allRecalc.isCloseOriginal, false);
    assert.equal(allRecalc.closeVersion, null);
    assert.deepEqual([allRecalc.totals.packages, allRecalc.totals.weightGrams], [BOTH.packages, BOTH.weightGrams]);

    // 4/5：单层 auto（有快照）→ 绝不用合并快照，按分层流水重算并标 layer_scope。
    for (const [layer, expected] of [
      ['aggregate', AGG],
      ['bucket', BKT],
    ] as const) {
      const data = await readStockAsOf(c.db, { date: previousEnd, layer, basis: 'auto' });
      assert.equal(data.basis, 'recalc');
      assert.equal(data.basisReason, 'layer_scope');
      assert.equal(data.isCloseOriginal, false);
      assert.equal(data.closeVersion, null);
      assert.equal(data.recomputeAvailable, true);
      assert.equal(data.rows.length, 1);
      assert.equal(data.totals.packages, expected.packages);
      assert.equal(data.totals.weightGrams, expected.weightGrams);
      assert.match(data.range, /按单一计量方式重算/);
      // 6/7：单层 recalc（人工）→ 同数据但原因/令牌不同（basisReason 进版本令牌）。
      const manual = await readStockAsOf(c.db, { date: previousEnd, layer, basis: 'recalc' });
      assert.equal(manual.basis, 'recalc');
      assert.equal(manual.basisReason, 'manual_recalc');
      assert.deepEqual([manual.totals.packages, manual.totals.weightGrams], [expected.packages, expected.weightGrams]);
      assert.notEqual(manual.versionToken, data.versionToken, 'basisReason 不同必须换版本令牌');
    }

    // 8/9：显式关账 + 单层 → 422 明确原因/可切换动作，零数据（绝不当 0 或合并数返回）。
    for (const layer of ['aggregate', 'bucket'] as const) {
      await assert.rejects(
        readStockAsOf(c.db, { date: previousEnd, layer, basis: 'close' }),
        (error: Error & { code?: string; status?: number; data?: Record<string, unknown> }) => {
          assert.equal(error.code, 'STOCK_AS_OF_CLOSE_LAYER_UNSUPPORTED');
          assert.equal(error.status, 422);
          assert.match(error.message, /关账记录/);
          assert.match(error.message, /按流水重算/);
          assert.match(error.message, /全部库存/);
          assert.equal(error.data?.reason, 'close_layer_unsupported');
          assert.equal(error.data?.layer, layer);
          assert.equal(error.data?.basis, 'close');
          assert.deepEqual(error.data?.actions, ['basis:recalc', 'layer:all']);
          assert.equal('rows' in (error.data ?? {}), false);
          return true;
        },
      );
    }
    // 无快照时显式 close 仍报无可用快照（无论层）。
    await assert.rejects(readStockAsOf(c.db, { date: today, layer: 'bucket', basis: 'close' }), /没有可用的关账记录/);
    await assert.rejects(readStockAsOf(c.db, { date: today, basis: 'close' }), /没有可用的关账记录/);

    // 11：非月末无快照：全部层 auto → recalc/no_snapshot；单层 auto → recalc/layer_scope。
    const allNoSnapshot = await readStockAsOf(c.db, { date: today, basis: 'auto' });
    assert.equal(allNoSnapshot.basis, 'recalc');
    assert.equal(allNoSnapshot.basisReason, 'no_snapshot');
    assert.equal(allNoSnapshot.recomputeAvailable, false);
    assert.deepEqual([allNoSnapshot.totals.packages, allNoSnapshot.totals.weightGrams], [BOTH.packages, BOTH.weightGrams]);
    const bucketNoSnapshot = await readStockAsOf(c.db, { date: today, layer: 'bucket', basis: 'auto' });
    assert.equal(bucketNoSnapshot.basis, 'recalc');
    assert.equal(bucketNoSnapshot.basisReason, 'layer_scope');
    assert.deepEqual([bucketNoSnapshot.totals.packages, bucketNoSnapshot.totals.weightGrams], [BKT.packages, BKT.weightGrams]);
    // 13：单层 auto 无流水 → 0 行但明确按流水重算（不伪装关账/零库存），范围带单层说明。
    const emptyBucket = await readStockAsOf(c.db, { date: '2026-01-15', layer: 'bucket', basis: 'auto' });
    assert.equal(emptyBucket.basis, 'recalc');
    assert.equal(emptyBucket.basisReason, 'layer_scope');
    assert.equal(emptyBucket.rows.length, 0);
    assert.equal(emptyBucket.totals.packages, 0);
      assert.match(emptyBucket.range, /按单一计量方式重算/);

    // 15：预览/导出与查询同源同口径；预览与文件中都带「单层按流水重算」说明，旧令牌 409。
    for (const [layer, expected] of [
      ['aggregate', AGG],
      ['bucket', BKT],
    ] as const) {
      const query = { date: previousEnd, layer, basis: 'auto' as const };
      const data = await readStockAsOf(c.db, query);
      const preview = await previewStockAsOf(c.db, query);
      assert.equal(preview.basis, 'recalc');
      assert.equal(preview.basisReason, 'layer_scope');
      assert.equal(preview.versionToken, data.versionToken);
      assert.equal(preview.range, data.range);
      assert.equal(preview.rowCount, data.rows.length);
      assert.match(preview.range, /按单一计量方式重算/);
      // 导出文件：同一数据源与口径标注（对账三表说明/表头含单层重算与非关账原件）。
      const file = await exportStockAsOf(c.db, { ...query, format: 'xlsx', versionToken: data.versionToken });
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(Uint8Array.from(file.buffer).buffer);
      const texts: string[] = [];
      for (const sheet of book.worksheets) sheet.eachRow((row) => row.eachCell((cell) => texts.push(String(cell.text ?? ''))));
      const raw = texts.join('\n');
      assert.match(raw, /按单一计量方式重算/);
      assert.match(raw, /关账记录仅保存合并库存|非关账原件/);
      const agg = await c.db.get('SELECT packages FROM accounting_period_snapshot_lines LIMIT 1');
      assert.equal(Number(agg?.packages), BOTH.packages, '关账快照仍只保存合并值，未新增分层快照列/表');
      // 单层 close 经 HTTP 也返回 422 合同错误码而非 500。
      const res = await c.web
        .get('/api/v1/stock/as-of')
        .query({ date: previousEnd, layer, basis: 'close' })
        .expect(422);
      assert.equal(res.body.code, 'STOCK_AS_OF_CLOSE_LAYER_UNSUPPORTED');
      const unused = expected;
      assert.ok(unused);
    }

    // 型号候选同口径：单层 auto 返回 basisReason=layer_scope；单层 close 422。
    const models = await readStockAsOfModelOptions(
      c.db,
      stockAsOfModelOptionsQuerySchema.parse({ date: previousEnd, layer: 'bucket', basis: 'auto' }),
    );
    assert.equal(models.basis, 'recalc');
    assert.equal(models.basisReason, 'layer_scope');
    await assert.rejects(
      readStockAsOfModelOptions(
        c.db,
        stockAsOfModelOptionsQuerySchema.parse({ date: previousEnd, layer: 'bucket', basis: 'close' }),
      ),
      (error: Error & { code?: string }) => {
        assert.equal(error.code, 'STOCK_AS_OF_CLOSE_LAYER_UNSUPPORTED');
        return true;
      },
    );
  } finally {
    await c.dispose();
  }
});

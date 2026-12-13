import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, actor } from './fixture.ts';
import { createStocktake } from '../src/features/stocktake/create.ts';
import { saveReading } from '../src/features/stocktake/save-reading.ts';
import { stocktakePreview } from '../src/features/stocktake/preview.ts';
import { getStocktake, stocktakeLines } from '../src/features/stocktake/read-model.ts';
import { publicStocktakeLines } from '../src/features/stocktake/public-read.ts';
import { postStocktake } from '../src/features/stocktake/post.ts';
import { stocktakeQuerySchema } from '@wms/contracts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { newReceipt } from './numbering-fixture.ts';
import { businessFingerprint } from './lifecycle-fixture.ts';
import { insertStockRows } from '../../../scripts/stock-fixture.ts';
import { postCommand } from './stocktake-fixture.ts';

async function addStockedProducts(
  db: Awaited<ReturnType<typeof fixture>>['db'],
  codes: string[],
  warehouseCode = 'DEMO-WH',
) {
  const owner = String((await db.get("SELECT code FROM master_owners WHERE is_default=1"))?.code);
  for (const code of codes)
    await db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,
        source_del_flag,inventory_eligible)
       VALUES(?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
      [code, randomUUID(), owner, code],
    );
  await insertStockRows(
    db,
    codes.map((code) => ({ warehouseCode, productCode: code, packages: 1, tonnes: '0.3025' })),
  );
}

test('B3a 快照不可变、未录不等于零、并发开始只占一个窗口', async () => {
  const { db, dispose } = await fixture();
  try {
    const races = await Promise.allSettled(
      Array.from({ length: 20 }, () => createStocktake(db, { warehouseCode: 'DEMO-WH' }, randomUUID(), actor)),
    );
    const winners = races.filter((r) => r.status === 'fulfilled');
    assert.equal(winners.length, 1);
    const take = winners[0]!.value;
    const lines = await stocktakeLines(db, take.id, stocktakeQuerySchema.parse({}));
    assert.equal(lines.items[0]!.actual, null);
    assert.equal(take.snapshotPackages, 6);
    await assert.rejects(
      db.run('UPDATE stocktake_snapshots SET packages=0 WHERE stocktake_id=?', [take.id]),
      /immutable/,
    );
    await assert.rejects(db.run('DELETE FROM stocktake_snapshots WHERE stocktake_id=?', [take.id]), /immutable/);
    const command = {
      id: take.id,
      productCode: 'ACR-032',
      input: { expectedRevision: 0, actual: { packages: 5, weightGrams: 1523100 } },
      key: randomUUID(),
      actor,
    };
    const result = await saveReading(db, command);
    assert.deepEqual(await saveReading(db, command), result);
    assert.equal(result.packagesDelta, -1);
    assert.equal(result.weightDeltaGrams, -276900);
    const preview = await stocktakePreview(db, take.id);
    assert.equal(preview.stocktake.snapshotHash, take.snapshotHash);
    assert.equal(preview.stocktake.revision, 1);
    console.log(
      'B3A_CAPTURE start_concurrent=20 winners=1 immutable=true unrecorded_is_null=true reading_replay=once snapshot_unchanged=true',
    );
  } finally {
    await dispose();
  }
});
test('B3a 未入账预览绑定单据，暂停确认409且失败不写库', async () => {
  const { db, dispose } = await fixture();
  try {
    const take = await createStocktake(db, { warehouseCode: 'DEMO-WH' }, randomUUID(), actor);
    const first = await stocktakePreview(db, take.id);
    const receipt = await createInbound(db, newReceipt(), randomUUID(), actor);
    const second = await stocktakePreview(db, take.id);
    assert.notEqual(first.token, second.token);
    assert.deepEqual(
      second.unposted.map((r) => [r.number, r.packages, r.weightGrams]),
      [[receipt.receiptNo, receipt.packages, receipt.weightGrams]],
    );
    const before = await businessFingerprint(db);
    await assert.rejects(
      confirmInbound(db, receipt.id, randomUUID(), actor),
      (e) => e instanceof Error && e.message.includes(take.number),
    );
    assert.deepEqual(await businessFingerprint(db), before);
    console.log('B3A_UNPOSTED preview_changed=true unposted_count=1 paused_confirm=409 database_unchanged=true');
  } finally {
    await dispose();
  }
});

test('P17-S3 盘点明细未盘/差异在分页前过滤，整单统计与回写范围不变', async () => {
  const { db, dispose } = await fixture();
  try {
    await addStockedProducts(db, ['P17-CAP-A', 'P17-CAP-B', 'P17-CAP-C']);
    const take = await createStocktake(db, { warehouseCode: 'DEMO-WH' }, randomUUID(), actor);
    assert.equal(take.lineCount, 4);
    assert.equal(take.unrecordedCount, 4);
    await saveReading(db, {
      id: take.id,
      productCode: 'ACR-032',
      input: { expectedRevision: 0, actual: { packages: 5, weightGrams: 1523100 } },
      key: randomUUID(),
      actor,
    });
    await saveReading(db, {
      id: take.id,
      productCode: 'P17-CAP-A',
      input: { expectedRevision: 0, actual: { packages: 1, weightGrams: 302500 } },
      key: randomUUID(),
      actor,
    });
    const all = await stocktakeLines(db, take.id, stocktakeQuerySchema.parse({}));
    assert.equal(all.items.length, 4);
    assert.equal(all.filteredTotal, 4);
    const unrecorded = await stocktakeLines(
      db,
      take.id,
      stocktakeQuerySchema.parse({ filter: 'unrecorded', pageSize: 1 }),
    );
    assert.equal(unrecorded.filteredTotal, 2);
    assert.equal(unrecorded.total, 2);
    assert.equal(unrecorded.items.length, 1);
    assert.deepEqual(
      unrecorded.items.map((line) => line.productCode),
      ['P17-CAP-B'],
    );
    const unrecordedPage2 = await stocktakeLines(
      db,
      take.id,
      stocktakeQuerySchema.parse({ filter: 'unrecorded', pageSize: 1, page: 2 }),
    );
    assert.deepEqual(
      unrecordedPage2.items.map((line) => line.productCode),
      ['P17-CAP-C'],
    );
    const changed = await stocktakeLines(db, take.id, stocktakeQuerySchema.parse({ filter: 'changed' }));
    assert.equal(changed.filteredTotal, 1);
    assert.deepEqual(
      changed.items.map((line) => [line.productCode, line.packagesDelta, line.weightDeltaGrams]),
      [['ACR-032', -1, -276900]],
    );
    const header = await getStocktake(db, take.id);
    assert.equal(header.lineCount, 4);
    assert.equal(header.recordedCount, 2);
    assert.equal(header.changedCount, 1);
    assert.equal(header.unrecordedCount, 2, '筛选不改变整单统计');

    // 保存剩余两行后，回写只按整单校验且只写差异行（1 行）。
    await saveReading(db, {
      id: take.id,
      productCode: 'P17-CAP-B',
      input: { expectedRevision: 0, actual: { packages: 1, weightGrams: 302500 } },
      key: randomUUID(),
      actor,
    });
    await saveReading(db, {
      id: take.id,
      productCode: 'P17-CAP-C',
      input: { expectedRevision: 0, actual: { packages: 1, weightGrams: 302500 } },
      key: randomUUID(),
      actor,
    });
    const preview = await stocktakePreview(db, take.id);
    assert.equal(preview.stocktake.lineCount, 4);
    assert.equal(preview.stocktake.changedCount, 1);
    assert.deepEqual(preview.blockers, []);
    const posted = await postStocktake(db, postCommand(preview));
    assert.equal(posted.status, 'completed');
    const journals = await db.all(
      `SELECT j.product_code,j.packages_delta FROM stock_journal j
       JOIN inventory_operations o ON o.id=j.operation_id
       WHERE o.operation_type='stocktake.post' AND o.target_id=? ORDER BY j.product_code`,
      [take.id],
    );
    assert.deepEqual(
      journals.map((row) => [row.product_code, Number(row.packages_delta)]),
      [['ACR-032', -1]],
    );
    console.log(
      'P17_S3 filter:all=4 unrecorded=2 changed=1 whole_stats=4/2/2/1 filtered_total=2 post_rows=1',
    );
  } finally {
    await dispose();
  }
});

test('P17-S3 盲盘未揭示拒绝差异筛选且不泄露账面，未盘筛选可用', async () => {
  const { db, dispose } = await fixture();
  try {
    const take = await createStocktake(db, { warehouseCode: 'DEMO-WH', mode: 'blind' }, randomUUID(), actor);
    await assert.rejects(
      publicStocktakeLines(db, take.id, stocktakeQuerySchema.parse({ filter: 'changed' })),
      (error: { code?: string; status?: number; message?: string }) =>
        error.code === 'STOCKTAKE_BLIND_FILTER_UNSUPPORTED' && error.status === 409 && /盲盘未揭示/.test(String(error.message)),
    );
    const unrecorded = await publicStocktakeLines(
      db,
      take.id,
      stocktakeQuerySchema.parse({ filter: 'unrecorded' }),
    );
    assert.equal(unrecorded.filteredTotal, 1);
    assert.equal(unrecorded.items[0]?.visibility, 'hidden');
    assert.equal('snapshot' in (unrecorded.items[0] ?? {}), false);
    console.log('P17_S3_BLIND changed_filter=409 no_book=true unrecorded_filter=ok');
  } finally {
    await dispose();
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { actor, fixture } from './fixture.ts';
import { reportMonthlySchema, reportDetailsSchema, shanghaiToday } from '@wms/contracts';
import { newReceipt, numberingFixture } from './numbering-fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createCorrection } from '../src/features/corrections/create.ts';
import { getInbound } from '../src/features/inbound/repository.ts';
import { commandFor, businessFingerprint } from './lifecycle-fixture.ts';
import { executeLifecycle } from '../src/features/document-lifecycle/execute.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';

for (const second of [3, 5])
  test('同商品两行逐笔入账、更正第二行及整单撤销：3 + ' + second, async () => {
    const { db, web, dispose } = await numberingFixture();
    try {
      await db.run('UPDATE stock SET packages=0,weight_tonnes=0');
      const lines = [3, second].map((packages) => ({
        productCode: 'ACR-032',
        packages,
        weightGrams: packages * 100000,
      }));
      const receipt = await createInbound(db, { ...newReceipt(), deliveryNo: '样本-031', lines }, randomUUID(), actor);
      assert.equal(receipt.deliveryNo, '样本-031');
      const target = { kind: 'inbound' as const, id: receipt.id };
      const posted = await confirmInbound(db, receipt.id, randomUUID(), actor);
      const rows = await db.all(
        'SELECT source_line_id,packages_before,packages_after FROM stock_journal WHERE operation_id=? ORDER BY id',
        [posted.confirmationOperationId!],
      );
      assert.deepEqual(rows, [
        { source_line_id: receipt.lines[0]!.id, packages_before: 0, packages_after: 3 },
        { source_line_id: receipt.lines[1]!.id, packages_before: 3, packages_after: 3 + second },
      ]);
      assert.equal((await db.get('SELECT packages FROM stock'))?.packages, 3 + second);
      const period = { fromDay: shanghaiToday(), toDay: shanghaiToday(), source: 'erp-product', product: 'ACR-032' };
      const monthly = async () =>
        reportMonthlySchema.parse((await web.get('/api/v1/web/reports/monthly').query(period).expect(200)).body.data)
          .items[0]!;
      const month = await monthly();
      assert.equal(month.inboundPackages, 3 + second);
      assert.equal(month.inboundGrams, (3 + second) * 100000);
      const details = reportDetailsSchema.parse(
        (await web.get('/api/v1/web/reports/details').query(period).expect(200)).body.data,
      );
      assert.equal(details.items.filter((item) => item.operationType === 'inbound.confirm').length, 2);
      await createCorrection(db, {
        ...target,
        key: randomUUID(),
        actor,
        input: {
          expectedCorrectionRevision: 0,
          previousCorrectionId: null,
          reason: '仅改第二行',
          lines: [{ originalLineId: receipt.lines[1]!.id, packages: second + 1, weightGrams: second * 100000 }],
        },
      });
      assert.deepEqual(
        (await getInbound(db, receipt.id)).corrections?.lines.map((line) => line.effective.packages),
        [3, second + 1],
      );
      assert.equal((await db.get('SELECT packages FROM stock'))?.packages, 4 + second);
      await executeLifecycle(db, await commandFor(db, target));
      assert.deepEqual(await db.get('SELECT packages,weight_tonnes FROM stock'), {
        packages: 0,
        weight_tonnes: '0.0000',
      });
      const reversed = await monthly();
      assert.equal(reversed.inboundPackages, 0);
      assert.equal(reversed.correctionPackages, 0);
      await assert.rejects(migrateDown(db), /拒绝回退/);
    } finally {
      await dispose();
    }
  });

test('同商品第二行超限，整笔确认、审计及第一条流水回滚', async () => {
  const { db, dispose } = await fixture();
  try {
    const line = newReceipt().lines[0]!;
    const receipt = await createInbound(
      db,
      { ...newReceipt(), lines: [line, { ...line, weightGrams: 99_999_999_999_900 }] },
      randomUUID(),
      actor,
    );
    const before = await businessFingerprint(db);
    await assert.rejects(confirmInbound(db, receipt.id, randomUUID(), actor), { code: 'STOCK_OVERFLOW' });
    assert.deepEqual(await businessFingerprint(db), before);
  } finally {
    await dispose();
  }
});

for (const evidence of ['重复明细', '随货单号', '行级流水'] as const)
  test('031 单独存在' + evidence + '即拒绝回退且保留全部结构', async () => {
    const { db, dispose } = await fixture();
    try {
      await migrateDown(db);
      assert.equal(await db.get("SHOW COLUMNS FROM inbound_receipts LIKE 'delivery_no'"), undefined);
      assert.equal(await db.get("SHOW COLUMNS FROM stock_journal LIKE 'source_line_id'"), undefined);
      await migrateUp(db);
      const input = newReceipt();
      const receipt = await createInbound(
        db,
        {
          ...input,
          lines: evidence === '重复明细' ? [...input.lines, ...input.lines] : input.lines,
          deliveryNo: evidence === '随货单号' ? '独立证据' : undefined,
        },
        randomUUID(),
        actor,
      );
      if (evidence === '行级流水') await confirmInbound(db, receipt.id, randomUUID(), actor);
      const before = await businessFingerprint(db);
      await assert.rejects(migrateDown(db), /拒绝回退/);
      assert.deepEqual(await businessFingerprint(db), before);
      assert.ok(await db.get("SHOW INDEX FROM inbound_lines WHERE Key_name='inbound_receipt_product_idx'"));
      assert.ok(await db.get("SHOW COLUMNS FROM inbound_receipts LIKE 'delivery_no'"));
      assert.ok(await db.get("SHOW COLUMNS FROM stock_journal LIKE 'source_line_id'"));
    } finally {
      await dispose();
    }
  });

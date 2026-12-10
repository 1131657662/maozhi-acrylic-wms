import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { actor, fixture } from './fixture.ts';
import { reportStockSummarySchema, reportDetailsSchema, shanghaiToday } from '@wms/contracts';
import { newReceipt, numberingFixture } from './numbering-fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createCorrection } from '../src/features/corrections/create.ts';
import { getInbound } from '../src/features/inbound/repository.ts';
import { commandFor, businessFingerprint } from './lifecycle-fixture.ts';
import { executeLifecycle } from '../src/features/document-lifecycle/execute.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { rewindTo } from './migration-boundary.ts';

for (const second of [3, 5])
  test('同商品两行逐笔入账、更正第二行及整单撤销：3 + ' + second, async () => {
    const { db, web, dispose } = await numberingFixture();
    try {
      await db.run('UPDATE stock_aggregate SET packages=0,weight_tonnes=0');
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
      assert.equal((await db.get('SELECT packages FROM stock_aggregate'))?.packages, 3 + second);
      const period = { fromDay: shanghaiToday(), toDay: shanghaiToday(), source: 'erp-product', product: 'ACR-032' };
      const monthly = async () =>
        reportStockSummarySchema.parse((await web.get('/api/v1/web/reports/stock-summary').query(period).expect(200)).body.data)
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
      assert.equal((await db.get('SELECT packages FROM stock_aggregate'))?.packages, 4 + second);
      await executeLifecycle(db, await commandFor(db, target));
      assert.deepEqual(await db.get('SELECT packages,weight_tonnes FROM stock_aggregate'), {
        packages: 0,
        weight_tonnes: '0.0000',
      });
      const reversed = await monthly();
      assert.equal(reversed.inboundPackages, 0);
      assert.equal(reversed.correctionPackages, 0);
      // 034/035/033 在 032 之上；先逐个回退才能验证 032 的 down 守卫（迁移后新建入库单缺原货主留证）。
      await rewindTo(db, '032_owner_base');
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
    const { db, dispose } = await fixture('031_inbound_line_evidence');
    try {
      await migrateDown(db);
      assert.equal(await db.get("SHOW COLUMNS FROM inbound_receipts LIKE 'delivery_no'"), undefined);
      assert.equal(await db.get("SHOW COLUMNS FROM stock_journal LIKE 'source_line_id'"), undefined);
      await migrateUp(db, '031_inbound_line_evidence');
      // 032 的 down 不能承载迁移后新建入库单，031 守卫数据改为在 031 结构上直接造。
      const id = `031-${randomUUID()}`;
      await db.run(
        `INSERT INTO inbound_receipts(id,receipt_no,supplier_code,warehouse_code,created_by,created_at,status,posting_state,delivery_no)
        VALUES(?,?,'DEMO-SUPPLIER','DEMO-WH','owner',UTC_TIMESTAMP(3),'pending','pending',?)`,
        [id, `RK-${id}`, evidence === '随货单号' ? '独立证据' : null],
      );
      await db.run(
        `INSERT INTO inbound_lines(id,receipt_id,product_code,packages,weight_tonnes,source_del_flag)
        VALUES(?,?,'ACR-032',1,'0.3025',0)`,
        [`${id}-01`, id],
      );
      if (evidence === '重复明细')
        await db.run(
          `INSERT INTO inbound_lines(id,receipt_id,product_code,packages,weight_tonnes,source_del_flag)
          VALUES(?,?,'ACR-032',2,'0.6050',0)`,
          [`${id}-02`, id],
        );
      if (evidence === '行级流水')
        await db.run(
          `INSERT INTO stock_journal(warehouse_code,product_code,packages_delta,tonnes_delta,created_at,source_line_id)
          VALUES('DEMO-WH','ACR-032',1,'0.3025',UTC_TIMESTAMP(3),?)`,
          [`${id}-01`],
        );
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

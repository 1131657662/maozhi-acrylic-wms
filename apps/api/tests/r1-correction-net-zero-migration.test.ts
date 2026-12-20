import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, actor } from './fixture.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createCorrection } from '../src/features/corrections/create.ts';
import type { Database } from '../src/db/mysql.ts';

// R1-F07 迁移 068_correction_net_zero：放宽 correction_line_nonzero；
// down 守卫在存在零差额更正行时拒绝；无零差额行可 down（恢复旧 CHECK）并再 up。

async function legacyCheckPresent(db: Database) {
  return Boolean(
    await db.get(
      `SELECT 1 AS hit FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE()
       AND TABLE_NAME='document_correction_lines' AND CONSTRAINT_NAME='correction_line_nonzero' AND CONSTRAINT_TYPE='CHECK'`,
    ),
  );
}

test('R1-F07 迁移 068：存在零差额逐桶证据时 down 拒绝；无零差额行时 down 恢复旧 CHECK 并再 up 幂等', async () => {
  const a = await fixture('067_outbound_line_closure_revisions');
  try {
    assert.equal(await legacyCheckPresent(a.db), true);
    await migrateUp(a.db);
    assert.equal((await a.db.get("SELECT state FROM schema_migrations WHERE id='068_correction_net_zero'"))?.state, 'applied');
    assert.equal(await legacyCheckPresent(a.db), false);
    const receipt = await createInbound(
      a.db,
      {
        receiptNo: 'IN-R1F07-MIG068',
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        businessDate: '2026-11-18',
        lines: [
          {
            productCode: 'ACR-032',
            packages: 6,
            weightGrams: 1_800_000,
            measureMode: 'piece_weight',
            pieceWeightsGrams: [299000, 299000, 300000, 300000, 301000, 301000],
          },
        ],
      },
      randomUUID(),
      actor,
    );
    await confirmInbound(a.db, receipt.id, randomUUID(), actor);
    const line = (await a.db.get('SELECT id FROM inbound_lines WHERE receipt_id=? ORDER BY id LIMIT 1', [receipt.id]))!;
    const record = await createCorrection(a.db, {
      kind: 'inbound',
      id: receipt.id,
      key: randomUUID(),
      actor,
      input: {
        expectedCorrectionRevision: 0,
        previousCorrectionId: null,
        reason: '068 放宽后净零逐桶更正',
        lines: [
          {
            originalLineId: String(line.id),
            packages: 6,
            weightGrams: 1_800_000,
            buckets: [
              { batchId: null, grade: null, pieceWeightGrams: 299000, pieces: 1 },
              { batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 4 },
              { batchId: null, grade: null, pieceWeightGrams: 301000, pieces: 1 },
            ],
          },
        ],
      },
    });
    const row = await a.db.get('SELECT packages_delta AS pd,tonnes_delta AS td FROM document_correction_lines WHERE correction_id=?', [record.id]);
    assert.deepEqual([Number(row?.pd), String(row?.td)], [0, '0.0000']);
    // 有零差额证据 → down 拒绝，约束保持放宽状态、行/证据保留。
    await assert.rejects(migrateDown(a.db), /拒绝回退：单据更正行已有零差额逐桶证据/);
    assert.equal((await a.db.get("SELECT state FROM schema_migrations WHERE id='068_correction_net_zero'"))?.state, 'applied');
    assert.equal(await legacyCheckPresent(a.db), false);
    assert.equal(Number((await a.db.get('SELECT COUNT(*) AS n FROM document_correction_lines WHERE correction_id=?', [record.id]))?.n), 1);
  } finally {
    await a.dispose();
  }

  const b = await fixture('067_outbound_line_closure_revisions');
  try {
    await migrateUp(b.db); // 仅 068
    assert.equal(await legacyCheckPresent(b.db), false);
    // 无零差额行 → down 成功恢复旧 CHECK；再 up 再次放宽且幂等。
    await migrateDown(b.db);
    assert.equal(await legacyCheckPresent(b.db), true);
    assert.equal(await b.db.get("SELECT id FROM schema_migrations WHERE id='068_correction_net_zero'"), undefined);
    await migrateUp(b.db);
    assert.equal(await legacyCheckPresent(b.db), false);
    assert.equal((await b.db.get("SELECT state FROM schema_migrations WHERE id='068_correction_net_zero'"))?.state, 'applied');
    await migrateUp(b.db);
    assert.equal(Number((await b.db.get("SELECT COUNT(*) AS n FROM schema_migrations WHERE id='068_correction_net_zero'"))?.n), 1);
  } finally {
    await b.dispose();
  }
});

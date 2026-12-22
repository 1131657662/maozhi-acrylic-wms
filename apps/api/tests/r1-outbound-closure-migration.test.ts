import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { fixture } from './fixture.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import type { Database } from '../src/db/mysql.ts';

// R1-F05 迁移 067_outbound_line_closure_revisions：up 回填 seq=1 原始快照、放宽结束量 CHECK 允许 0/0；
// down 守卫（seq>1 修订证据 / 0/0 关闭行）拒绝；仅原始快照可回退并再 up。

const origin = 'http://127.0.0.1:5173';
async function prepareOrderWithClosure(c: Awaited<ReturnType<typeof fixture>>) {
  await c.db.run("UPDATE stock_aggregate SET packages=200,weight_tonnes='60.0000' WHERE product_code='ACR-032'");
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const send = (path: string, input: object, key = randomUUID()) =>
    web.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(input);
  const created = await send('/outbound', {
    customerCode: 'DEMO-CUST-1',
    ownerCode: 'DEMO-SUPPLIER',
    warehouseCode: 'DEMO-WH',
    vehicleNo: 'R1-M067',
    lines: [
      { productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3_000_000 },
      { productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3_000_000 },
    ],
  }).expect(200);
  const orderId = String(created.body.data.id);
  const order = created.body.data as { revision: number; digest: string; lines: Array<{ id: string }> };
  const versions = { revision: order.revision, digest: order.digest };
  await send(`/outbound/${orderId}/confirm`, {
    ...versions,
    lines: [
      { lineId: order.lines[0]!.id, actualPackages: 6, actualWeightGrams: 1_800_000 },
      { lineId: order.lines[1]!.id, actualPackages: 0, actualWeightGrams: 0 },
    ],
  }).expect(200);
  const now = (await web.get(`/api/v1/outbound/${orderId}`).expect(200)).body.data as { revision: number; digest: string };
  const ended = await send(`/outbound/${orderId}/lines/${order.lines[0]!.id}/end-pending`, {
    revision: now.revision,
    digest: now.digest,
    reason: '历史结束行（067 前）',
  });
  assert.equal(ended.status, 200, JSON.stringify(ended.body));
  return { orderId, line1: order.lines[0]!.id, line2: order.lines[1]!.id };
}
async function revisionCount(db: Database) {
  return Number((await db.get('SELECT COUNT(*) AS n FROM outbound_line_closure_revisions'))?.n ?? 0);
}

test('R1-F05 迁移 067 up 回填 seq=1、放宽 0/0；down 守卫拒绝 0/0 与 seq>1 证据；仅原始快照可 down 并再 up', async () => {
  const c = await fixture('066_stocktake_owner');
  try {
    const { orderId, line1, line2 } = await prepareOrderWithClosure(c);
    const original = (await c.db.get(
      "SELECT id,plan_change_id AS planChangeId,cancelled_packages AS packages,cancelled_weight_grams AS weightGrams,reason,closed_by AS closedBy,closed_at AS closedAt FROM outbound_line_closures WHERE line_id=?",
      [line1],
    ))!;
    assert.ok(original);
    assert.equal(await c.db.get("SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='outbound_line_closure_revisions'"), undefined);
    // up 仅到 067（068 由独立迁移测试覆盖）。
    await migrateUp(c.db, '067_outbound_line_closure_revisions');
    assert.equal((await c.db.get("SELECT state FROM schema_migrations WHERE id='067_outbound_line_closure_revisions'"))?.state, 'applied');
    assert.equal(await c.db.get("SELECT id FROM schema_migrations WHERE id='068_correction_net_zero'"), undefined);
    assert.equal(await revisionCount(c.db), 1, '仅回填现有结束行的 seq=1 快照，不编造历史');
    const backfilled = (await c.db.get('SELECT * FROM outbound_line_closure_revisions WHERE closure_id=?', [String(original.id)]))!;
    assert.deepEqual(
      [Number(backfilled.seq), Number(backfilled.before_packages), Number(backfilled.before_weight_grams), Number(backfilled.after_packages), Number(backfilled.after_weight_grams)],
      [1, 0, 0, 4, 1_200_000],
    );
    assert.equal(backfilled.reason, original.reason);
    assert.equal(backfilled.actor, original.closedBy);
    assert.equal(backfilled.correction_id, null);
    assert.deepEqual(backfilled.created_at, original.closedAt);
    // 新 CHECK 允许 0/0 关闭行（是否结束以行存在为准）。
    await c.db.run(
      `INSERT INTO outbound_line_closures(id,order_id,line_id,plan_change_id,cancelled_packages,cancelled_weight_grams,reason,closed_by,closed_at)
       VALUES(?,?,?,NULL,0,0,'结束量为零校验','owner',UTC_TIMESTAMP(3))`,
      [randomUUID(), orderId, line2],
    );
    await assert.rejects(migrateDown(c.db), /拒绝回退：结束行已有结束量为 0 的记录/);
    assert.equal(await revisionCount(c.db), 1, '拒绝回退后修订表与数据保留');
    // 删除临时 0/0 行，改以 seq>1 修订证据触发另一条守卫。
    await c.db.run('DELETE FROM outbound_line_closures WHERE line_id=? AND cancelled_packages=0 AND cancelled_weight_grams=0', [line2]);
    await c.db.run(
      `INSERT INTO outbound_line_closure_revisions(id,closure_id,order_id,line_id,seq,before_packages,before_weight_grams,
        after_packages,after_weight_grams,reason,actor,correction_id,created_at)
       VALUES(?,?,?,?,2,4,1200000,5,1500000,'模拟后续更正修订','owner',NULL,UTC_TIMESTAMP(3))`,
      [randomUUID(), String(original.id), orderId, line1],
    );
    await assert.rejects(migrateDown(c.db), /拒绝回退：结束行修订已有后续更正证据/);
    await c.db.run('DELETE FROM outbound_line_closure_revisions WHERE seq=2');
    // 仅剩 seq=1 原始快照 → down 成功（修订表移除、恢复旧非零 CHECK、关闭行数据保留）；再 up 重新回填 seq=1。
    await migrateDown(c.db);
    assert.equal(await c.db.get("SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='outbound_line_closure_revisions'"), undefined);
    assert.equal(await c.db.get("SELECT id FROM schema_migrations WHERE id='067_outbound_line_closure_revisions'"), undefined);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_line_closures WHERE order_id=?', [orderId]))?.n), 1);
    await assert.rejects(
      c.db.run(
        `INSERT INTO outbound_line_closures(id,order_id,line_id,plan_change_id,cancelled_packages,cancelled_weight_grams,reason,closed_by,closed_at)
         VALUES(?,?,?,NULL,0,0,'旧约束应拒绝','owner',UTC_TIMESTAMP(3))`,
        [randomUUID(), orderId, line2],
      ),
      /check constraint/i,
    );
    await migrateUp(c.db, '067_outbound_line_closure_revisions');
    assert.equal(await revisionCount(c.db), 1);
    assert.equal((await c.db.get('SELECT seq FROM outbound_line_closure_revisions WHERE closure_id=?', [String(original.id)]))?.seq, 1);
  } finally {
    await c.dispose();
  }
});

test('R1-F05 迁移 067/068 空库回退：无修订证据与零差额行时 down 各自成功并可再 up（068 见净零迁移测试）', async () => {
  const c = await fixture('066_stocktake_owner');
  try {
    await migrateUp(c.db);
    assert.ok(await c.db.get("SELECT state FROM schema_migrations WHERE id='067_outbound_line_closure_revisions' AND state='applied'"));
    assert.ok(await c.db.get("SELECT state FROM schema_migrations WHERE id='068_correction_net_zero' AND state='applied'"));
    await migrateDown(c.db); // 068
    assert.equal(await c.db.get("SELECT id FROM schema_migrations WHERE id='068_correction_net_zero'"), undefined);
    await migrateDown(c.db); // 067
    assert.equal(await c.db.get("SELECT id FROM schema_migrations WHERE id='067_outbound_line_closure_revisions'"), undefined);
    await migrateUp(c.db);
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='067_outbound_line_closure_revisions'"));
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='068_correction_net_zero'"));
  } finally {
    await c.dispose();
  }
});

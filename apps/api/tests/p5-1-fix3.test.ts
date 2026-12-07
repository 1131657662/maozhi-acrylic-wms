import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { detailSchema, pendingItemSchema, tripListSchema, workbenchSchema } from '@wms/contracts';
import { fixture } from './fixture.ts';
import { addCatalogEntryForWrite } from './catalog-fixture.ts';
import type { Database } from '../src/db/mysql.ts';
import { dashboardPending } from '../src/features/workbench/pending.ts';

async function addProduct006(db: Database) {
  const id = randomUUID();
  await db.run(
    `INSERT INTO master_products(id,code,name,active,created_at,updated_at,origin_kind,inventory_eligible,owner_code)
     VALUES(?, 'ACR-006', '腈纶 006 临时规格', 1, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 'legacy', 1, 'DEMO-SUPPLIER')`,
    [id],
  );
  await db.run(
    `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
     VALUES('DEMO-WH','DEMO-SUPPLIER','ACR-006',?,10,'3.0000',0)`,
    [id],
  );
  await addCatalogEntryForWrite(db, {
    barcode: 'NEW-006-1',
    sourceSpec: '合成 006',
    rawWeightKg: '300',
    tonnes: '0.3000',
    productCode: 'ACR-006',
  });
}

async function setup() {
  const c = await fixture();
  await c.db.run("UPDATE stock_aggregate SET packages=200,weight_tonnes='60.0000' WHERE product_code='ACR-032'");
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const send = (path: string, input: object, method: 'post' | 'patch' = 'post', key = randomUUID()) =>
    web[method](`/api/v1${path}`).set('Origin', 'http://127.0.0.1:5173').set('Idempotency-Key', key).send(input);
  const create = async (productCode = 'ACR-032') => {
    const created = await send('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P51-FIX3',
      lines: [{ productCode, plannedPackages: 10, plannedWeightGrams: 3000000 }],
    }).expect(200);
    return detailSchema.parse(created.body.data);
  };
  return { ...c, web, send, create };
}

const versions = (order: { revision: number; digest: string }) => ({
  revision: order.revision,
  digest: order.digest,
});

test('P5-1 t12-F6：B 单 tripId+clientKey 不能跨单返回，A 单 404/409；同单确认后重放 200 同 ID', async () => {
  const c = await setup();
  try {
    await addProduct006(c.db);
    const a = await c.create();
    const b = await c.create();
    const started = tripListSchema.parse(
      (await c.send(`/outbound/${b.id}/trips`, versions(b)).expect(200)).body.data,
    );
    const tripB = started.current!.id;
    const first = await c.send(`/outbound/${b.id}/trips/${tripB}/pending-items`, {
      productCode: 'ACR-006',
      barcode: 'NEW-006-1',
      clientKey: 'ck-cross',
    });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const added = await c.send(`/outbound/${b.id}/plan-changes`, {
      ...versions(b),
      reason: '追加 006 行',
      changes: [{ kind: 'add_line', productCode: 'ACR-006', plannedPackages: 10, plannedWeightGrams: 3000000 }],
    });
    assert.equal(added.status, 200, JSON.stringify(added.body));
    const bOrder = detailSchema.parse(added.body.data.order);
    const cross = await c.send(`/outbound/${a.id}/trips/${tripB}/pending-items`, {
      productCode: 'ACR-006',
      barcode: 'NEW-006-1',
      clientKey: 'ck-cross',
    });
    assert.ok(cross.status === 404 || cross.status === 409, JSON.stringify(cross.body));
    assert.notEqual(cross.body.data?.orderId, b.id);
    assert.equal(
      Number(
        (await c.db.get("SELECT COUNT(*) AS n FROM outbound_pending_items WHERE order_id=? AND client_key='ck-cross'", [
          a.id,
        ]))?.n,
      ),
      0,
    );
    const same = await c.send(`/outbound/${b.id}/trips/${tripB}/pending-items`, {
      productCode: 'ACR-006',
      barcode: 'NEW-006-1',
      clientKey: 'ck-cross',
    });
    assert.equal(same.status, 200);
    assert.equal(same.body.data.id, first.body.data.id);
    const line006 = bOrder.lines.find((line) => line.productCode === 'ACR-006')!;
    await c
      .send(`/outbound/${b.id}/trips/${tripB}/pending-items/${pendingItemSchema.parse(first.body.data).id}/assign`, {
        lineId: line006.id,
      })
      .expect(200);
    await c
      .send(`/outbound/${b.id}/confirm`, {
        ...versions(bOrder),
        tripId: tripB,
        lines: [
          { lineId: b.lines[0]!.id, lineDisposition: 'not_shipped', actualPackages: null, actualWeightGrams: null },
          { lineId: line006.id, actualPackages: 1, actualWeightGrams: 300000 },
        ],
      })
      .expect(200);
    const replay = await c.send(`/outbound/${b.id}/trips/${tripB}/pending-items`, {
      productCode: 'ACR-006',
      barcode: 'NEW-006-1',
      clientKey: 'ck-cross',
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.body.data.id, first.body.data.id);
    console.log(`P51_FIX3_CROSS status=${cross.status} a_rows=0 same=200 confirmed_replay=200`);
  } finally {
    await c.dispose();
  }
});

test('P5-1 t12-F2：remaining=0 但有活动趟仍计入 pending/stale，API count 与可见项一致', async () => {
  const c = await setup();
  try {
    const now = new Date().toISOString();
    const before = await dashboardPending(c.db, { from: now, to: now });
    const baseline = before.outbound.count.value ?? 0;
    const staleBaseline = before.stale.count.value ?? 0;
    const order = await c.create();
    const started = tripListSchema.parse(
      (await c.send(`/outbound/${order.id}/trips`, versions(order)).expect(200)).body.data,
    );
    assert.ok(started.current);
    await c.db.run(
      `INSERT INTO outbound_line_closures(id,order_id,line_id,plan_change_id,cancelled_packages,
        cancelled_weight_grams,reason,closed_by,closed_at) VALUES(?,?,?,NULL,?,?,?,?,UTC_TIMESTAMP(3))`,
      [randomUUID(), order.id, order.lines[0]!.id, 10, 3000000, '测试零剩余', 'owner'],
    );
    await c.db.run('UPDATE outbound_orders SET scan_closed_at=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 8 DAY) WHERE id=?', [
      order.id,
    ]);
    const after = await dashboardPending(c.db, { from: now, to: now });
    assert.equal(after.outbound.count.value, baseline + 1);
    assert.equal(after.stale.count.value, staleBaseline + 1);
    const dashboard = workbenchSchema.parse((await c.web.get('/api/v1/web/dashboard').expect(200)).body.data);
    assert.equal(dashboard.pending.data?.outbound.count.value, baseline + 1);
    assert.equal(dashboard.pending.data?.stale.count.value, staleBaseline + 1);
    assert.ok(dashboard.pending.data?.outbound.items.some((item) => item.href.includes(order.id)));
    assert.ok(dashboard.pending.data?.stale.items.some((item) => item.href.includes(order.id)));
    console.log(
      `P51_FIX3_ACTIVE active=1 pending=${baseline}->${after.outbound.count.value} stale=${staleBaseline}->${after.stale.count.value}`,
    );
  } finally {
    await c.dispose();
  }
});

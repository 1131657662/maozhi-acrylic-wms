import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { detailSchema, pendingItemSchema, tripListSchema, workbenchSchema } from '@wms/contracts';
import { fixture, actor } from './fixture.ts';
import { addCatalogEntryForWrite } from './catalog-fixture.ts';
import type { Database } from '../src/db/mysql.ts';
import { createOutboundPlan } from '../src/features/outbound/plans.ts';
import { getOrder } from '../src/features/outbound/repository.ts';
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

async function setup(lines = 2) {
  const c = await fixture();
  await c.db.run("UPDATE stock_aggregate SET packages=200,weight_tonnes='60.0000' WHERE product_code='ACR-032'");
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const send = (path: string, input: object, method: 'post' | 'patch' = 'post', key = randomUUID()) =>
    web[method](`/api/v1${path}`).set('Origin', 'http://127.0.0.1:5173').set('Idempotency-Key', key).send(input);
  const created = await send('/outbound', {
    customerCode: 'DEMO-CUST-1',
    ownerCode: 'DEMO-SUPPLIER',
    warehouseCode: 'DEMO-WH',
    vehicleNo: 'P51-FIX2',
    lines: Array.from({ length: lines }, () => ({
      productCode: 'ACR-032',
      plannedPackages: 10,
      plannedWeightGrams: 3000000,
    })),
  }).expect(200);
  const order = detailSchema.parse(created.body.data);
  const current = async () =>
    detailSchema.parse((await web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
  return { ...c, web, send, order, current, path: `/outbound/${order.id}` };
}

const versions = (order: { revision: number; digest: string }) => ({
  revision: order.revision,
  digest: order.digest,
});

test('P5-1 t9-F1：named lock 跨嵌套 getOrder 存活到最外层提交，之后释放', async () => {
  const c = await fixture();
  try {
    const order = await createOutboundPlan(
      c.db,
      {
        customerCode: 'DEMO-CUST-1',
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: 'P51-LOCK',
        lines: [{ productCode: 'ACR-032', plannedPackages: 2, plannedWeightGrams: 600000 }],
      },
      randomUUID(),
      actor,
    );
    await c.db.transaction(async (tx) => {
      await tx.acquireNamedLock('wms:probe:nested');
      const before = await c.db.get("SELECT IS_USED_LOCK('wms:probe:nested') AS owner");
      await getOrder(tx, order.id);
      const after = await c.db.get("SELECT IS_USED_LOCK('wms:probe:nested') AS owner");
      assert.notEqual(before?.owner ?? null, null);
      assert.notEqual(after?.owner ?? null, null);
    });
    const released = await c.db.get("SELECT IS_USED_LOCK('wms:probe:nested') AS owner");
    assert.equal(released?.owner ?? null, null);
    console.log('P51_FIX2_LOCK nested=held commit=released');
  } finally {
    await c.dispose();
  }
});

test('P5-1 t9-F2：工作台待发货/超时计数按全量剩余>0，不按 top5', async () => {
  const c = await setup(1);
  try {
    const now = new Date().toISOString();
    const before = await dashboardPending(c.db, { from: now, to: now });
    const baseline = before.outbound.count.value ?? 0;
    const staleBaseline = before.stale.count.value ?? 0;
    for (let i = 0; i < 7; i += 1) {
      const created = await c.send('/outbound', {
        customerCode: 'DEMO-CUST-1',
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: `P51-ZERO-${i}`,
        lines: [{ productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3000000 }],
      }).expect(200);
      const order = detailSchema.parse(created.body.data);
      const confirmed = await c.send(`/outbound/${order.id}/confirm`, {
        ...versions(order),
        lines: [{ lineId: order.lines[0]!.id, actualPackages: 1, actualWeightGrams: 300000 }],
      }).expect(200);
      const partial = detailSchema.parse(confirmed.body.data);
      await c.send(
        `/outbound/${order.id}/plan`,
        {
          ...versions(partial),
          plan: { lines: [{ id: partial.lines[0]!.id, plannedPackages: 1, plannedWeightGrams: 300000 }] },
        },
        'patch',
      ).expect(200);
    }
    const zero = await dashboardPending(c.db, { from: now, to: now });
    assert.equal(zero.outbound.count.value, baseline);
    assert.equal(zero.stale.count.value, staleBaseline);
    const dashboard = workbenchSchema.parse((await c.web.get('/api/v1/web/dashboard').expect(200)).body.data);
    assert.equal(dashboard.pending.data?.outbound.count.value, baseline);
    const remaining = await c.send('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P51-REMAIN',
      lines: [{ productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3000000 }],
    }).expect(200);
    assert.equal(remaining.status, 200);
    const positive = await dashboardPending(c.db, { from: now, to: now });
    assert.equal(positive.outbound.count.value, baseline + 1);
    console.log('P51_FIX2_WORKBENCH zero7=excluded positive=+1 count_full=true');
  } finally {
    await c.dispose();
  }
});

test('P5-1 t9-F6：clientKey 在趟次确认后重放仍 200 同结果', async () => {
  const c = await setup(1);
  try {
    await addProduct006(c.db);
    let order = c.order;
    const started = tripListSchema.parse(
      (await c.send(`${c.path}/trips`, { ...versions(order) }).expect(200)).body.data,
    );
    const tripId = started.current!.id;
    const first = await c.send(`${c.path}/trips/${tripId}/pending-items`, {
      productCode: 'ACR-006',
      barcode: 'NEW-006-1',
      clientKey: 'ck-confirmed',
    });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const added = await c.send(`${c.path}/plan-changes`, {
      ...versions(order),
      reason: '追加 006',
      changes: [{ kind: 'add_line', productCode: 'ACR-006', plannedPackages: 1, plannedWeightGrams: 300000 }],
    });
    assert.equal(added.status, 200, JSON.stringify(added.body));
    order = detailSchema.parse(added.body.data.order);
    const line006 = order.lines.find((line) => line.productCode === 'ACR-006')!;
    await c
      .send(`${c.path}/trips/${tripId}/pending-items/${pendingItemSchema.parse(first.body.data).id}/assign`, {
        lineId: line006.id,
      })
      .expect(200);
    const confirmed = await c.send(`${c.path}/confirm`, {
      ...versions(order),
      tripId,
      lines: [
        { lineId: order.lines[0]!.id, lineDisposition: 'not_shipped', actualPackages: null, actualWeightGrams: null },
        { lineId: line006.id, actualPackages: 1, actualWeightGrams: 300000 },
      ],
    });
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
    const replay = await c.send(`${c.path}/trips/${tripId}/pending-items`, {
      productCode: 'ACR-006',
      barcode: 'NEW-006-1',
      clientKey: 'ck-confirmed',
    });
    assert.equal(replay.status, 200, JSON.stringify(replay.body));
    assert.equal(replay.body.data.id, first.body.data.id);
    console.log('P51_FIX2_CLIENT_KEY confirmed_replay=200 same_id=true');
  } finally {
    await c.dispose();
  }
});

test('P5-1 t9-F7：loadedByLine 纳入当前趟 trip_lines 草稿，上一趟不阻塞', async () => {
  const c = await setup(2);
  try {
    let order = c.order;
    const started = tripListSchema.parse(
      (await c.send(`${c.path}/trips`, { ...versions(order) }).expect(200)).body.data,
    );
    const trip1 = started.current!.id;
    await c
      .send(
        `${c.path}/trips/${trip1}`,
        {
          ...versions(order),
          lines: [
            {
              lineId: order.lines[0]!.id,
              disposition: 'shipped',
              actualPackages: 5,
              actualWeightGrams: 1500000,
            },
          ],
        },
        'patch',
      )
      .expect(200);
    const blocked = await c.send(`${c.path}/lines/${order.lines[0]!.id}/end-pending`, {
      ...versions(order),
      reason: '当前趟已有草稿仍结束',
    });
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.code, 'LINE_HAS_ACTIVE_ITEMS');
    const confirmed = await c.send(`${c.path}/confirm`, {
      ...versions(order),
      tripId: trip1,
      lines: [
        { lineId: order.lines[0]!.id, actualPackages: 5, actualWeightGrams: 1500000 },
        { lineId: order.lines[1]!.id, lineDisposition: 'not_shipped', actualPackages: null, actualWeightGrams: null },
      ],
    });
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
    order = await c.current();
    await c.send(`${c.path}/trips`, { ...versions(order) }).expect(200);
    const ended = await c.send(`${c.path}/lines/${order.lines[0]!.id}/end-pending`, {
      ...versions(order),
      reason: '下一趟结束余量',
    });
    assert.equal(ended.status, 200, JSON.stringify(ended.body));
    console.log('P51_FIX2_DRAFT current_draft=blocks prev_trip=does_not_block');
  } finally {
    await c.dispose();
  }
});

test('P5-1 t9-F1：同货主同包 scan/scan 与 pending/scan 并发只一胜，无 500', async () => {
  const c = await setup(1);
  try {
    await addProduct006(c.db);
    const make = async (customerCode: string, productCode: string) => {
      const created = await c.send('/outbound', {
        customerCode,
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: 'P51-CONCURRENT2',
        lines: [{ productCode, plannedPackages: 10, plannedWeightGrams: 3000000 }],
      });
      assert.equal(created.status, 200, JSON.stringify(created.body));
      return detailSchema.parse(created.body.data);
    };
    const a = await make('DEMO-CUST-1', 'ACR-032');
    const b = await make('DEMO-CUST-2', 'ACR-032');
    const scan = (order: typeof a, barcode: string) =>
      c.send(`/outbound/${order.id}/scan-records`, {
        barcode,
        productCode: 'ACR-032',
        lineId: order.lines[0]!.id,
        source: 'scanner',
      });
    const [ra, rb] = await Promise.all([scan(a, 'DEMO-032-11'), scan(b, 'DEMO-032-11')]);
    assert.ok(ra.status !== 200 || rb.status !== 200, `${JSON.stringify(ra.body)} ${JSON.stringify(rb.body)}`);
    assert.ok(ra.status < 500 && rb.status < 500);
    assert.equal(
      Number(
        (
          await c.db.get(
            "SELECT COUNT(*) AS n FROM scan_facts WHERE barcode='DEMO-032-11' AND revoked_at IS NULL",
          )
        )?.n,
      ),
      1,
    );
    const p = await make('DEMO-CUST-1', 'ACR-032');
    const q = await make('DEMO-CUST-2', 'ACR-006');
    const tp = tripListSchema.parse(
      (await c.send(`/outbound/${p.id}/trips`, { revision: p.revision, digest: p.digest })).body.data,
    );
    const [pending, scanned] = await Promise.all([
      c.send(`/outbound/${p.id}/trips/${tp.current!.id}/pending-items`, {
        productCode: 'ACR-006',
        barcode: 'NEW-006-1',
      }),
      c.send(`/outbound/${q.id}/scan-records`, {
        barcode: 'NEW-006-1',
        productCode: 'ACR-006',
        lineId: q.lines[0]!.id,
        source: 'scanner',
      }),
    ]);
    assert.ok(pending.status < 500 && scanned.status < 500);
    assert.ok(pending.status !== 200 || scanned.status !== 200);
    console.log(
      `P51_FIX2_CONCURRENT scan=${ra.status}/${rb.status} pending_scan=${pending.status}/${scanned.status}`,
    );
  } finally {
    await c.dispose();
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { detailSchema, tripSummaryListSchema } from '@wms/contracts';
import { fixture } from './fixture.ts';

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
  const create = async (vehicleNo: string) => {
    const created = await send('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo,
      lines: [{ productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3000000 }],
    }).expect(200);
    return detailSchema.parse(created.body.data);
  };
  return { ...c, web, send, create };
}

const versions = (order: { revision: number; digest: string }) => ({
  revision: order.revision,
  digest: order.digest,
});

test('P5-1 批量趟次摘要：当前趟/上一趟/无趟/未知 id 一次返回', async () => {
  const c = await setup();
  try {
    const active = await c.create('P51-SUMMARY-A');
    const started = await c.send(`/outbound/${active.id}/trips`, versions(active)).expect(200);
    assert.equal(started.status, 200);
    const confirmed = await c.create('P51-SUMMARY-B');
    await c
      .send(`/outbound/${confirmed.id}/confirm`, {
        ...versions(confirmed),
        lines: [{ lineId: confirmed.lines[0]!.id, actualPackages: 1, actualWeightGrams: 300000 }],
      })
      .expect(200);
    const noTrip = await c.create('P51-SUMMARY-C');
    const unknown = randomUUID();
    const journalBefore = Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n);
    const response = await c.web
      .get(`/api/v1/outbound/trip-summaries?ids=${[active.id, confirmed.id, noTrip.id, unknown].join(',')}`)
      .expect(200);
    const data = tripSummaryListSchema.parse(response.body.data);
    assert.equal(data.items.length, 4);
    assert.deepEqual(
      data.items.map((item) => item.orderId),
      [active.id, confirmed.id, noTrip.id, unknown],
    );
    const a = data.items[0]!;
    assert.equal(a.found, true);
    assert.equal(a.currentTrip?.status, 'loading');
    assert.equal(a.tripStatus, 'loading');
    assert.equal(a.tripNo, 1);
    assert.equal(a.lastTrip?.status, 'loading');
    assert.equal(a.nextTripNo, 2);
    assert.equal(a.tripCount, 1);
    const b = data.items[1]!;
    assert.equal(b.found, true);
    assert.equal(b.currentTrip, null);
    assert.equal(b.lastTrip?.status, 'confirmed');
    assert.equal(b.tripStatus, 'confirmed');
    assert.equal(b.tripNo, 1);
    assert.equal(b.nextTripNo, 2);
    assert.equal(b.tripCount, 1);
    const empty = data.items[2]!;
    assert.equal(empty.found, true);
    assert.equal(empty.tripStatus, null);
    assert.equal(empty.tripNo, null);
    assert.equal(empty.currentTrip, null);
    assert.equal(empty.lastTrip, null);
    assert.equal(empty.nextTripNo, 1);
    assert.equal(empty.tripCount, 0);
    const missing = data.items[3]!;
    assert.equal(missing.found, false);
    assert.equal(missing.tripStatus, null);
    assert.equal(missing.currentTrip, null);
    assert.equal(missing.lastTrip, null);
    assert.equal(missing.nextTripNo, 1);
    assert.equal(missing.tripCount, 0);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n), journalBefore);
    console.log('P51_SUMMARY active=loading confirmed=confirmed empty=found unknown=found_false no_writes=true');
  } finally {
    await c.dispose();
  }
});

test('P5-1 批量趟次摘要：空/超限/重复/未知行为与 Web 权限', async () => {
  const c = await setup();
  try {
    const order = await c.create('P51-SUMMARY-LIMIT');
    const url = (ids: string) => `/api/v1/outbound/trip-summaries?ids=${encodeURIComponent(ids)}`;
    const missing = await c.web.get('/api/v1/outbound/trip-summaries').expect(422);
    assert.equal(missing.body.code, 'TRIP_SUMMARY_IDS_REQUIRED');
    const empty = await c.web.get('/api/v1/outbound/trip-summaries?ids=').expect(422);
    assert.equal(empty.body.code, 'TRIP_SUMMARY_IDS_REQUIRED');
    const tooMany = await c.web
      .get(url(Array.from({ length: 101 }, () => randomUUID()).join(',')))
      .expect(422);
    assert.equal(tooMany.body.code, 'TRIP_SUMMARY_IDS_TOO_MANY');
    const duplicate = tripSummaryListSchema.parse(
      (await c.web.get(url([order.id, order.id].join(','))).expect(200)).body.data,
    );
    assert.equal(duplicate.items.length, 1);
    const unknown = tripSummaryListSchema.parse(
      (await c.web.get(url(randomUUID())).expect(200)).body.data,
    );
    assert.equal(unknown.items[0]?.found, false);
    await request(c.app).get(url(order.id)).expect(401);
    const pda = await request(c.app)
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'pda' })
      .expect(200);
    await request(c.app)
      .get(url(order.id))
      .set('Authorization', `Bearer ${pda.body.data.token}`)
      .set('Origin', 'http://127.0.0.1:5173')
      .expect(403);
    console.log('P51_SUMMARY_LIMIT missing=422 empty=422 too_many=422 duplicate=1 unknown=found_false anon=401 pda=403');
  } finally {
    await c.dispose();
  }
});

test('P5-1 批量趟次摘要：旧库 p51Ready 守卫 409', async () => {
  const c = await fixture('052_p50_ledger_disposition');
  try {
    const web = request.agent(c.app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const created = await web
      .post('/api/v1/outbound')
      .set('Origin', 'http://127.0.0.1:5173')
      .set('Idempotency-Key', randomUUID())
      .send({
        customerCode: 'DEMO-CUST-1',
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: 'P51-SUMMARY-OLD',
        lines: [{ productCode: 'ACR-032', plannedPackages: 2, plannedWeightGrams: 600000 }],
      })
      .expect(200);
    const order = detailSchema.parse(created.body.data);
    const response = await web
      .get(`/api/v1/outbound/trip-summaries?ids=${order.id}`)
      .expect(409);
    assert.equal(response.body.code, 'SCHEMA_NOT_MIGRATED');
    console.log('P51_SUMMARY_OLD status=409 code=SCHEMA_NOT_MIGRATED');
  } finally {
    await c.dispose();
  }
});

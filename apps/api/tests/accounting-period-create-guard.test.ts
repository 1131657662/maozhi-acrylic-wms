import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { periodOf, shanghaiToday, shiftPeriod } from '@wms/contracts';
import { numberingFixture, newPlan, newReceipt, origin } from './numbering-fixture.ts';
import { businessFingerprint } from './lifecycle-fixture.ts';

async function createGuardFixture() {
  const c = await numberingFixture();
  const today = shanghaiToday();
  const current = periodOf(today);
  const target = shiftPeriod(current, -1);
  const day = `${target}-05`;
  const post = (path: string, input: object, key = randomUUID()) =>
    c.web.post(`/api/v1${path}`).set('origin', origin).set('idempotency-key', key).send(input);
  const patch = (path: string, input: object, key = randomUUID()) =>
    c.web.patch(`/api/v1${path}`).set('origin', origin).set('idempotency-key', key).send(input);
  const close = (period: string) => post(`/accounting-periods/${period}/close`, {});
  const reopen = (period: string) =>
    post(`/accounting-periods/${period}/reopen`, { reason: '核对补单', confirm: true });
  const receipt = (businessDate?: string) => ({
    ...newReceipt(),
    ...(businessDate ? { businessDate } : {}),
    lines: [{ productCode: 'ACR-032', packages: 1, weightGrams: 302500 }],
  });
  const plan = (businessDate?: string) => ({
    ...newPlan(),
    ...(businessDate ? { businessDate } : {}),
    lines: [{ productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 302500 }],
  });
  const counters = async () => c.db.all('SELECT * FROM document_number_counters ORDER BY kind,date_key');
  return { ...c, today, current, target, day, post, patch, close, reopen, receipt, plan, counters };
}

test('P3-0d 建单守卫：入库创建显式关账月 409 零写入；默认/开账月不变；重开后同键可建', async () => {
  const c = await createGuardFixture();
  try {
    await c.close(c.target).expect(200);
    const before = await businessFingerprint(c.db);
    const counters = await c.counters();
    const key = randomUUID();
    const blocked = await c.post('/inbound', c.receipt(c.day), key).expect(409);
    assert.equal(blocked.body.code, 'PERIOD_CLOSED');
    assert.equal(blocked.body.data.period, c.target);
    assert.deepEqual(await businessFingerprint(c.db), before);
    assert.deepEqual(await c.counters(), counters, '关账月建单不得占号');
    assert.equal(await c.db.get('SELECT id FROM inbound_receipts'), undefined);

    // 默认日期（今天，开账月）与显式开账月日期都不受影响。
    const defaulted = (await c.post('/inbound', c.receipt()).expect(200)).body.data;
    assert.equal(defaulted.businessDate, c.today);
    const explicit = (await c.post('/inbound', c.receipt(c.today)).expect(200)).body.data;
    assert.equal(explicit.businessDate, c.today);

    // 未入账单据改业务日期落到关账月同样 409（沿用 t2 守卫，未改动）。
    const beforePatch = await businessFingerprint(c.db);
    const editBlocked = await c.patch(`/inbound/${defaulted.id}/business-date`, { businessDate: c.day }).expect(409);
    assert.equal(editBlocked.body.code, 'PERIOD_CLOSED');
    assert.deepEqual(await businessFingerprint(c.db), beforePatch);

    // 重开后可建；失败请求不保存幂等结果，同一幂等键重试成功。
    await c.reopen(c.target).expect(200);
    const created = (await c.post('/inbound', c.receipt(c.day), key).expect(200)).body.data;
    assert.equal(created.businessDate, c.day);
    assert.equal(created.status, 'pending');
    assert.notDeepEqual(await c.counters(), counters, '成功建单后才占号');
    console.log('P3D_CREATE_GUARD inbound=409 zero_writes=true default_today=200 explicit_open=200 edit_date=409 reopen_same_key=200');
  } finally {
    await c.dispose();
  }
});

test('P3-0d 建单守卫：出库计划创建显式关账月 409 零写入，默认日期与重开后允许', async () => {
  const c = await createGuardFixture();
  try {
    await c.close(c.target).expect(200);
    const before = await businessFingerprint(c.db);
    const counters = await c.counters();
    const key = randomUUID();
    const blocked = await c.post('/outbound', c.plan(c.day), key).expect(409);
    assert.equal(blocked.body.code, 'PERIOD_CLOSED');
    assert.equal(blocked.body.data.period, c.target);
    assert.deepEqual(await businessFingerprint(c.db), before);
    assert.deepEqual(await c.counters(), counters, '关账月建计划不得占号');
    assert.equal(await c.db.get('SELECT id FROM outbound_orders WHERE order_no LIKE ?', ['CK-%']), undefined);

    const defaulted = (await c.post('/outbound', c.plan()).expect(200)).body.data;
    assert.equal(defaulted.businessDate, c.today);

    // 未入账出库计划改业务日期落到关账月同样 409（沿用 t2 守卫，未改动）。
    const beforePatch = await businessFingerprint(c.db);
    const editBlocked = await c.patch(`/outbound/${defaulted.id}/business-date`, { businessDate: c.day }).expect(409);
    assert.equal(editBlocked.body.code, 'PERIOD_CLOSED');
    assert.deepEqual(await businessFingerprint(c.db), beforePatch);

    await c.reopen(c.target).expect(200);
    const created = (await c.post('/outbound', c.plan(c.day), key).expect(200)).body.data;
    assert.equal(created.businessDate, c.day);
    assert.equal(created.status, 'open');
    console.log('P3D_CREATE_GUARD outbound=409 zero_writes=true default_today=200 reopen_same_key=200');
  } finally {
    await c.dispose();
  }
});

test('P3-0d 建单守卫：当前月关账后默认日期创建 409，重开后恢复（入库/出库一致）', async () => {
  const c = await createGuardFixture();
  try {
    await c.close(c.current).expect(200);
    const before = await businessFingerprint(c.db);
    const inboundBlocked = await c.post('/inbound', c.receipt()).expect(409);
    assert.equal(inboundBlocked.body.code, 'PERIOD_CLOSED');
    const outboundBlocked = await c.post('/outbound', c.plan()).expect(409);
    assert.equal(outboundBlocked.body.code, 'PERIOD_CLOSED');
    assert.deepEqual(await businessFingerprint(c.db), before);

    await c.reopen(c.current).expect(200);
    assert.equal((await c.post('/inbound', c.receipt()).expect(200)).body.data.businessDate, c.today);
    assert.equal((await c.post('/outbound', c.plan()).expect(200)).body.data.businessDate, c.today);
    console.log('P3D_CREATE_GUARD current_month_default=409 reopen_default=200');
  } finally {
    await c.dispose();
  }
});

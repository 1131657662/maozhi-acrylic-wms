import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  accountingPeriodDetailSchema,
  accountingPeriodListSchema,
  periodOf,
  shiftPeriod,
  shanghaiToday,
} from '@wms/contracts';
import { numberingFixture, newPlan, newReceipt, origin } from './numbering-fixture.ts';

const PASSWORD = 'test-only-password';

async function periodFixture() {
  const c = await numberingFixture();
  const current = periodOf(shanghaiToday());
  const target = shiftPeriod(current, -1);
  const post = (path: string, input: object, key = randomUUID()) =>
    c.web.post(`/api/v1${path}`).set('origin', origin).set('idempotency-key', key).send(input);
  const close = (period: string, key = randomUUID()) =>
    post(`/accounting-periods/${period}/close`, {}, key);
  const reopen = (period: string, input: object, key = randomUUID()) =>
    post(`/accounting-periods/${period}/reopen`, input, key);
  const detail = async (period: string) =>
    accountingPeriodDetailSchema.parse((await c.web.get(`/api/v1/accounting-periods/${period}`).expect(200)).body.data);
  const list = async () =>
    accountingPeriodListSchema.parse((await c.web.get('/api/v1/accounting-periods').expect(200)).body.data);
  const inbound = async (businessDate: string, packages: number, weightGrams: number) =>
    (await post('/inbound', { ...newReceipt(), businessDate, lines: [{ productCode: 'ACR-032', packages, weightGrams }] }).expect(200))
      .body.data;
  const confirmInbound = (id: string) => post(`/inbound/${id}/confirm`, {}).expect(200);
  const plan = async (businessDate: string) =>
    (await post('/outbound', { ...newPlan(), businessDate }).expect(200)).body.data;
  const ship = async (id: string, businessDate: string, packages: number, weightGrams: number) => {
    const document = (await c.web.get(`/api/v1/outbound/${id}`).expect(200)).body.data;
    return post(`/outbound/${id}/shipments`, {
      revision: document.revision,
      digest: document.digest,
      businessDate,
      lines: [{ lineId: document.lines[0].id, actualPackages: packages, actualWeightGrams: weightGrams }],
    }).expect(200);
  };
  return { ...c, current, target, day: `${target}-05`, post, close, reopen, detail, list, inbound, confirmInbound, plan, ship };
}

test('P3-0d 关账：待确认入/出库 422 拦截（数量+单号）、清空后生成快照、重复关 409、同键重放', async () => {
  const c = await periodFixture();
  try {
    const pendingInbound = await c.inbound(c.day, 2, 605000);
    const pendingPlan = await c.plan(c.day);
    // 关账前 pending 拦截：422 返回数量与单号，且不写期间/快照/审计。
    const blocked = await c.close(c.target).expect(422);
    assert.equal(blocked.body.code, 'ACCOUNTING_PERIOD_HAS_PENDING');
    assert.equal(blocked.body.data.pending.unposted.inbound.total, 1);
    assert.equal(blocked.body.data.pending.unposted.total, 1);
    assert.equal(blocked.body.data.pending.unposted.inbound.items[0].documentNo, pendingInbound.receiptNo);
    assert.equal(blocked.body.data.pending.unposted.inbound.items[0].packages, 2);
    assert.equal(blocked.body.data.pending.unposted.inbound.items[0].weightGrams, 605000);
    // 仅计划、无活动趟/会话/待归行：余量待提只提示，不进入 422 条件。
    assert.equal(blocked.body.data.pending.carryover.count, 1);
    assert.equal(blocked.body.data.pending.carryover.items[0].documentNo, pendingPlan.orderNo);
    assert.equal(blocked.body.data.pending.carryover.packages, 1);
    assert.equal(await c.db.get('SELECT period FROM accounting_periods'), undefined);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS total FROM accounting_period_snapshots'))?.total), 0);
    const closeAudits = await c.db.get("SELECT COUNT(*) AS total FROM operation_log WHERE action='accounting-period.close'");
    assert.equal(Number(closeAudits?.total), 0);

    // 清空 pending（确认入库 + 实发 1 包）后再关账。
    await c.confirmInbound(pendingInbound.id);
    await c.ship(pendingPlan.id, c.day, 1, 302500);
    const key = randomUUID();
    const closed = accountingPeriodDetailSchema.parse((await c.close(c.target, key).expect(200)).body.data);
    assert.equal(closed.status, 'closed');
    assert.equal(closed.version, 1);
    assert.equal(closed.isCurrent, false);
    assert.equal(closed.closedBy, 'owner');
    assert.ok(closed.closedAt);
    assert.equal(closed.unpostedCount, 0);
    assert.equal(closed.carryoverCount, 0);
    assert.equal(closed.snapshots.length, 1);
    const snapshot = closed.snapshots[0]!;
    assert.equal(snapshot.version, 1);
    assert.equal(snapshot.lineCount, 1);
    assert.equal(snapshot.totalPackages, 1);
    assert.equal(snapshot.totalWeightGrams, 302500);
    assert.deepEqual(snapshot.warehouses, [
      { warehouseCode: 'DEMO-WH', warehouseName: '合成仓库', packages: 1, weightGrams: 302500, lineCount: 1 },
    ]);
    assert.equal(snapshot.closedBy, 'owner');

    // 同键同正文重放返回原结果，不新增快照；换键重复关账 409 明确。
    const replay = accountingPeriodDetailSchema.parse((await c.close(c.target, key).expect(200)).body.data);
    assert.deepEqual(replay, closed);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS total FROM accounting_period_snapshots'))?.total), 1);
    const duplicate = await c.close(c.target).expect(409);
    assert.equal(duplicate.body.code, 'ACCOUNTING_PERIOD_ALREADY_CLOSED');

    // 期间列表/当前月：目标月已关账，当前月开启。
    const periods = await c.list();
    assert.equal(periods.current.period, c.current);
    assert.equal(periods.current.status, 'open');
    assert.equal(periods.items.find((item) => item.period === c.target)?.status, 'closed');
    const current = await c.detail(c.current);
    assert.equal(current.isCurrent, true);
    assert.equal(current.status, 'open');
    assert.deepEqual(current.snapshots, []);
    console.log(
      `P3D_CLOSE pending_422=unposted/${blocked.body.data.pending.unposted.total}+carryover/${blocked.body.data.pending.carryover.count} snapshot=v${snapshot.version}/${snapshot.totalPackages}packages/${snapshot.totalWeightGrams}g replay=once duplicate=409`,
    );
  } finally {
    await c.dispose();
  }
});

test('P3-0d 校验合法月/未来月/鉴权，空月份可关账生成零行快照', async () => {
  const c = await periodFixture();
  try {
    const invalid = await c.close('2026-13').expect(422);
    assert.equal(invalid.body.code, 'ACCOUNTING_PERIOD_INVALID');
    const malformed = await c.close('2026-1').expect(422);
    assert.equal(malformed.body.code, 'ACCOUNTING_PERIOD_INVALID');
    const future = await c.close(shiftPeriod(c.current, 1)).expect(422);
    assert.equal(future.body.code, 'ACCOUNTING_PERIOD_FUTURE');
    const currentClosed = accountingPeriodDetailSchema.parse((await c.close(c.current).expect(200)).body.data);
    assert.equal(currentClosed.isCurrent, true);
    assert.equal(currentClosed.status, 'closed');

    // 未登录与 PDA 会话都不能关账。
    await c.api
      .post(`/api/v1/accounting-periods/${c.target}/close`)
      .set('origin', origin)
      .set('idempotency-key', randomUUID())
      .send({})
      .expect(401);
    const login = await c.api.post('/api/v1/auth/login').send({ username: 'owner', password: PASSWORD, channel: 'pda' }).expect(200);
    const pda = await c.api
      .post(`/api/v1/accounting-periods/${c.target}/close`)
      .set('origin', origin)
      .set('authorization', `Bearer ${login.body.data.token}`)
      .set('idempotency-key', randomUUID())
      .send({})
      .expect(403);
    assert.equal(pda.body.code, 'CLIENT_NOT_ALLOWED');

    // 无业务月份照常关账：版本 1、零行快照、合计为零。
    const empty = accountingPeriodDetailSchema.parse((await c.close('2000-01').expect(200)).body.data);
    assert.equal(empty.status, 'closed');
    assert.equal(empty.version, 1);
    assert.equal(empty.snapshots.length, 1);
    assert.deepEqual(
      {
        lineCount: empty.snapshots[0]!.lineCount,
        totalPackages: empty.snapshots[0]!.totalPackages,
        totalWeightGrams: empty.snapshots[0]!.totalWeightGrams,
        warehouses: empty.snapshots[0]!.warehouses,
      },
      { lineCount: 0, totalPackages: 0, totalWeightGrams: 0, warehouses: [] },
    );
    console.log('P3D_GUARDS invalid=422 future=422 unauth=401 pda=403 empty_month=v1/0rows');
  } finally {
    await c.dispose();
  }
});

test('P3-0d 重开：原因+二次确认、保留快照版本、重开后可补单再关账生成新版本（重述）', async () => {
  const c = await periodFixture();
  try {
    const firstInbound = await c.inbound(c.day, 2, 605000);
    await c.confirmInbound(firstInbound.id);
    const firstPlan = await c.plan(c.day);
    await c.ship(firstPlan.id, c.day, 1, 302500);
    const closed = accountingPeriodDetailSchema.parse((await c.close(c.target).expect(200)).body.data);
    assert.equal(closed.snapshots[0]!.totalPackages, 1);

    // 重开必须显式原因 + 二次确认。
    const missingReason = await c.reopen(c.target, { confirm: true }).expect(422);
    assert.equal(missingReason.body.code, 'VALIDATION_ERROR');
    const missingConfirm = await c.reopen(c.target, { reason: '补录 11 月送货单' }).expect(422);
    assert.equal(missingConfirm.body.code, 'VALIDATION_ERROR');
    const wrongConfirm = await c.reopen(c.target, { reason: '补录 11 月送货单', confirm: false }).expect(422);
    assert.equal(wrongConfirm.body.code, 'VALIDATION_ERROR');

    const stockBefore = await c.db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code');
    const journalBefore = await c.db.all('SELECT * FROM stock_journal ORDER BY id');
    const reopened = accountingPeriodDetailSchema.parse(
      (await c.reopen(c.target, { reason: '补录 11 月送货单', confirm: true }).expect(200)).body.data,
    );
    assert.equal(reopened.status, 'open');
    assert.equal(reopened.version, 1, '重开不回退版本');
    assert.equal(reopened.closedAt, null);
    assert.equal(reopened.closedBy, null);
    assert.equal(reopened.reopenedBy, 'owner');
    assert.equal(reopened.reopenReason, '补录 11 月送货单');
    assert.equal(reopened.snapshots.length, 1, '重开保留历史快照');
    // 重开不动库存与流水。
    assert.deepEqual(await c.db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'), stockBefore);
    assert.deepEqual(await c.db.all('SELECT * FROM stock_journal ORDER BY id'), journalBefore);
    const duplicate = await c.reopen(c.target, { reason: '重复重开', confirm: true }).expect(409);
    assert.equal(duplicate.body.code, 'ACCOUNTING_PERIOD_NOT_CLOSED');

    // 重开后补录：下月入库不得进入已关账月份的末口径；同月补单进入新版本。
    const nextMonthInbound = await c.inbound(shanghaiToday(), 1, 302500);
    await c.confirmInbound(nextMonthInbound.id);
    const second = accountingPeriodDetailSchema.parse((await c.close(c.target).expect(200)).body.data);
    assert.equal(second.version, 2);
    assert.equal(second.snapshots.length, 2);
    assert.equal(second.snapshots[1]!.totalPackages, 1, '快照按期间末日截止，不含次月流水');
    assert.equal(second.snapshots[1]!.totalWeightGrams, 302500);

    await c.reopen(c.target, { reason: '再补录 11 月单据', confirm: true }).expect(200);
    const backdated = await c.inbound(c.day, 1, 302500);
    await c.confirmInbound(backdated.id);
    const third = accountingPeriodDetailSchema.parse((await c.close(c.target).expect(200)).body.data);
    assert.equal(third.version, 3);
    assert.deepEqual(
      third.snapshots.map((snapshot) => snapshot.version),
      [3, 2, 1],
    );
    assert.deepEqual(
      third.snapshots.map((snapshot) => [snapshot.totalPackages, snapshot.totalWeightGrams]),
      [
        [2, 605000],
        [1, 302500],
        [1, 302500],
      ],
    );

    // 审计：两次关账 + 两次重开，目标类型/单号与关键 before/after 可追溯。
    const audits = await c.db.all(
      "SELECT action,target_kind,target_no,before_json,after_json FROM operation_log WHERE action LIKE 'accounting-period.%' ORDER BY id",
    );
    assert.deepEqual(
      audits.map((row) => row.action),
      ['accounting-period.close', 'accounting-period.reopen', 'accounting-period.close', 'accounting-period.reopen', 'accounting-period.close'],
    );
    for (const row of audits) {
      assert.equal(row.target_kind, 'accounting-period');
      assert.equal(row.target_no, c.target);
    }
    assert.equal(JSON.parse(String(audits[0]!.after_json)).snapshotVersion, 1);
    assert.equal(JSON.parse(String(audits[1]!.before_json)).status, 'closed');
    assert.equal(JSON.parse(String(audits[1]!.after_json)).status, 'open');
    assert.equal(JSON.parse(String(audits[1]!.after_json)).reason, '补录 11 月送货单');
    assert.equal(JSON.parse(String(audits[2]!.after_json)).snapshotVersion, 2);
    assert.equal(JSON.parse(String(audits[4]!.after_json)).snapshotVersion, 3);
    console.log(
      `P3D_REOPEN reopen_guards=422/422/422 reopen=open/version1 snapshots=[${third.snapshots.map((s) => `v${s.version}:${s.totalPackages}`).join(',')}] audit=5`,
    );
  } finally {
    await c.dispose();
  }
});

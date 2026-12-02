import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  accountingPeriodDetailSchema,
  correctionSummarySchema,
  periodOf,
  shanghaiToday,
  shiftPeriod,
} from '@wms/contracts';
import { numberingFixture, newPlan, newReceipt, origin } from './numbering-fixture.ts';
import { businessFingerprint } from './lifecycle-fixture.ts';
import { adjustment } from './inventory-fixture.ts';
import { counted, postCommand } from './stocktake-fixture.ts';
import { lifecyclePreview } from '../src/features/document-lifecycle/preview.ts';
import { postStocktake } from '../src/features/stocktake/post.ts';
import type { AppError } from '../src/shared/errors.ts';

async function guardFixture() {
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
  const detail = async (period = target) =>
    accountingPeriodDetailSchema.parse((await c.web.get(`/api/v1/accounting-periods/${period}`).expect(200)).body.data);
  const inbound = async (businessDate: string, packages = 2, weightGrams = 605000) =>
    (
      await post('/inbound', {
        ...newReceipt(),
        businessDate,
        lines: [{ productCode: 'ACR-032', packages, weightGrams }],
      }).expect(200)
    ).body.data;
  const plan = async (businessDate: string) =>
    (await post('/outbound', { ...newPlan(), businessDate }).expect(200)).body.data;
  const ship = async (id: string, businessDate: string, packages: number, weightGrams: number) => {
    const document = (await c.web.get(`/api/v1/outbound/${id}`).expect(200)).body.data;
    return post(`/outbound/${id}/shipments`, {
      revision: document.revision,
      digest: document.digest,
      businessDate,
      lines: [{ lineId: document.lines[0].id, actualPackages: packages, actualWeightGrams: weightGrams }],
    });
  };
  return { ...c, today, current, target, day, post, patch, close, reopen, detail, inbound, plan, ship };
}

function periodClosed(error: unknown): boolean {
  return (error as AppError).code === 'PERIOD_CLOSED';
}

/**
 * t6 起关账月不能再建单；为继续验证「确认/发货是最后一道闸」，直写模拟升级前已存在的
 * 待确认单据（与 040 前数据同构），入口不经过建单守卫。
 */
async function legacyPendingInbound(db: import('../src/db/mysql.ts').Database, businessDate: string) {
  const id = randomUUID();
  await db.run(
    `INSERT INTO inbound_receipts
    (id,receipt_no,owner_code,warehouse_code,created_by,created_at,business_date,status,posting_state,source_del_flag)
    VALUES(?,?,?,?,'owner',UTC_TIMESTAMP(3),?,'pending','pending',0)`,
    [id, `RK-LEGACY-${id.slice(0, 8)}`, 'DEMO-SUPPLIER', 'DEMO-WH', businessDate],
  );
  await db.run(
    `INSERT INTO inbound_lines(id,receipt_id,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
    VALUES(?,?,?,?,(SELECT id FROM master_products WHERE code=?),2,'0.6050',0)`,
    [`${id}-01`, id, 'DEMO-SUPPLIER', 'ACR-032', 'ACR-032'],
  );
  return { id };
}

async function legacyPendingPlan(db: import('../src/db/mysql.ts').Database, businessDate: string) {
  const id = randomUUID();
  await db.run(
    `INSERT INTO outbound_orders
    (id,order_no,customer_name,customer_code,owner_code,owner_name_snapshot,warehouse_code,vehicle_no,created_at,business_date,status,source_del_flag)
    VALUES(?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3),?,'open',0)`,
    [id, `CK-LEGACY-${id.slice(0, 8)}`, '合成客户 1', 'DEMO-CUST-1', 'DEMO-SUPPLIER', '合成货主', 'DEMO-WH', '合成车辆', businessDate],
  );
  await db.run(
    `INSERT INTO outbound_lines(id,order_id,owner_code,product_code,product_id,product_name,planned_packages,planned_weight_tonnes,line_position,source_del_flag)
    VALUES(?,?,?,?,(SELECT id FROM master_products WHERE code=?),?,1,'0.3025',1,0)`,
    [randomUUID(), id, 'DEMO-SUPPLIER', 'ACR-032', 'ACR-032', '腈纶原料 · 合成样本'],
  );
  return { id };
}

test('P3-0d 守卫：入库确认/出库发货在关账月 409 且零写入，重开后允许并计入再关快照', async () => {
  const c = await guardFixture();
  try {
    assert.equal((await c.close(c.target).expect(200)).body.data.version, 1);
    const receipt = await legacyPendingInbound(c.db, c.day);
    const beforeConfirm = await businessFingerprint(c.db);
    const blocked = await c.post(`/inbound/${receipt.id}/confirm`, {}).expect(409);
    assert.equal(blocked.body.code, 'PERIOD_CLOSED');
    assert.deepEqual(await businessFingerprint(c.db), beforeConfirm);
    assert.equal((await c.db.get('SELECT status FROM inbound_receipts WHERE id=?', [receipt.id]))?.status, 'pending');
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n), 0);

    await c.reopen(c.target).expect(200);
    await c.post(`/inbound/${receipt.id}/confirm`, {}).expect(200);
    assert.equal(
      String((await c.db.get('SELECT effective_date AS day FROM stock_journal ORDER BY id DESC LIMIT 1'))?.day),
      c.day,
    );
    const v2 = (await c.close(c.target).expect(200)).body.data;
    assert.equal(v2.version, 2);
    assert.equal(v2.snapshots[0]!.totalPackages, 2);

    const plan = await legacyPendingPlan(c.db, c.day);
    const beforeShip = await businessFingerprint(c.db);
    const shipBlocked = await c.ship(plan.id, c.day, 1, 302500);
    assert.equal(shipBlocked.status, 409);
    assert.equal(shipBlocked.body.code, 'PERIOD_CLOSED');
    assert.deepEqual(await businessFingerprint(c.db), beforeShip);
    assert.equal((await c.db.get('SELECT status FROM outbound_orders WHERE id=?', [plan.id]))?.status, 'open');
    await c.reopen(c.target).expect(200);
    assert.equal((await c.ship(plan.id, c.day, 1, 302500)).status, 200);
    const v3 = (await c.close(c.target).expect(200)).body.data;
    assert.equal(v3.version, 3);
    assert.equal(v3.snapshots[0]!.totalPackages, 1);
    console.log('P3D_GUARD confirm=409/ship=409 zero_writes=true reopen=200 reclose=v2/v3 snapshot_includes_new=true');
  } finally {
    await c.dispose();
  }
});

test('P3-0d 守卫：撤销默认/显式关账月 409，显式开账月允许且不改关账快照', async () => {
  const c = await guardFixture();
  try {
    const receipt = await c.inbound(c.day);
    await c.post(`/inbound/${receipt.id}/confirm`, {}).expect(200);
    await c.close(c.target).expect(200);
    const preview = await lifecyclePreview(c.db, { kind: 'inbound', id: receipt.id });
    const body = (extra: object = {}) => ({ reason: '关账月撤销核对', expectedToken: preview.token, ...extra });
    const before = await businessFingerprint(c.db);
    const blocked = await c.post(`/inbound/${receipt.id}/reverse`, body()).expect(409);
    assert.equal(blocked.body.code, 'PERIOD_CLOSED');
    assert.deepEqual(await businessFingerprint(c.db), before);
    const explicitClosed = await c.post(`/inbound/${receipt.id}/reverse`, body({ effectiveBusinessDate: c.day })).expect(409);
    assert.equal(explicitClosed.body.code, 'PERIOD_CLOSED');
    // 显式写到开账月只新增反向流水，不移动关账月旧流水 → 允许。
    await c.post(`/inbound/${receipt.id}/reverse`, body({ effectiveBusinessDate: c.today })).expect(200);
    const reverseDay = await c.db.get(
      `SELECT j.effective_date AS day FROM stock_journal j JOIN inventory_operations o ON o.id=j.operation_id
      WHERE o.operation_type='inbound.reverse' LIMIT 1`,
    );
    assert.equal(String(reverseDay?.day), c.today);
    const confirmDay = await c.db.get(
      `SELECT j.effective_date AS day FROM stock_journal j JOIN inventory_operations o ON o.id=j.operation_id
      WHERE o.operation_type='inbound.confirm' LIMIT 1`,
    );
    assert.equal(String(confirmDay?.day), c.day);
    assert.equal((await c.detail()).snapshots[0]!.totalPackages, 2);
    console.log('P3D_GUARD reverse=409 closed_explicit=409 open_explicit=200 closed_snapshot_unchanged=true');
  } finally {
    await c.dispose();
  }
});

test('P3-0d 守卫：数量更正默认/显式关账月 409，显式开账月允许且差额流水归开账月', async () => {
  const c = await guardFixture();
  try {
    const receipt = await c.inbound(c.day);
    await c.post(`/inbound/${receipt.id}/confirm`, {}).expect(200);
    await c.close(c.target).expect(200);
    const summary = correctionSummarySchema.parse(
      (await c.web.get(`/api/v1/inbound/${receipt.id}`).expect(200)).body.data.corrections,
    );
    const line = summary.lines[0]!;
    const body = (extra: object = {}) => ({
      expectedCorrectionRevision: summary.revision,
      previousCorrectionId: summary.latest?.id ?? null,
      reason: '关账月补录更正',
      lines: [
        {
          originalLineId: line.originalLineId,
          packages: line.effective.packages + 1,
          weightGrams: line.effective.weightGrams,
        },
      ],
      ...extra,
    });
    const before = await businessFingerprint(c.db);
    const blocked = await c.post(`/inbound/${receipt.id}/corrections`, body()).expect(409);
    assert.equal(blocked.body.code, 'PERIOD_CLOSED');
    assert.deepEqual(await businessFingerprint(c.db), before);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM document_corrections'))?.n), 0);
    const explicitClosed = await c
      .post(`/inbound/${receipt.id}/corrections`, body({ effectiveBusinessDate: c.day }))
      .expect(409);
    assert.equal(explicitClosed.body.code, 'PERIOD_CLOSED');
    await c.post(`/inbound/${receipt.id}/corrections`, body({ effectiveBusinessDate: c.today })).expect(200);
    const differenceDay = await c.db.get(
      'SELECT j.effective_date AS day FROM stock_journal j WHERE j.correction_id IS NOT NULL LIMIT 1',
    );
    assert.equal(String(differenceDay?.day), c.today);
    assert.equal((await c.detail()).snapshots[0]!.totalPackages, 2);
    console.log('P3D_GUARD correction=409 closed_explicit=409 open_explicit=200 closed_snapshot_unchanged=true');
  } finally {
    await c.dispose();
  }
});

test('P3-0d 守卫：日期更正移出/移入关账月 409 零写入；重开后移动并再关快照不含已移出流水', async () => {
  const c = await guardFixture();
  try {
    const receipt = await c.inbound(c.day);
    await c.post(`/inbound/${receipt.id}/confirm`, {}).expect(200);
    const otherMonth = await c.inbound(c.today, 1, 302500);
    await c.post(`/inbound/${otherMonth.id}/confirm`, {}).expect(200);
    await c.close(c.target).expect(200);
    const path = `/inbound/${receipt.id}/date-corrections`;
    const body = (afterDate: string) => ({ afterDate, expectedRevision: 0, reason: '关账后核对日期' });
    const before = await businessFingerprint(c.db);
    const moveOut = await c.post(path, body(c.today)).expect(409);
    assert.equal(moveOut.body.code, 'PERIOD_CLOSED');
    // 关账月内改到另一天同样属于移动旧流水，拒绝。
    const insideClosed = await c.post(path, body(`${c.target}-20`)).expect(409);
    assert.equal(insideClosed.body.code, 'PERIOD_CLOSED');
    assert.deepEqual(await businessFingerprint(c.db), before);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM document_date_corrections'))?.n), 0);
    // 移入关账月：开账月的单据改成关账月日期，也必须拒绝。
    const intoClosed = await c
      .post(`/inbound/${otherMonth.id}/date-corrections`, {
        afterDate: `${c.target}-10`,
        expectedRevision: 0,
        reason: '移入关账月',
      })
      .expect(409);
    assert.equal(intoClosed.body.code, 'PERIOD_CLOSED');
    await c.reopen(c.target).expect(200);
    await c.post(path, body(c.today)).expect(200);
    const moved = await c.db.get(
      `SELECT j.effective_date AS day FROM stock_journal j JOIN inventory_operations o ON o.id=j.operation_id
      WHERE o.operation_type='inbound.confirm' AND o.target_id=? LIMIT 1`,
      [receipt.id],
    );
    assert.equal(String(moved?.day), c.today);
    const reclosed = (await c.close(c.target).expect(200)).body.data;
    assert.equal(reclosed.version, 2);
    assert.equal(reclosed.snapshots[0]!.lineCount, 0, '已移出流水的关账月快照为空');
    console.log(
      'P3D_GUARD date_correction_out=409 inside_closed=409 into_closed=409 zero_writes=true reopen_move=200 reclose_lineCount=0',
    );
  } finally {
    await c.dispose();
  }
});

test('P3-0d 守卫：调整与盘点回写在关账月 409 且零写入，重开后允许', async () => {
  const c = await guardFixture();
  try {
    await c.close(c.current).expect(200);
    const before = await businessFingerprint(c.db);
    const adjustBlocked = await c.post('/stock/adjustments', adjustment()).expect(409);
    assert.equal(adjustBlocked.body.code, 'PERIOD_CLOSED');
    assert.deepEqual(await businessFingerprint(c.db), before);

    await c.reopen(c.current).expect(200);
    await c.post('/stock/adjustments', adjustment()).expect(200);
    await c.close(c.current).expect(200);

    const preview = await counted(c.db);
    const beforePost = await businessFingerprint(c.db);
    await assert.rejects(postStocktake(c.db, postCommand(preview)), periodClosed);
    assert.deepEqual(await businessFingerprint(c.db), beforePost);
    assert.equal((await c.db.get('SELECT status FROM stocktakes WHERE id=?', [preview.stocktake.id]))?.status, 'counting');
    assert.equal(
      Number(
        (
          await c.db.get(
            `SELECT COUNT(*) AS n FROM stock_journal j JOIN inventory_operations o ON o.id=j.operation_id
            WHERE o.operation_type='stocktake.post'`,
          )
        )?.n,
      ),
      0,
    );

    await c.reopen(c.current).expect(200);
    const result = await postStocktake(c.db, postCommand(preview));
    assert.equal(result.status, 'completed');
    const postingDay = await c.db.get(
      `SELECT j.effective_date AS day FROM stock_journal j JOIN inventory_operations o ON o.id=j.operation_id
      WHERE o.operation_type='stocktake.post' LIMIT 1`,
    );
    assert.equal(String(postingDay?.day), c.today);
    console.log('P3D_GUARD adjust=409 stocktake=409 zero_writes=true reopen_adjust=200 reopen_stocktake=completed');
  } finally {
    await c.dispose();
  }
});

test('P3-0d 守卫：未入账单据的显式业务日期不得落到关账月', async () => {
  const c = await guardFixture();
  try {
    await c.close(c.target).expect(200);
    const receipt = await c.inbound(c.today, 1, 302500);
    const before = await businessFingerprint(c.db);
    const blocked = await c.patch(`/inbound/${receipt.id}/business-date`, { businessDate: `${c.target}-01` }).expect(409);
    assert.equal(blocked.body.code, 'PERIOD_CLOSED');
    assert.deepEqual(await businessFingerprint(c.db), before);
    await c.patch(`/inbound/${receipt.id}/business-date`, { businessDate: c.today }).expect(200);
    console.log('P3D_GUARD business_date=409 closed_snapshot_unchanged=true open_date=200');
  } finally {
    await c.dispose();
  }
});

test('P3-0d 并发：关账与确认同时提交时快照不漏流水', async () => {
  const c = await guardFixture();
  try {
    const receipt = await c.inbound(c.day);
    const [closed, confirmed] = await Promise.all([
      c.close(c.target),
      c.post(`/inbound/${receipt.id}/confirm`, {}),
    ]);
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
    assert.ok([200, 422].includes(closed.status), String(closed.status));
    if (closed.status === 200) {
      assert.equal(closed.body.data.snapshots[0]!.totalPackages, 2, '关账快照必须包含并发提交的确认流水');
      assert.equal(
        String((await c.db.get('SELECT status FROM inbound_receipts WHERE id=?', [receipt.id]))?.status),
        'confirmed',
      );
    } else {
      assert.equal(closed.body.code, 'ACCOUNTING_PERIOD_HAS_PENDING');
      const row = await c.db.get('SELECT status FROM accounting_periods WHERE period=?', [c.target]);
      assert.ok(!row || row.status === 'open');
    }
    console.log(`P3D_RACE confirm close=${closed.status} confirm=200 snapshot_safe=true`);
  } finally {
    await c.dispose();
  }
});

test('P3-0d 并发：关账与撤销同时提交时快照与流水净额一致', async () => {
  const c = await guardFixture();
  try {
    const receipt = await c.inbound(c.day);
    await c.post(`/inbound/${receipt.id}/confirm`, {}).expect(200);
    const preview = await lifecyclePreview(c.db, { kind: 'inbound', id: receipt.id });
    const [closed, reversed] = await Promise.all([
      c.close(c.target),
      c.post(`/inbound/${receipt.id}/reverse`, { reason: '并发撤销核对', expectedToken: preview.token }),
    ]);
    assert.equal(closed.status, 200, JSON.stringify(closed.body));
    if (reversed.status === 200) {
      assert.equal(closed.body.data.snapshots[0]!.totalPackages, 0, '先撤销后关账，快照净额必须为 0');
    } else {
      assert.equal(reversed.status, 409);
      assert.equal(reversed.body.code, 'PERIOD_CLOSED');
      assert.equal(closed.body.data.snapshots[0]!.totalPackages, 2);
    }
    console.log(`P3D_RACE reverse close=200 reverse=${reversed.status} net_consistent=true`);
  } finally {
    await c.dispose();
  }
});

test('P3-0d 并发：关账与日期更正同时提交时旧流水要么先移出要么被 409 挡住', async () => {
  const c = await guardFixture();
  try {
    const receipt = await c.inbound(c.day);
    await c.post(`/inbound/${receipt.id}/confirm`, {}).expect(200);
    const [closed, corrected] = await Promise.all([
      c.close(c.target),
      c.post(`/inbound/${receipt.id}/date-corrections`, {
        afterDate: c.today,
        expectedRevision: 0,
        reason: '并发改期核对',
      }),
    ]);
    assert.equal(closed.status, 200, JSON.stringify(closed.body));
    const journal = await c.db.get(
      `SELECT j.effective_date AS day FROM stock_journal j JOIN inventory_operations o ON o.id=j.operation_id
      WHERE o.operation_type='inbound.confirm' LIMIT 1`,
    );
    if (corrected.status === 200) {
      assert.equal(closed.body.data.snapshots[0]!.lineCount, 0, '先改期后关账，快照不含已移出流水');
      assert.equal(String(journal?.day), c.today);
    } else {
      assert.equal(corrected.status, 409);
      assert.equal(corrected.body.code, 'PERIOD_CLOSED');
      assert.equal(closed.body.data.snapshots[0]!.totalPackages, 2);
      assert.equal(String(journal?.day), c.day);
    }
    console.log(`P3D_RACE date_correction close=200 correction=${corrected.status} journal_consistent=true`);
  } finally {
    await c.dispose();
  }
});

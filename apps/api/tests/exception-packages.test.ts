import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  createExceptionPackage,
  listExceptionPackages,
  voidExceptionPackage,
} from '../src/features/exception-packages/service.ts';
import { fixture, actor } from './fixture.ts';
import { accountFixture, accountOrigin as origin, loginWeb, operatorPassword } from './account-fixture.ts';

async function fingerprint(db: Awaited<ReturnType<typeof fixture>>['db']) {
  return db.get(`SELECT
    (SELECT COUNT(*) FROM stock_aggregate) AS stockRows,
    (SELECT COALESCE(SUM(packages),0) FROM stock_aggregate) AS packages,
    (SELECT COUNT(*) FROM stock_journal) AS journalRows,
    (SELECT COUNT(*) FROM stock_buckets) AS bucketRows,
    (SELECT COUNT(*) FROM inventory_operations) AS operations`);
}
async function productIdentity(db: Awaited<ReturnType<typeof fixture>>['db']) {
  return (await db.get("SELECT id,owner_code FROM master_products WHERE code='ACR-032'")) as {
    id: string;
    owner_code: string;
  };
}
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());

test('P3-0e 异常包：纯台账零库存副作用、校验、作废留痕与管理员权限', async () => {
  const { db, dispose } = await fixture();
  try {
    const product = await productIdentity(db);
    const before = await fingerprint(db);
    const created = await createExceptionPackage(
      db,
      {
        ownerCode: product.owner_code,
        warehouseCode: 'DEMO-WH',
        productCode: 'ACR-032',
        packages: 3,
        reason: 'damaged',
        businessDate: today,
        remark: null,
      },
      randomUUID(),
      actor,
    );
    assert.match(created.number, /^YC-\d{8}-[A-F0-9]{10}$/);
    assert.equal(created.status, 'active');
    assert.equal(created.packages, 3);
    assert.deepEqual(await fingerprint(db), before, '异常包不得改变库存/流水/桶/操作');

    const list = await listExceptionPackages(db, {
      page: 1,
      pageSize: 20,
      productKeyword: '',
      sortBy: 'date',
      direction: 'desc',
    });
    assert.equal(list.total, 1);
    assert.equal(list.summary.packages, 3);

    // 原因 other 必须备注；未来日期；等级无批次；商品与货主不匹配。
    const base = {
      ownerCode: product.owner_code,
      warehouseCode: 'DEMO-WH',
      productCode: 'ACR-032',
      packages: 1,
      reason: 'damaged' as const,
      businessDate: today,
      remark: null,
    };
    await assert.rejects(
      createExceptionPackage(db, { ...base, reason: 'other' }, randomUUID(), actor),
      /必须填写备注/,
    );
    await assert.rejects(
      createExceptionPackage(db, { ...base, businessDate: '2999-01-01' }, randomUUID(), actor),
      /不能晚于今天/,
    );
    await assert.rejects(
      createExceptionPackage(db, { ...base, grade: 'A' }, randomUUID(), actor),
      /不能填等级/,
    );
    await assert.rejects(
      createExceptionPackage(db, { ...base, ownerCode: 'DEMO-SUPPLIER-OTHER' }, randomUUID(), actor),
      /商品不属于所选货主|货主不存在/,
    );

    // 批次 + 等级合法；批次快照保存。
    const batchId = randomUUID();
    await db.run(
      `INSERT INTO product_batches(id,owner_code,product_id,batch_no,created_at,updated_at)
       VALUES(?,?,?,'B-P3E-1',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [batchId, product.owner_code, product.id],
    );
    const graded = await createExceptionPackage(
      db,
      { ...base, batchId, grade: 'A', reason: 'wet' },
      randomUUID(),
      actor,
    );
    assert.equal(graded.batchNo, 'B-P3E-1');
    assert.equal(graded.grade, 'A');

    const voided = await voidExceptionPackage(db, created.id, { reason: '登记错误' }, randomUUID(), actor);
    assert.equal(voided.status, 'voided');
    assert.equal(voided.voidReason, '登记错误');
    assert.ok(voided.voidedAt);
    await assert.rejects(
      voidExceptionPackage(db, created.id, { reason: '重复作废' }, randomUUID(), actor),
      /已作废/,
    );
    const audit = await db.get(
      "SELECT COUNT(*) AS n FROM operation_log WHERE target_id=? AND action IN ('exception_package.create','exception_package.void')",
      [created.id],
    );
    assert.equal(Number(audit?.n), 2);
    // F7：合计只含有效行；作废后同一筛选合计归 0。
    const afterVoid = await listExceptionPackages(db, {
      page: 1,
      pageSize: 20,
      productKeyword: '',
      sortBy: 'date',
      direction: 'desc',
    });
    assert.equal(afterVoid.summary.packages, 1, '只计未作废的 graded 1 包');

    // 权限：仓管员可登记、不能作废（403）；管理员可作废。
    const accounts = await accountFixture();
    const web = accounts.web;
    await web
      .post('/api/v1/accounts')
      .set('Origin', origin)
      .send({ username: 'wh1', displayName: '仓管一', password: operatorPassword })
      .expect(200);
    const operator = await loginWeb(accounts.app, 'wh1', operatorPassword);
    const httpCreated = await operator
      .post('/api/v1/exception-packages')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ ...base, packages: 2 })
      .expect(200);
    const id = String(httpCreated.body.data.id);
    await operator
      .post(`/api/v1/exception-packages/${id}/void`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ reason: '仓管员尝试作废' })
      .expect(403);
    await web
      .post(`/api/v1/exception-packages/${id}/void`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ reason: '管理员作废' })
      .expect(200);
    await accounts.dispose();
    assert.equal((await fingerprint(db))?.stockRows, before?.stockRows);
    console.log('P3_0E_EXCEPTION zero_stock_side_effect=true validations=5 void=audit role_guard=pass');
  } finally {
    await dispose();
  }
});

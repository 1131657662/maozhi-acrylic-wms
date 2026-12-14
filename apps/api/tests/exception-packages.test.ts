import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { ExceptionPackageQuery } from '@wms/contracts';
import {
  createExceptionPackage,
  listExceptionPackages,
  voidExceptionPackage,
} from '../src/features/exception-packages/service.ts';
import { auditChanges } from '../src/features/audit/changes.ts';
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
  return (await db.get("SELECT id,owner_code,name,model FROM master_products WHERE code='ACR-032'")) as {
    id: string;
    owner_code: string;
    name: string;
    model: string | null;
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
    assert.equal(created.productNameSnapshot, product.name, '登记时冻结商品名');
    assert.equal(created.productModelSnapshot, product.model, '登记时冻结规格');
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
    assert.deepEqual(Object.keys(list.summary), ['packages'], '本批不做 status 计数');

    // P62-A6：商品改名/改规格后，历史行仍读快照；关键词不命中当前主数据新名。
    await db.run("UPDATE master_products SET name='改名后的商品',model='改名后的规格' WHERE code='ACR-032'");
    const frozen = await listExceptionPackages(db, {
      page: 1,
      pageSize: 20,
      productKeyword: '',
      sortBy: 'date',
      direction: 'desc',
    });
    assert.equal(frozen.items[0]?.productNameSnapshot, product.name);
    assert.equal(frozen.items[0]?.productModelSnapshot, product.model);
    assert.equal(
      (
        await listExceptionPackages(db, {
          page: 1,
          pageSize: 20,
          productKeyword: '改名后的商品',
          sortBy: 'date',
          direction: 'desc',
        })
      ).total,
      0,
      '关键词不得匹配当前主数据新名',
    );

    // P62-A7：%/_/\ 按字面匹配；同时命中快照名/编码/规格快照。
    await db.run(
      "UPDATE exception_packages SET product_name_snapshot='100%纯腈纶_A\\\\B',product_model_snapshot='规格%_A' WHERE id=?",
      [created.id],
    );
    for (const keyword of ['%', '_', '\\', '100%纯', '规格%_A', 'ACR-032']) {
      const matched = await listExceptionPackages(db, {
        page: 1,
        pageSize: 20,
        productKeyword: keyword,
        sortBy: 'date',
        direction: 'desc',
      });
      assert.equal(matched.total, 1, `关键词 ${keyword} 应按字面命中 1 行`);
    }
    assert.equal(
      (
        await listExceptionPackages(db, {
          page: 1,
          pageSize: 20,
          productKeyword: '纯腈纶',
          sortBy: 'date',
          direction: 'desc',
        })
      ).total,
      1,
    );
    assert.equal(
      (
        await listExceptionPackages(db, {
          page: 1,
          pageSize: 20,
          productKeyword: '不存在',
          sortBy: 'date',
          direction: 'desc',
        })
      ).total,
      0,
    );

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
      (error: { code?: string; status?: number; message?: string }) =>
        error.code === 'EXCEPTION_PACKAGE_VOIDED' && error.status === 409 && /已作废/.test(String(error.message)),
    );
    const audit = await db.get(
      "SELECT COUNT(*) AS n FROM operation_log WHERE target_id=? AND action IN ('exception_package.create','exception_package.void')",
      [created.id],
    );
    assert.equal(Number(audit?.n), 2);
    const voidAudit = await db.get(
      "SELECT before_json,after_json FROM operation_log WHERE target_id=? AND action='exception_package.void'",
      [created.id],
    );
    const beforeJson = JSON.parse(String(voidAudit?.before_json));
    const afterJson = JSON.parse(String(voidAudit?.after_json));
    for (const key of [
      'number',
      'businessDate',
      'ownerName',
      'warehouseName',
      'productNameSnapshot',
      'productModelSnapshot',
      'batchNo',
      'grade',
      'packages',
      'reason',
      'remark',
      'status',
      'createdBy',
      'createdAt',
    ])
      assert.ok(key in beforeJson, `作废 before 应含完整原行字段 ${key}`);
    assert.equal(beforeJson.status, 'active');
    assert.equal(afterJson.status, 'voided');
    assert.equal(afterJson.voidReason, '登记错误');
    assert.equal(afterJson.voidedBy, 'owner');
    assert.ok(afterJson.voidedAt);
    const voidChanges = auditChanges('exception_package.void', voidAudit?.before_json, voidAudit?.after_json);
    assert.ok(
      voidChanges.some(
        (change) => change.field === 'status' && change.before === '已登记' && change.after === '已作废',
      ),
      '审计状态按中文显示',
    );
    assert.ok(
      voidChanges.some((change) => change.field === 'voidReason' && change.after === '登记错误'),
      '作废原因可见',
    );
    assert.ok(
      voidChanges.some((change) => change.field === 'voidedBy' && change.after === 'owner'),
      '作废人可见',
    );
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

test('P17-E1 异常包台账日期/货主/仓库/原因/关键词/状态筛选：有效包数与筛选条数独立', async () => {
  const { db, dispose } = await fixture();
  try {
    const product = await productIdentity(db);
    const before = await fingerprint(db);
    const base = {
      ownerCode: product.owner_code,
      warehouseCode: 'DEMO-WH',
      productCode: 'ACR-032',
      remark: null,
    };
    const first = await createExceptionPackage(
      db,
      { ...base, packages: 2, reason: 'damaged', businessDate: '2026-01-01' },
      randomUUID(),
      actor,
    );
    await createExceptionPackage(
      db,
      { ...base, packages: 3, reason: 'wet', businessDate: today },
      randomUUID(),
      actor,
    );
    const voided = await createExceptionPackage(
      db,
      { ...base, packages: 5, reason: 'contaminated', businessDate: today },
      randomUUID(),
      actor,
    );
    await voidExceptionPackage(db, voided.id, { reason: 'P17 作废核对' }, randomUUID(), actor);
    type PackageFilters = Omit<
      Partial<ExceptionPackageQuery>,
      'page' | 'pageSize' | 'sortBy' | 'direction'
    >;
    const list = ({ productKeyword = '', ...extra }: PackageFilters = {}) =>
      listExceptionPackages(db, {
        page: 1,
        pageSize: 20,
        productKeyword,
        sortBy: 'date',
        direction: 'desc',
        ...extra,
      });
    const all = await list();
    assert.equal(all.total, 3, '当前筛选条数含已作废');
    assert.equal(all.summary.packages, 5, '有效包数只计未作废行 2+3');
    assert.deepEqual(Object.keys(all.summary), ['packages'], '不提供状态分布，也不得由当前页推算');
    assert.equal('activeCount' in all.summary || 'voidedCount' in all.summary, false);
    const active = await list({ status: 'active' });
    assert.equal(active.total, 2);
    assert.equal(active.summary.packages, 5);
    const voidedTab = await list({ status: 'voided' });
    assert.equal(voidedTab.total, 1);
    assert.equal(voidedTab.summary.packages, 0, '已作废页签有效包数为 0');
    assert.equal(voidedTab.items[0]?.voidReason, 'P17 作废核对');
    assert.equal((await list({ reason: 'damaged' })).total, 1);
    assert.equal((await list({ reason: 'damaged' })).summary.packages, 2);
    const range = await list({ dateFrom: '2026-01-02' });
    assert.equal(range.total, 2);
    assert.equal(range.summary.packages, 3, '范围内有效包数仍排除已作废行');
    const early = await list({ dateTo: '2026-01-01' });
    assert.equal(early.total, 1);
    assert.equal(early.items[0]?.id, first.id);
    assert.equal((await list({ ownerCode: product.owner_code })).total, 3);
    assert.equal((await list({ warehouseCode: 'DEMO-WH' })).total, 3);
    assert.equal((await list({ productKeyword: 'ACR-032' })).total, 3);
    assert.equal((await list({ productKeyword: '不存在的商品' })).total, 0);
    assert.deepEqual(await fingerprint(db), before, '异常包筛选/作废不改库存与流水');
    console.log('P17_E1 filters=6 total=3 active=2 voided=1 valid_packages=5 voided_packages=0 no_status_distribution');
  } finally {
    await dispose();
  }
});

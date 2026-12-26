import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture, actor } from './fixture.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { p62Ready, stockReadTable } from '../src/db/schema-support.ts';
import {
  createExceptionPackage,
  listExceptionPackages,
  voidExceptionPackage,
} from '../src/features/exception-packages/service.ts';

type Db = Awaited<ReturnType<typeof fixture>>['db'];

async function fingerprint(db: Db) {
  const table = await stockReadTable(db);
  return db.get(`SELECT
    (SELECT COUNT(*) FROM ${table}) AS stockRows,
    (SELECT COALESCE(SUM(packages),0) FROM ${table}) AS packages,
    (SELECT COUNT(*) FROM stock_journal) AS journalRows,
    (SELECT COUNT(*) FROM stock_buckets) AS bucketRows,
    (SELECT COUNT(*) FROM inventory_operations) AS operations`);
}
async function columns(db: Db, table: string): Promise<string[]> {
  return (
    await db.all(
      `SELECT column_name AS name FROM information_schema.columns
       WHERE table_schema=DATABASE() AND table_name=? ORDER BY ordinal_position`,
      [table],
    )
  ).map((row) => String(row.name));
}

/** P6-2 057：up 加列+回填、down 只删列、再 up 恢复；旧库（056）异常包三接口 409 不 500。 */
test('P6-2 057 up/down：规格快照回填、旧库 409、零库存副作用', async () => {
  const origin = 'http://127.0.0.1:5173';
  const c = await fixture('056_p53_catalog_owner_scope');
  try {
    const product = (await c.db.get(
      "SELECT id,owner_code,name FROM master_products WHERE code='ACR-032'",
    )) as { id: string; owner_code: string; name: string };
    await c.db.run("UPDATE master_products SET model='057回填规格' WHERE code='ACR-032'");
    const id = randomUUID();
    await c.db.run(
      `INSERT INTO exception_packages(id,number,owner_code,warehouse_code,product_id,product_code,
        product_name_snapshot,batch_id,batch_no_snapshot,grade,packages,reason_code,business_date,remark,
        created_by,created_at,updated_at)
       VALUES(?,?,?,'DEMO-WH',?,'ACR-032',?,NULL,NULL,NULL,2,'damaged','2026-12-01',NULL,'owner',
        UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [id, 'YC-056-1', product.owner_code, product.id, product.name],
    );
    const before = await fingerprint(c.db);

    // 旧库（未应用 057）：列表/登记/作废均 409，不 500。
    assert.equal(await p62Ready(c.db), false);
    for (const call of [
      () =>
        listExceptionPackages(c.db, {
          page: 1,
          pageSize: 20,
          productKeyword: '',
          sortBy: 'date',
          direction: 'desc',
        }),
      () =>
        createExceptionPackage(
          c.db,
          {
            ownerCode: product.owner_code,
            warehouseCode: 'DEMO-WH',
            productCode: 'ACR-032',
            packages: 1,
            reason: 'damaged',
            businessDate: '2026-12-01',
            remark: null,
          },
          randomUUID(),
          actor,
        ),
      () => voidExceptionPackage(c.db, id, { reason: '旧库作废' }, randomUUID(), actor),
    ])
      await assert.rejects(call, { code: 'SCHEMA_NOT_MIGRATED', status: 409 });

    const web = request.agent(c.app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const blocked = await web.get('/api/v1/exception-packages').set('Origin', origin).expect(409);
    assert.equal(blocked.body.code, 'SCHEMA_NOT_MIGRATED');
    // R1 F25/F26 安全错误合同：统一通用安全文案，不暴露迁移编号/内部细节。
    assert.equal(blocked.body.message, '该功能暂未就绪，系统还需完成升级后才能使用，请联系管理员处理');
    assert.doesNotMatch(String(blocked.body.message), /迁移|057/);

    // up：加列 + 按当前 master_products.model 回填历史行。
    await migrateUp(c.db);
    assert.equal(
      (await c.db.get("SELECT state FROM schema_migrations WHERE id='057_p62_exception_model_snapshot'"))?.state,
      'applied',
    );
    assert.ok((await columns(c.db, 'exception_packages')).includes('product_model_snapshot'));
    assert.equal(
      (await c.db.get('SELECT product_model_snapshot AS model FROM exception_packages WHERE id=?', [id]))?.model,
      '057回填规格',
    );
    assert.equal(await p62Ready(c.db), true);
    const listed = await listExceptionPackages(c.db, {
      page: 1,
      pageSize: 20,
      productKeyword: '057回填规格',
      sortBy: 'date',
      direction: 'desc',
    });
    assert.equal(listed.total, 1);
    assert.equal(listed.items[0]?.productNameSnapshot, product.name);
    assert.equal(listed.items[0]?.productModelSnapshot, '057回填规格');

    // down：只删列，不删台账行；再 up 重新回填。
    await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(c.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(c.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    await migrateDown(c.db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
    await migrateDown(c.db); // 064 计费（空表、空柜型，结构回退）
    await migrateDown(c.db); // 063 B9 print (empty)
    await migrateDown(c.db); // 062 P24 目录（空结构回退）
    await migrateDown(c.db); // 061 P21 出库趟次柜号（空证据，结构回退）
    await migrateDown(c.db); // 060 P19 通用显示方案（空表、无重量来源）
    await migrateDown(c.db); // 059 P12-1 小程序绑定（空表）
    await migrateDown(c.db); // 058 P11 业务字典/导入扩展（空字典）
    await migrateDown(c.db);
    assert.equal(await c.db.get("SHOW COLUMNS FROM exception_packages LIKE 'product_model_snapshot'"), undefined);
    assert.ok(await c.db.get('SELECT id FROM exception_packages WHERE id=?', [id]), 'down 不得删除台账行');
    assert.equal(await p62Ready(c.db), false);
    await migrateUp(c.db);
    assert.equal(
      (await c.db.get('SELECT product_model_snapshot AS model FROM exception_packages WHERE id=?', [id]))?.model,
      '057回填规格',
    );
    assert.deepEqual(await fingerprint(c.db), before, '057 up/down 不得改变库存/流水/桶/操作');
    console.log('P62_057 up=column+backfill down=column_only replay=backfill old_db=409 fingerprint=unchanged');
  } finally {
    await c.dispose();
  }
});

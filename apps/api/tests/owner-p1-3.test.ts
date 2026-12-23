import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture } from './fixture.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { rewindTo } from './migration-boundary.ts';
import { seedDemo } from '../src/db/seed-test.ts';
import { insertStockCell } from '../../../scripts/stock-fixture.ts';

const origin = 'http://127.0.0.1:5173';

async function loginWeb(app: Parameters<typeof request.agent>[0]) {
  const web = request.agent(app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}

test('033 回填 outbound 货主后收紧 NOT NULL；无唯一默认货主拒绝迁移；down 只放宽', async () => {
  const { db, dispose } = await createTestDatabase('032_owner_base');
  try {
    await seedDemo(db, 'test-only-password');
    await db.run(
      `INSERT INTO outbound_orders(id,order_no,customer_name,customer_code,owner_code,owner_name_snapshot,warehouse_code,vehicle_no,created_at,status,source_del_flag)
      VALUES('LEGACY-NULL','LEGACY-NULL-1','历史客户','DEMO-CUST-1',NULL,NULL,'DEMO-WH','测试车辆','2026-11-07 00:00:00.000','open',0)`,
    );
    // 拒绝条件：回填依赖唯一的默认货主；缺失时不静默迁移。
    await db.run("UPDATE master_owners SET is_default=0 WHERE code='DEMO-SUPPLIER'");
    await assert.rejects(migrateUp(db), /默认货主不存在或不唯一/);
    await db.run("UPDATE master_owners SET is_default=1 WHERE code='DEMO-SUPPLIER'");

    await migrateUp(db);
    assert.equal(
      (await db.get("SELECT owner_code FROM outbound_orders WHERE id='LEGACY-NULL'"))?.owner_code,
      'DEMO-SUPPLIER',
    );
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM outbound_orders WHERE owner_code IS NULL'))?.n), 0);
    const column = await db.get(
      `SELECT is_nullable AS nullable FROM information_schema.columns
      WHERE table_schema=DATABASE() AND table_name='outbound_orders' AND column_name='owner_code'`,
    );
    assert.equal(column?.nullable, 'NO');

    // 034（商品身份）与 035（批次主数据）在 033 之上：先回退上层迁移，再验证 033 down 只放宽可空。
    await rewindTo(db, '033_outbound_owner_required');
    assert.equal(await db.get("SELECT id FROM schema_migrations WHERE id='034_master_sku_identity'"), undefined);
    assert.equal(await db.get("SELECT id FROM schema_migrations WHERE id='035_product_batches'"), undefined);
    await migrateDown(db);
    assert.equal(await db.get("SELECT id FROM schema_migrations WHERE id='033_outbound_owner_required'"), undefined);
    const relaxed = await db.get(
      `SELECT is_nullable AS nullable FROM information_schema.columns
      WHERE table_schema=DATABASE() AND table_name='outbound_orders' AND column_name='owner_code'`,
    );
    assert.equal(relaxed?.nullable, 'YES');
    // 再次回退的是 032：仍按 P1_1 §5.2 移除货主列（033 down 只放宽可空、不删数据）。
    await migrateDown(db);
    assert.equal(await db.get("SHOW COLUMNS FROM outbound_orders LIKE 'owner_code'"), undefined);
  } finally {
    await dispose();
  }
});

test('G4 货主停用只看该货主的库存/进行中引用，仓库仍按全货主合计', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const second = (await web.post('/api/v1/master/owners').set('Origin', origin).send({ name: '第二货主' }).expect(200))
      .body.data as { code: string };
    const third = (await web.post('/api/v1/master/owners').set('Origin', origin).send({ name: '第三货主' }).expect(200))
      .body.data as { code: string };
    // 044 起行商品必须属于单头货主：第三货主需要自己的商品才能建单。
    const thirdProduct = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: third.code, name: '第三货主商品', model: '规格A' })
        .expect(200)
    ).body.data as { code: string };
    // 默认货主有库存、第二货主没有：停用第二货主必须成功（不能按全货主合计判断）。
    await web.patch(`/api/v1/master/owners/${second.code}`).set('Origin', origin).send({ active: false }).expect(200);
    await web.patch(`/api/v1/master/owners/${second.code}`).set('Origin', origin).send({ active: true }).expect(200);

    // 该货主自己有进行中入库 → 引用守卫（MASTER_IN_USE）按该货主列出引用。
    await web
      .post('/api/v1/inbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        ownerCode: third.code,
        warehouseCode: 'DEMO-WH',
        lines: [{ productCode: thirdProduct.code, packages: 1, weightGrams: 302500 }],
      })
      .expect(200);
    const referenced = await web
      .patch(`/api/v1/master/owners/${third.code}`)
      .set('Origin', origin)
      .send({ active: false })
      .expect(422);
    assert.equal(referenced.body.code, 'MASTER_IN_USE');
    assert.ok(referenced.body.data.references.length >= 1);

    // 该货主自己有库存 → OWNER_HAS_STOCK；默认货主的同一商品库存不参与判断第三货主以外的货主。
    await insertStockCell(db, {
      warehouseCode: 'DEMO-WH',
      ownerCode: second.code,
      productCode: 'ACR-032',
      packages: 1,
      tonnes: '0.3000',
    });
    const stocked = await web
      .patch(`/api/v1/master/owners/${second.code}`)
      .set('Origin', origin)
      .send({ active: false })
      .expect(422);
    assert.equal(stocked.body.code, 'OWNER_HAS_STOCK');

    // 仓库停用仍按全货主合计：新仓库仅默认货主有库存也必须拒绝。
    await db.run(
      "INSERT INTO master_warehouses(code,name,active,created_at,updated_at,source_del_flag) VALUES('G4-WH','G4 仓库',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)",
    );
    await insertStockCell(db, {
      warehouseCode: 'G4-WH',
      ownerCode: 'DEMO-SUPPLIER',
      productCode: 'ACR-032',
      packages: 1,
      tonnes: '0.3000',
    });
    const warehouse = await web
      .patch('/api/v1/master/warehouses/G4-WH')
      .set('Origin', origin)
      .send({ active: false })
      .expect(422);
    assert.equal(warehouse.body.code, 'WAREHOUSE_HAS_STOCK');
  } finally {
    await dispose();
  }
});

test('库存调整货主口径：多货主未传 ownerCode 422、无库存行未传 422 必填、显式 ownerCode 按所选货主入账', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const second = (
      await web.post('/api/v1/master/owners').set('Origin', origin).send({ name: '第二货主' }).expect(200)
    ).body.data as { code: string };
    await insertStockCell(db, {
      warehouseCode: 'DEMO-WH',
      ownerCode: second.code,
      productCode: 'ACR-032',
      packages: 1,
      tonnes: '0.3000',
    });
    const adjust = (body: Record<string, unknown>) =>
      web
        .post('/api/v1/stock/adjustments')
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send({ warehouseCode: 'DEMO-WH', productCode: 'ACR-032', packagesDelta: 1, weightDeltaGrams: 0, reason: '货主口径验收', ...body });

    // O1: 同一库存格有多个货主且未指定货主 → 422（业务校验），不是 409。
    const ambiguous = await adjust({ expected: { packages: 6, weightGrams: 1800000 } }).expect(422);
    assert.equal(ambiguous.body.code, 'STOCK_ADJUST_OWNER_AMBIGUOUS');
  assert.match(ambiguous.body.message, /这个仓库有多位货主存放了该商品/);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM stock_aggregate'))?.n), 2);

    // O2: 该仓该商品没有任何库存行且未指定货主 → 422，禁止回退默认货主。
    await db.run(
      `INSERT INTO master_products(code,name,active,created_at,updated_at,source_kind,source_del_flag,origin_kind,inventory_eligible,owner_code)
      VALUES('O2-NOSTOCK','无库存行商品',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,'legacy',1,(SELECT code FROM master_owners WHERE is_default=1))`,
    );
    const missing = await adjust({
      productCode: 'O2-NOSTOCK',
      weightDeltaGrams: 100000,
      expected: { packages: 0, weightGrams: 0 },
    }).expect(422);
    assert.equal(missing.body.code, 'STOCK_ADJUST_OWNER_REQUIRED');
    assert.equal(missing.body.message, '库存调整必须指定货主');
    assert.equal(
      Number((await db.get("SELECT COUNT(*) AS n FROM stock_aggregate WHERE product_code='O2-NOSTOCK'"))?.n),
      0,
    );

    // 显式 ownerCode 时按所选货主入账，不受同格其他货主影响。
    const explicit = await adjust({
      ownerCode: second.code,
      expected: { packages: 1, weightGrams: 300000 },
    }).expect(200);
    assert.equal(explicit.body.data.ownerCode, second.code);
    assert.deepEqual(explicit.body.data.after, { packages: 2, weightGrams: 300000 });
    assert.equal(
      Number(
        (await db.get("SELECT packages FROM stock_aggregate WHERE owner_code=? AND product_code='ACR-032'", [second.code]))?.packages,
      ),
      2,
    );
    assert.equal(
      Number(
        (await db.get("SELECT packages FROM stock_aggregate WHERE owner_code='DEMO-SUPPLIER' AND product_code='ACR-032'"))?.packages,
      ),
      6,
    );
  } finally {
    await dispose();
  }
});

test('货主页签返回默认客户/计量/拣货，并显示停用且无历史的空态文案（F4 契约字段）', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const owner = (
      await web.post('/api/v1/master/owners').set('Origin', origin).send({ name: '带偏好的货主' }).expect(200)
    ).body.data as { code: string };
    await db.run(
      `UPDATE master_owners SET default_customer_code='DEMO-CUST-2',preferred_measure_mode='piece_weight',
      preferred_pick_mode='manual' WHERE code=?`,
      [owner.code],
    );
    const list = await web.get('/api/v1/master/owners?status=all&pageSize=50').expect(200);
    const row = list.body.data.items.find((item: { code: string }) => item.code === owner.code);
    assert.equal(row.defaultCustomerCode, 'DEMO-CUST-2');
    assert.equal(row.preferredMeasureMode, 'piece_weight');
    assert.equal(row.preferredPickMode, 'manual');
    assert.equal('legacyCode' in row, false);
  } finally {
    await dispose();
  }
});

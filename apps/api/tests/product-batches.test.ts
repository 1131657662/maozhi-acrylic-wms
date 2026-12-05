import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture } from './fixture.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { seedDemo } from '../src/db/seed-test.ts';
import { stockReadTable } from '../src/db/schema-support.ts';
import { rewindTo } from './migration-boundary.ts';

const origin = 'http://127.0.0.1:5173';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loginWeb(app: Parameters<typeof request.agent>[0]) {
  const web = request.agent(app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}

async function businessCounts(db: import('../src/db/mysql.ts').Database) {
  const table = await stockReadTable(db);
  return db.get(`SELECT
    (SELECT COUNT(*) FROM master_products) products,
    (SELECT COUNT(*) FROM inbound_receipts) inbound,
    (SELECT COUNT(*) FROM outbound_orders) outbound,
    (SELECT COUNT(*) FROM ${table}) stock,
    (SELECT COUNT(*) FROM stock_journal) journal,
    (SELECT COALESCE(SUM(packages),0) FROM ${table}) packages,
    (SELECT COALESCE(SUM(weight_tonnes),0) FROM ${table}) tonnes`);
}

async function documentCounts(db: import('../src/db/mysql.ts').Database) {
  const table = await stockReadTable(db);
  return db.get(`SELECT
    (SELECT COUNT(*) FROM inbound_receipts) inbound,
    (SELECT COUNT(*) FROM inbound_lines) inbound_lines,
    (SELECT COUNT(*) FROM outbound_orders) outbound,
    (SELECT COUNT(*) FROM outbound_lines) outbound_lines,
    (SELECT COUNT(*) FROM ${table}) stock,
    (SELECT COALESCE(SUM(packages),0) FROM ${table}) stock_packages`);
}

test('P2-2 035 建 product_batches：唯一键/复合外键/索引就位，库存与单据计数不变，down 守卫与再迁移可用', async () => {
  const { db, dispose } = await createTestDatabase('034_master_sku_identity');
  try {
    await seedDemo(db, 'test-only-password');
    const before = await businessCounts(db);
    await migrateUp(db);
    const columns = await db.all(
      `SELECT column_name AS name FROM information_schema.columns
      WHERE table_schema=DATABASE() AND table_name='product_batches' ORDER BY ordinal_position`,
    );
    assert.deepEqual(
      columns.map((row) => row.name),
      ['id', 'owner_code', 'product_id', 'batch_no', 'production_date', 'origin_place', 'active', 'memo', 'created_at', 'updated_at', 'custom_fields'],
    );
    const unique = await db.get(
      `SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index) AS cols FROM information_schema.statistics
      WHERE table_schema=DATABASE() AND table_name='product_batches' AND index_name='batch_identity_uq'`,
    );
    assert.equal(unique?.cols, 'owner_code,product_id,batch_no');
    const fks = await db.all(
      `SELECT constraint_name AS name FROM information_schema.table_constraints
      WHERE table_schema=DATABASE() AND table_name='product_batches' AND constraint_type='FOREIGN KEY'`,
    );
    assert.deepEqual(fks.map((row) => row.name).sort(), ['batch_owner_fk', 'batch_product_owner_fk']);
    // P2 不碰单据行：本测试只验 035；批次表永远不存 grade（等级落单据行/桶层）。
    // 单据行 batch_id/grade/measure_mode 由 042（P3-3a）落地，本测试按「最新迁移」断言其存在。
    const boundary = await db.get(
      `SELECT
        (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
          AND table_name='product_batches' AND column_name='grade') AS grade,
        (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
          AND table_name='inbound_lines' AND column_name='measure_mode') AS inbound_measure_mode,
        (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
          AND table_name='outbound_lines' AND column_name='measure_mode') AS outbound_measure_mode`,
    );
    assert.equal(Number(boundary?.grade), 0);
    assert.equal(Number(boundary?.inbound_measure_mode), 1);
    assert.equal(Number(boundary?.outbound_measure_mode), 1);
    assert.deepEqual(await businessCounts(db), before);

    const product = (await db.get("SELECT id,owner_code FROM master_products WHERE code='ACR-032'"))!,
      productId = String(product.id),
      productOwner = String(product.owner_code);
    // 复合外键：货主与商品货主不一致时库层直接拒绝（API 校验之外的兜底）。
    await db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at)
      VALUES('OWNER-OTHER','另一货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    );
    await assert.rejects(
      db.run(
        `INSERT INTO product_batches(id,owner_code,product_id,batch_no,created_at,updated_at)
        VALUES(UUID(),'OWNER-OTHER',?,'B-X',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
        [productId],
      ),
      /foreign key/i,
    );
    const id = randomUUID();
    await db.run(
      `INSERT INTO product_batches(id,owner_code,product_id,batch_no,created_at,updated_at)
      VALUES(?,?,?,'B-1',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [id, productOwner, productId],
    );
    // 批号同货主同商品唯一：重复插入被唯一键拦下。
    await assert.rejects(
      db.run(
        `INSERT INTO product_batches(id,owner_code,product_id,batch_no,created_at,updated_at)
        VALUES(UUID(),?,?,'B-1',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
        [productOwner, productId],
      ),
      /Duplicate entry/i,
    );
    // down 守卫：已有批次是业务数据，拒绝回退并保留证据。
    // 036 已是更新迁移，先显式回退到 035 再验证 035 的 down 守卫（只改测试顺序，不改产品逻辑）。
    await rewindTo(db, '035_product_batches');
    await assert.rejects(migrateDown(db), /product_batches/);
    await db.run('DELETE FROM product_batches WHERE id=?', [id]);
    await migrateDown(db);
    assert.equal(
      Number(
        (
          await db.get(`SELECT COUNT(*) AS n FROM information_schema.tables
          WHERE table_schema=DATABASE() AND table_name='product_batches'`)
        )?.n,
      ),
      0,
    );
    assert.equal(
      Number(
        (
          await db.get(`SELECT COUNT(*) AS n FROM information_schema.statistics
          WHERE table_schema=DATABASE() AND table_name='master_products'
            AND index_name='product_owner_identity_uq'`)
        )?.n,
      ),
      0,
    );
    assert.deepEqual(await businessCounts(db), before);
    await migrateUp(db);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM product_batches'))?.n), 0);
    console.log('P2_2_MIGRATION_035', JSON.stringify({ columns: columns.length, fks: fks.length, fingerprint: before }));
  } finally {
    await dispose();
  }
});

test('P2-2 批次建档：货主必须等于商品货主，批号同货主同商品唯一，不同货主/不同商品可复用', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const documentsBefore = await documentCounts(db);
    const productA = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: 'DEMO-SUPPLIER', name: '批次商品甲', model: '1.5dtex * 38mm' })
        .expect(200)
    ).body.data;
    const ownerB = (
      await web.post('/api/v1/master/owners').set('Origin', origin).send({ name: '第二货主' }).expect(200)
    ).body.data;
    const productB = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: ownerB.code, name: '批次商品乙', model: '2.2dtex * 51mm' })
        .expect(200)
    ).body.data;
    const create = (body: Record<string, unknown>) =>
      web.post('/api/v1/master/batches').set('Origin', origin).send(body);
    const first = (
      await create({
        ownerCode: 'DEMO-SUPPLIER',
        productId: productA.id,
        batchNo: 'B-2026-01',
        productionDate: '2026-11-01',
        originPlace: '上海',
        memo: '合成验收',
      }).expect(200)
    ).body.data;
    assert.match(String(first.id), UUID);
    assert.equal(first.ownerName, '合成货主');
    assert.equal(first.productId, productA.id);
    assert.equal(first.productName, '批次商品甲');
    assert.equal(first.productModel, '1.5dtex * 38mm');
    assert.equal(first.productionDate, '2026-11-01');
    assert.equal(first.originPlace, '上海');
    assert.equal(first.active, true);
    // 内部 UUID 只用于关联，接口不回传商品内部 code 字段。
    assert.equal('productCode' in first, false);
    assert.deepEqual(Object.keys(first).sort(), [
      'active',
      'batchNo',
      'customFields',
      'id',
      'memo',
      'originPlace',
      'ownerCode',
      'ownerName',
      'productId',
      'productModel',
      'productName',
      'productionDate',
      'updatedAt',
    ]);

    // 同货主同商品重复批号 422。
    const duplicate = await create({ ownerCode: 'DEMO-SUPPLIER', productId: productA.id, batchNo: 'B-2026-01' }).expect(
      422,
    );
    assert.equal(duplicate.body.code, 'BATCH_EXISTS');
    assert.match(String(duplicate.body.message), /相同批号/);

    // 同货主不同商品、不同货主同批号都可建（身份 = 货主 + 商品 + 批号）。
    const productA2 = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: 'DEMO-SUPPLIER', name: '批次商品丙', model: '3.3dtex' })
        .expect(200)
    ).body.data;
    await create({ ownerCode: 'DEMO-SUPPLIER', productId: productA2.id, batchNo: 'B-2026-01' }).expect(200);
    await create({ ownerCode: ownerB.code, productId: productB.id, batchNo: 'B-2026-01' }).expect(200);
    // 商品属于别的货主时即使批号不同也 422（货主必须等于商品货主）。
    const crossOwner = await create({ ownerCode: 'DEMO-SUPPLIER', productId: productB.id, batchNo: 'B-2026-09' }).expect(
      422,
    );
    assert.equal(crossOwner.body.code, 'BATCH_OWNER_MISMATCH');

    // 货主必须等于商品货主。
    const mismatch = await create({ ownerCode: ownerB.code, productId: productA.id, batchNo: 'B-2026-02' }).expect(422);
    assert.equal(mismatch.body.code, 'BATCH_OWNER_MISMATCH');
    assert.match(String(mismatch.body.message), /货主必须与商品/);

    // 不存在的商品 / 空批号 / 非法生产日期。
    await create({ ownerCode: 'DEMO-SUPPLIER', productId: randomUUID(), batchNo: 'B-2026-03' }).expect(404);
    await create({ ownerCode: 'DEMO-SUPPLIER', productId: productA.id, batchNo: '  ' }).expect(422);
    await create({ ownerCode: 'DEMO-SUPPLIER', productId: productA.id, batchNo: 'B-2026-04', productionDate: '2026-13-40' }).expect(
      422,
    );

    // 商品停用后不能再新建批次；已存在的批次不受影响。
    const productC = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: 'DEMO-SUPPLIER', name: '批次商品丁', model: '4.4dtex' })
        .expect(200)
    ).body.data;
    await web
      .patch(`/api/v1/master/products/${productC.code}`)
      .set('Origin', origin)
      .send({ active: false })
      .expect(200);
    const inactive = await create({ ownerCode: 'DEMO-SUPPLIER', productId: productC.id, batchNo: 'B-2026-05' }).expect(422);
    assert.equal(inactive.body.code, 'BATCH_PRODUCT_INACTIVE');

    // P2 不写单据行、不碰库存：建档前后单据与库存计数不变。
    assert.deepEqual(await documentCounts(db), documentsBefore);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM product_batches'))?.n), 3);
    assert.ok(
      await db.get('SELECT action FROM operation_log WHERE action=? AND target_id=?', [
        'product-batch.create',
        first.id,
      ]),
    );
    console.log(
      'P2_2_BATCH_CREATE',
      JSON.stringify({ batch: first.id, mismatch: mismatch.body.code, batches: 3 }),
    );
  } finally {
    await dispose();
  }
});

test('P2-2 批次编辑/停用：货主与商品不可改，批号唯一，停用后不再出现在启用筛选，历史仍可读', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const product = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: 'DEMO-SUPPLIER', name: '批次编辑商品', model: '1.7dtex' })
        .expect(200)
    ).body.data;
    const ownerB = (
      await web.post('/api/v1/master/owners').set('Origin', origin).send({ name: '编辑第二货主' }).expect(200)
    ).body.data;
    const create = (batchNo: string) =>
      web
        .post('/api/v1/master/batches')
        .set('Origin', origin)
        .send({ ownerCode: 'DEMO-SUPPLIER', productId: product.id, batchNo })
        .expect(200);
    const first = (await create('E-1')).body.data;
    const second = (await create('E-2')).body.data;
    const patch = (id: string, body: Record<string, unknown>) =>
      web.patch(`/api/v1/master/batches/${id}`).set('Origin', origin).send(body);

    // 改成已存在的批号 422；改成新批号成功并留审计。
    const dup = await patch(first.id, { batchNo: 'E-2' }).expect(422);
    assert.equal(dup.body.code, 'BATCH_EXISTS');
    const renamed = (await patch(first.id, { batchNo: 'E-1A', memo: '', originPlace: '' }).expect(200)).body.data;
    assert.equal(renamed.batchNo, 'E-1A');
    assert.equal(renamed.memo, null);
    assert.equal(renamed.originPlace, null);

    // 货主与商品是身份组成：不可改。
    const ownerChange = await patch(first.id, { ownerCode: ownerB.code }).expect(422);
    assert.equal(ownerChange.body.code, 'BATCH_OWNER_IMMUTABLE');
    const productChange = await patch(first.id, { productId: randomUUID() }).expect(422);
    assert.equal(productChange.body.code, 'BATCH_PRODUCT_IMMUTABLE');

    // 生产日期可空、可清空。
    const dated = (await patch(first.id, { productionDate: '2026-10-01' }).expect(200)).body.data;
    assert.equal(dated.productionDate, '2026-10-01');
    const cleared = (await patch(first.id, { productionDate: null }).expect(200)).body.data;
    assert.equal(cleared.productionDate, null);

    // 停用：不删除、历史可读；启用筛选不再返回。
    const disabled = (await patch(second.id, { active: false }).expect(200)).body.data;
    assert.equal(disabled.active, false);
    const activeList = (await web.get('/api/v1/master/batches?status=active&pageSize=200').expect(200)).body.data;
    assert.equal(
      activeList.items.some((row: { id: string }) => row.id === second.id),
      false,
    );
    const all = (await web.get('/api/v1/master/batches?status=all&pageSize=200').expect(200)).body.data;
    assert.equal(
      all.items.some((row: { id: string }) => row.id === second.id),
      true,
    );
    const detail = (await web.get(`/api/v1/master/batches/${second.id}`).expect(200)).body.data;
    assert.equal(detail.active, false);
    // 没有物理删除接口。
    await web.delete(`/api/v1/master/batches/${second.id}`).set('Origin', origin).expect(404);
    assert.ok(
      await db.get('SELECT action FROM operation_log WHERE action=? AND target_id=?', [
        'product-batch.update',
        second.id,
      ]),
    );
    console.log('P2_2_BATCH_UPDATE', JSON.stringify({ renamed: renamed.batchNo, disabled: detail.id }));
  } finally {
    await dispose();
  }
});

test('P2-2 批次列表筛选：货主/商品品名规格/批号/生产日期区间，且商品与货主名称只显示中文', async () => {
  const { app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const ownerB = (
      await web.post('/api/v1/master/owners').set('Origin', origin).send({ name: '筛选第二货主' }).expect(200)
    ).body.data;
    const productA = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: 'DEMO-SUPPLIER', name: '筛选甲', model: '1.1dtex' })
        .expect(200)
    ).body.data;
    const productB = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: ownerB.code, name: '筛选乙', model: '9.9dtex' })
        .expect(200)
    ).body.data;
    const create = (ownerCode: string, productId: string, batchNo: string, productionDate: string) =>
      web
        .post('/api/v1/master/batches')
        .set('Origin', origin)
        .send({ ownerCode, productId, batchNo, productionDate })
        .expect(200);
    await create('DEMO-SUPPLIER', productA.id, 'F-001', '2026-01-10');
    await create('DEMO-SUPPLIER', productA.id, 'F-002', '2026-05-20');
    await create(ownerB.code, productB.id, 'F-001', '2026-09-30');

    const list = async (query: string) =>
      (await web.get(`/api/v1/master/batches?${query}&pageSize=200`).expect(200)).body.data.items as {
        batchNo: string;
        ownerName: string;
        productName: string;
        productModel: string | null;
      }[];
    assert.equal((await list('owner=' + encodeURIComponent(ownerB.code))).length, 1);
    assert.deepEqual(
      (await list('keyword=筛选甲')).map((row) => row.batchNo).sort(),
      ['F-001', 'F-002'],
    );
    assert.deepEqual(
      (await list('keyword=9.9dtex')).map((row) => `${row.ownerName}/${row.productName}`),
      ['筛选第二货主/筛选乙'],
    );
    assert.deepEqual(
      (await list('batchNo=F-002')).map((row) => row.batchNo),
      ['F-002'],
    );
    assert.deepEqual(
      (await list('productionFrom=2026-05-01&productionTo=2026-09-30')).map((row) => row.batchNo).sort(),
      ['F-001', 'F-002'],
    );
    const page = (await web.get('/api/v1/master/batches?page=1&pageSize=2').expect(200)).body.data;
    assert.equal(page.total, 3);
    assert.equal(page.items.length, 2);
    assert.equal(
      page.items.every((row: { ownerName: string }) => Boolean(row.ownerName)),
      true,
    );
    console.log('P2_2_BATCH_FILTER', JSON.stringify({ total: page.total, owner: ownerB.code }));
  } finally {
    await dispose();
  }
});

test('P2-2 批次建档幂等键：同键同内容返回原批次，同键不同内容 409', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const product = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: 'DEMO-SUPPLIER', name: '幂等批次商品', model: '1.3dtex' })
        .expect(200)
    ).body.data;
    const key = randomUUID();
    const body = { ownerCode: 'DEMO-SUPPLIER', productId: product.id, batchNo: 'I-001' };
    const send = (payload: Record<string, unknown>) =>
      web.post('/api/v1/master/batches').set('Origin', origin).set('Idempotency-Key', key).send(payload);
    const first = (await send(body).expect(200)).body.data;
    const replay = (await send(body).expect(200)).body.data;
    assert.equal(replay.id, first.id);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM product_batches'))?.n), 1);
    const conflict = await send({ ...body, batchNo: 'I-002' }).expect(409);
    assert.equal(conflict.body.code, 'IDEMPOTENCY_CONFLICT');
    console.log('P2_2_BATCH_IDEMPOTENCY', JSON.stringify({ id: first.id, conflict: conflict.body.code }));
  } finally {
    await dispose();
  }
});

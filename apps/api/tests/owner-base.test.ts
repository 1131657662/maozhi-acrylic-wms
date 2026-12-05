import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture } from './fixture.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { rewindTo } from './migration-boundary.ts';
import { seedDemo } from '../src/db/seed-test.ts';

const origin = 'http://127.0.0.1:5173';

async function loginWeb(app: Parameters<typeof request.agent>[0]) {
  const web = request.agent(app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}

test('032 up 建默认货主、回填单据/库存/联系人并打迁移标记，down 仅接受 §5.4 四项差异', async () => {
  const { db, dispose } = await createTestDatabase('031_inbound_line_evidence');
  try {
    await seedDemo(db, 'test-only-password');
    await db.run(
      `INSERT INTO inbound_receipts(id,receipt_no,supplier_code,warehouse_code,created_by,created_at,status,posting_state,business_date)
      VALUES('OWNER-IN','OWNER-IN-001','DEMO-SUPPLIER','DEMO-WH','owner',UTC_TIMESTAMP(3),'pending','pending','2026-11-20')`,
    );
    await db.run(
      `INSERT INTO inbound_lines(id,receipt_id,product_code,packages,weight_tonnes)
      VALUES('OWNER-IN-01','OWNER-IN','ACR-032',1,'0.3000')`,
    );
    await db.run(
      `INSERT INTO party_contacts(id,party_type,supplier_code,name,created_at,updated_at)
      VALUES('11111111-1111-4111-8111-111111111111','supplier','DEMO-SUPPLIER','送货人',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    );
    const before = await db.get(`SELECT
      (SELECT COUNT(*) FROM inbound_receipts) inbound,
      (SELECT COUNT(*) FROM inbound_lines) inboundLines,
      (SELECT COUNT(*) FROM outbound_orders) outbound,
      (SELECT COUNT(*) FROM stock) stock,
      (SELECT COUNT(*) FROM stock_journal) journal,
      (SELECT COUNT(*) FROM party_contacts) contacts,
      (SELECT COALESCE(SUM(packages),0) FROM stock) packages,
      (SELECT COUNT(*) FROM outbound_orders WHERE customer_name='') emptyCustomer`);

    await migrateUp(db);

    const owners = await db.all('SELECT code,name,is_default,legacy_code FROM master_owners ORDER BY is_default DESC,code');
    assert.equal(owners.length, 2);
    const defaultOwner = owners.find((row) => Number(row.is_default) === 1)!;
    assert.equal(defaultOwner.code, 'S0001');
    assert.equal(defaultOwner.name, '默认货主');
    assert.equal(defaultOwner.legacy_code, null);
    const legacy = owners.find((row) => row.code === 'DEMO-SUPPLIER')!;
    assert.equal(legacy.legacy_code, 'DEMO-SUPPLIER');
    assert.equal(Number(legacy.is_default), 0);

    assert.equal((await db.get('SELECT owner_code FROM inbound_receipts WHERE id=?', ['OWNER-IN']))?.owner_code, 'S0001');
    assert.equal(
      (await db.get('SELECT legacy_supplier_code FROM inbound_receipts WHERE id=?', ['OWNER-IN']))?.legacy_supplier_code,
      'DEMO-SUPPLIER',
    );
    assert.equal((await db.get('SELECT owner_code FROM outbound_orders LIMIT 1'))?.owner_code, 'S0001');
    assert.equal((await db.get('SELECT owner_name_snapshot FROM outbound_orders LIMIT 1'))?.owner_name_snapshot, '默认货主');
    assert.deepEqual(await db.all('SELECT DISTINCT owner_code FROM stock_aggregate'), [{ owner_code: 'S0001' }]);
    assert.equal((await db.get('SELECT party_type FROM party_contacts LIMIT 1'))?.party_type, 'owner');
    assert.equal(
      (await db.get('SELECT owner_ref_code FROM party_contacts LIMIT 1'))?.owner_ref_code,
      'DEMO-SUPPLIER',
    );
    assert.equal(
      Number((await db.get('SELECT COUNT(*) AS n FROM stock_aggregate WHERE owner_code<>?', ['S0001']))?.n),
      0,
    );
    const after = await db.get(`SELECT
      (SELECT COUNT(*) FROM inbound_receipts) inbound,
      (SELECT COUNT(*) FROM inbound_lines) inboundLines,
      (SELECT COUNT(*) FROM outbound_orders) outbound,
      (SELECT COUNT(*) FROM stock_aggregate) stock,
      (SELECT COUNT(*) FROM stock_journal) journal,
      (SELECT COUNT(*) FROM party_contacts) contacts,
      (SELECT COALESCE(SUM(packages),0) FROM stock_aggregate) packages,
      (SELECT COUNT(*) FROM outbound_orders WHERE customer_name='') emptyCustomer`);
    assert.deepEqual(after, before);

    // 034/035/033 sit above 032; roll them back first so the checks below exercise the 032 guards.
    // 034 down guard: an external code on a product blocks the rollback (business data would be lost).
    await rewindTo(db, '034_master_sku_identity');
    await db.run("UPDATE master_products SET external_code='EXT-KEEP' WHERE code='ACR-032'");
    await assert.rejects(migrateDown(db), /外部编码/);
    await db.run('UPDATE master_products SET external_code=NULL WHERE code=\'ACR-032\'');
    await rewindTo(db, '032_owner_base');
    // Guard 2: a post-migration owner (legacy_code NULL) blocks the rollback.
    await db.run("INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default) VALUES('S9000','迁移后新建',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)");
    await assert.rejects(migrateDown(db), /迁移后新建的货主/);
    await db.run("DELETE FROM master_owners WHERE code='S9000'");
    // Guard 5a: a contact on the default owner blocks the rollback.
    await db.run(
      `INSERT INTO party_contacts(id,party_type,owner_ref_code,name,created_at,updated_at)
      VALUES('22222222-2222-4222-8222-222222222222','owner','S0001','默认货主联系人',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    );
    await assert.rejects(migrateDown(db), /默认货主存在联系人/);
    await db.run("DELETE FROM party_contacts WHERE id='22222222-2222-4222-8222-222222222222'");
    // Guard 4: the original supplier code must stay recoverable.
    await db.run("UPDATE inbound_receipts SET legacy_supplier_code=NULL WHERE id='OWNER-IN'");
    await assert.rejects(migrateDown(db), /原货主编码留证/);
    await db.run("UPDATE inbound_receipts SET legacy_supplier_code='DEMO-SUPPLIER' WHERE id='OWNER-IN'");

    await migrateDown(db);
    assert.equal(await db.get("SHOW TABLES LIKE 'master_owners'"), undefined);
    assert.ok(await db.get("SHOW TABLES LIKE 'master_suppliers'"));
    assert.equal((await db.get('SELECT supplier_code FROM inbound_receipts WHERE id=?', ['OWNER-IN']))?.supplier_code, 'DEMO-SUPPLIER');
    const stockPk = await db.all(
      `SELECT column_name AS name FROM information_schema.statistics
      WHERE table_schema=DATABASE() AND table_name='stock' AND index_name='PRIMARY' ORDER BY seq_in_index`,
    );
    assert.deepEqual(
      stockPk.map((row) => row.name),
      ['warehouse_code', 'product_code', 'source_del_flag'],
    );
    assert.equal(
      (await db.get(`SELECT is_nullable AS nullable FROM information_schema.columns
      WHERE table_schema=DATABASE() AND table_name='outbound_orders' AND column_name='customer_name'`))?.nullable,
      'NO',
    );
    assert.equal(
      (await db.get("SELECT party_type FROM party_contacts WHERE id='11111111-1111-4111-8111-111111111111'"))?.party_type,
      'supplier',
    );
    // Accepted difference ④: the migration-source marker is not reverted.
    assert.equal(
      (await db.get("SELECT legacy_code FROM master_suppliers WHERE code='DEMO-SUPPLIER'"))?.legacy_code,
      'DEMO-SUPPLIER',
    );
  } finally {
    await dispose();
  }
});

test('P1-3 放开 G0：新单可选全部启用货主，出库必选且不可改货主，旧别名可用', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const defaultCode = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
    const created = await web
      .post('/api/v1/master/owners')
      .set('Origin', origin)
      .send({ name: '第二货主' })
      .expect(200);
    const second = created.body.data;
    assert.match(second.code, /^S[0-9]{4}$/);
    assert.notEqual(second.code, defaultCode);

    const owners = await web.get('/api/v1/master/owners?pageSize=50').expect(200);
    assert.ok(owners.body.data.items.some((item: { code: string }) => item.code === defaultCode));
    // Owner codes and migration-source markers stay internal; the owner API must not expose legacyCode.
    assert.ok(owners.body.data.items.every((item: Record<string, unknown>) => !('legacyCode' in item)));
    const alias = await web.get('/api/v1/master/suppliers?pageSize=50').expect(200);
    assert.ok(alias.body.data.items.every((item: Record<string, unknown>) => !('legacyCode' in item)));
    const ownerDetail = await web.get(`/api/v1/master/owners/${defaultCode}`).expect(200);
    assert.equal('legacyCode' in ownerDetail.body.data, false);
    assert.deepEqual(
      alias.body.data.items.map((item: { code: string }) => item.code),
      owners.body.data.items.map((item: { code: string }) => item.code),
    );

    // 044 起行商品必须属于单头货主：为非默认货主建一个自己的商品。
    const secondProduct = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: second.code, name: '第二货主商品', model: '规格A' })
        .expect(200)
    ).body.data;
    const payload = {
      ownerCode: second.code,
      warehouseCode: 'DEMO-WH',
      lines: [{ productCode: secondProduct.code, packages: 1, weightGrams: 302500 }],
    };
    // P1-3 releases G0: a non-default owner is accepted for a new inbound receipt.
    const accepted = await web
      .post('/api/v1/inbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send(payload)
      .expect(200);
    assert.equal(accepted.body.data.ownerCode, second.code);
    const defaultReceipt = await web
      .post('/api/v1/inbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ ...payload, ownerCode: defaultCode, lines: [{ productCode: 'ACR-032', packages: 1, weightGrams: 302500 }] })
      .expect(200);
    assert.equal(defaultReceipt.body.data.ownerCode, defaultCode);
    // The deprecated request alias still maps onto the same owner.
    const legacyAlias = await web
      .post('/api/v1/inbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        ...payload,
        ownerCode: undefined,
        supplierCode: defaultCode,
        lines: [{ productCode: 'ACR-032', packages: 1, weightGrams: 302500 }],
      })
      .expect(200);
    assert.equal(legacyAlias.body.data.ownerCode, defaultCode);
    // An inactive owner remains unselectable for new documents.
    const third = (
      await web.post('/api/v1/master/owners').set('Origin', origin).send({ name: '停用货主' }).expect(200)
    ).body.data;
    await web.patch(`/api/v1/master/owners/${third.code}`).set('Origin', origin).send({ active: false }).expect(200);
    const inactive = await web
      .post('/api/v1/inbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ ...payload, ownerCode: third.code, receiptNo: 'INACTIVE-OWNER-IN' })
      .expect(409);
    assert.equal(inactive.body.code, 'MASTER_DATA_INACTIVE');

    // Outbound plans now require an explicit owner; the default owner is never written behind the caller's back.
    const missingOwner = await web
      .post('/api/v1/outbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerCode: 'DEMO-CUST-1',
        warehouseCode: 'DEMO-WH',
        vehicleNo: 'G0-OWNER-TEST',
        lines: [{ productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 302500 }],
      })
      .expect(422);
    assert.equal(missingOwner.body.code, 'VALIDATION_ERROR');
    const plan = await web
      .post('/api/v1/outbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerCode: 'DEMO-CUST-1',
        ownerCode: second.code,
        warehouseCode: 'DEMO-WH',
        vehicleNo: 'G0-OWNER-TEST',
        lines: [{ productCode: secondProduct.code, plannedPackages: 1, plannedWeightGrams: 302500 }],
      })
      .expect(200);
    assert.equal(plan.body.data.ownerCode, second.code);
    assert.equal(plan.body.data.ownerName, '第二货主');
    assert.equal(
      (await db.get('SELECT owner_code FROM outbound_orders WHERE id=?', [plan.body.data.id]))?.owner_code,
      second.code,
    );
    const changedOwner = await web
      .patch(`/api/v1/outbound/${plan.body.data.id}`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        revision: plan.body.data.revision,
        digest: plan.body.data.digest,
        plan: { vehicleNo: 'G0-OWNER-TEST', ownerCode: defaultCode },
      })
      .expect(422);
    assert.equal(changedOwner.body.code, 'OWNER_NOT_EDITABLE');

    const candidates = await web
      .get('/api/v1/master/owners?status=active&selectableForNewDocuments=true&pageSize=50')
      .expect(200);
    const candidateCodes = candidates.body.data.items.map((item: { code: string }) => item.code);
    assert.ok(candidateCodes.includes(defaultCode));
    assert.ok(candidateCodes.includes(second.code), 'P1-3：候选返回全部启用货主');

    const disabled = await web
      .patch(`/api/v1/master/owners/${defaultCode}`)
      .set('Origin', origin)
      .send({ active: false })
      .expect(422);
    assert.equal(disabled.body.code, 'DEFAULT_OWNER_REQUIRED');

    const contact = await web
      .post('/api/v1/master/contacts')
      .set('Origin', origin)
      .send({ partyType: 'owner', partyCode: second.code, name: '第二货主联系人' })
      .expect(200);
    assert.equal(contact.body.data.partyType, 'owner');
    // Deprecated `supplier` party type maps onto owner instead of a separate table.
    const legacyContact = await web
      .post('/api/v1/master/contacts')
      .set('Origin', origin)
      .send({ partyType: 'supplier', partyCode: second.code, name: '旧枚举联系人' })
      .expect(200);
    assert.equal(legacyContact.body.data.partyType, 'owner');
    assert.equal(
      Number((await db.get('SELECT COUNT(*) AS n FROM stock_aggregate WHERE owner_code<>?', [defaultCode]))?.n),
      0,
    );
  } finally {
    await dispose();
  }
});

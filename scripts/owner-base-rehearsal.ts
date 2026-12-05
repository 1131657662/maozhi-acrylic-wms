import assert from 'node:assert/strict';
import { createTestDatabase } from './mysql/test-database.ts';
import { migrateDown, migrateUp } from '../apps/api/src/db/migrate.ts';
import { seedDemo } from '../apps/api/src/db/seed-test.ts';
import { verifyOwnerBase } from './owner-base-checks.ts';
import type { Database } from '../apps/api/src/db/mysql.ts';

const DEFAULT = '(SELECT code FROM master_owners WHERE is_default=1)';

async function fingerprint(db: Database) {
  return db.get(`SELECT
    (SELECT COUNT(*) FROM inbound_receipts) inbound,
    (SELECT COUNT(*) FROM inbound_lines) inboundLines,
    (SELECT COUNT(*) FROM outbound_orders) outbound,
    (SELECT COUNT(*) FROM outbound_lines) outboundLines,
    (SELECT COUNT(*) FROM stock_aggregate) stock,
    (SELECT COUNT(*) FROM stock_journal) journal,
    (SELECT COUNT(*) FROM party_contacts) contacts,
    (SELECT COALESCE(SUM(packages),0) FROM stock_aggregate) packages,
    (SELECT COALESCE(SUM(weight_tonnes),0) FROM stock_aggregate) tonnes,
    (SELECT COUNT(*) FROM outbound_orders WHERE customer_name='') emptyCustomer`);
}

async function run(): Promise<void> {
  const { db, dispose } = await createTestDatabase('031_inbound_line_evidence');
  try {
    await seedDemo(db, 'rehearsal-only-password');
    await db.run(
      `INSERT INTO inbound_receipts(id,receipt_no,supplier_code,warehouse_code,created_by,created_at,status,posting_state,business_date)
      VALUES('REH-IN','REH-IN-001','DEMO-SUPPLIER','DEMO-WH','owner',UTC_TIMESTAMP(3),'pending','pending','2026-11-20')`,
    );
    await db.run(
      `INSERT INTO inbound_lines(id,receipt_id,product_code,packages,weight_tonnes)
      VALUES('REH-IN-01','REH-IN','ACR-032',2,'0.6000')`,
    );
    await db.run(
      `INSERT INTO party_contacts(id,party_type,supplier_code,name,created_at,updated_at)
      VALUES('33333333-3333-4333-8333-333333333333','supplier','DEMO-SUPPLIER','历史送货人',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    );
    const before = await fingerprint(db);
    const legacyNullBefore = Number(
      (await db.get('SELECT COUNT(*) AS n FROM master_suppliers WHERE legacy_code IS NULL'))?.n,
    );

    await migrateUp(db);
    const up = await verifyOwnerBase(db);
    assert.equal(up.checks.oldTableAbsent, 0);
    assert.equal(up.checks.newOwnerColumns, 5);
    assert.equal(up.checks.defaultOwners, 1);
    assert.equal(up.checks.defaultInactive, 0);
    assert.equal(up.checks.legacyNull, 0);
    assert.equal(up.checks.legacyMismatch, 0);
    assert.equal(up.checks.docNull, 0);
    assert.equal(up.checks.docNonDefault, 0);
    assert.equal(up.checks.legacySupplierMissing, 0);
    assert.equal(up.checks.invalidPartyType, 0);
    assert.equal(up.checks.ownerContactOrphan, 0);
    assert.equal(up.checks.generatedMismatch, 0);
    assert.equal(up.checks.nonDefaultStock, 0);
    assert.equal(up.checks.contactDefaultOrphan, 0);
    assert.deepEqual(await fingerprint(db), before);
    assert.equal(
      (await db.get('SELECT party_type FROM party_contacts WHERE id=?', ['33333333-3333-4333-8333-333333333333']))?.party_type,
      'owner',
    );

    const rejections: string[] = [];
    // 033 sits above 032; rewind it first so the rollback guards below describe 032.
    await migrateDown(db);
    const expectReject = async (label: string, sql: string, pattern: RegExp, restore?: string) => {
      await db.run(sql);
      await assert.rejects(migrateDown(db), pattern);
      rejections.push(label);
      if (restore) await db.run(restore);
    };
    await expectReject(
      'post-migration owner',
      "INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default) VALUES('S9000','新建',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)",
      /迁移后新建的货主/,
      "DELETE FROM master_owners WHERE code='S9000'",
    );
    await expectReject(
      'default owner contact',
      `INSERT INTO party_contacts(id,party_type,owner_ref_code,name,created_at,updated_at)
      VALUES('44444444-4444-4444-8444-444444444444','owner',${DEFAULT},'默认货主联系人',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      /默认货主存在联系人/,
      "DELETE FROM party_contacts WHERE id='44444444-4444-4444-8444-444444444444'",
    );
    await expectReject(
      'legacy supplier evidence',
      "UPDATE inbound_receipts SET legacy_supplier_code=NULL WHERE id='REH-IN'",
      /原货主编码留证/,
      "UPDATE inbound_receipts SET legacy_supplier_code='DEMO-SUPPLIER' WHERE id='REH-IN'",
    );

    await migrateDown(db);
    const downStructure = {
      masterSuppliers: Boolean(await db.get("SHOW TABLES LIKE 'master_suppliers'")),
      masterOwners: Boolean(await db.get("SHOW TABLES LIKE 'master_owners'")),
      stockPk: (
        await db.all(`SELECT column_name AS name FROM information_schema.statistics
        WHERE table_schema=DATABASE() AND table_name='stock' AND index_name='PRIMARY' ORDER BY seq_in_index`)
      ).map((row) => row.name),
      customerNameNullable: (
        await db.get(`SELECT is_nullable AS nullable FROM information_schema.columns
        WHERE table_schema=DATABASE() AND table_name='outbound_orders' AND column_name='customer_name'`)
      )?.nullable,
    };
    assert.equal(downStructure.masterSuppliers, true);
    assert.equal(downStructure.masterOwners, false);
    assert.deepEqual(downStructure.stockPk, ['warehouse_code', 'product_code', 'source_del_flag']);
    assert.equal(downStructure.customerNameNullable, 'NO');
    const after = await fingerprint(db);
    assert.deepEqual(after, before);
    assert.equal(
      (await db.get("SELECT supplier_code FROM inbound_receipts WHERE id='REH-IN'"))?.supplier_code,
      'DEMO-SUPPLIER',
    );

    console.log(
      JSON.stringify(
        {
          result: 'PASS',
          up,
          rollback: { rejections, downStructure },
          acceptedDifferences: {
            counter: 'master_code_counters.S +1（down 不回退）',
            customerNameNullToEmpty: '迁移后新增的 customer_name NULL 在 down 归一为空串；本次演练存量无 NULL',
            constraintIndexNames: 'FK/索引物理名与 031 自动名不同，行为一致',
            legacyCodeBackfill: `迁移前 legacy_code IS NULL 的迁移来源行 ${legacyNullBefore} 行，回填为 code；down 不回退`,
          },
          fingerprints: { before, after },
        },
        null,
        2,
      ),
    );
  } finally {
    await dispose();
  }
}

await run();

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { seedDemo } from '../src/db/seed-test.ts';
import { insertStockCell } from '../../../scripts/stock-fixture.ts';
import { physicalStockTable } from '../../../scripts/stock-fixture.ts';

// P3-1 F2：同仓同商品多货主时，聚合流水链必须按 owner 分区/关联，不能跨货主串链。
test('P3-1 F2 库存流水校验按 owner 分区：同仓同商品两货主各自平衡', async () => {
  // 用 049 库构造「同仓同商品两货主」的存量场景：050 的复合外键之后新数据不再允许跨货主商品，
  // 但历史/流水仍可能有跨货主同码行，F2 校验必须按 owner 分区而不是按 product 串链。
  const c = await createTestDatabase('049_p3_0e_exception_cycle_count');
  try {
    await seedDemo(c.db, 'test-only-password');
    const secondOwner = 'S0002';
    await c.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
       VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
      [secondOwner, '第二货主'],
    );
    await c.db.run(
      "UPDATE stock SET packages=5,weight_tonnes='1.5000' WHERE warehouse_code='DEMO-WH' AND owner_code='DEMO-SUPPLIER' AND product_code='ACR-032'",
    );
    await insertStockCell(c.db, {
      warehouseCode: 'DEMO-WH',
      ownerCode: secondOwner,
      productCode: 'ACR-032',
      packages: 4,
      tonnes: '1.2000',
    });

    const operations = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    for (const id of operations)
      await c.db.run(
        'INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at) VALUES(?,?,?,?,?,UTC_TIMESTAMP(3))',
        [id, 'stock.adjust', `F2-${id}`, 'F2 多货主流水校验', 'tester'],
      );
    const journal = async (
      operation: string,
      owner: string,
      before: number,
      after: number,
      tonnesBefore: string,
      tonnesAfter: string,
    ) =>
      c.db.run(
        `INSERT INTO stock_journal(operation_id,warehouse_code,owner_code,product_code,inventory_layer,
          packages_delta,tonnes_delta,packages_before,packages_after,tonnes_before,tonnes_after,
          effective_date,effective_date_source,created_at,source_del_flag)
         VALUES(?,?,?,?,'aggregate',?,?,?,?,?,?,'2026-12-01','operation',UTC_TIMESTAMP(3),0)`,
        [
          operation,
          'DEMO-WH',
          owner,
          'ACR-032',
          after - before,
          String((Number(tonnesAfter) - Number(tonnesBefore)).toFixed(4)),
          before,
          after,
          tonnesBefore,
          tonnesAfter,
        ],
      );
    // 两货主的流水交错写入：按 product 分区会把 A/B 串成一条链。
    await journal(operations[0]!, 'DEMO-SUPPLIER', 0, 2, '0.0000', '0.6000');
    await journal(operations[1]!, secondOwner, 0, 1, '0.0000', '0.3000');
    await journal(operations[2]!, 'DEMO-SUPPLIER', 2, 5, '0.6000', '1.5000');
    await journal(operations[3]!, secondOwner, 1, 4, '0.3000', '1.2000');

    const stockTable = await physicalStockTable(c.db);
    const sql = readFileSync('scripts/sql/verify-inventory-posting.sql', 'utf8').replace(
      /\bstock_aggregate\b/g,
      stockTable,
    );
    const statements = sql
      .replace(/^--.*$/gm, '')
      .split(';')
      .filter((part) => part.trim());
    assert.equal(statements.length, 3);

    const posted = await c.db.all(statements[0]!);
    assert.equal(Number(posted[0]!.mismatches), 0);

    const balances = await c.db.all(statements[1]!);
    assert.ok(balances.length >= 2);
    for (const row of balances) {
      assert.equal(Number(row.chain_breaks), 0, `${String(row.owner_code)} 不得跨货主串链`);
      assert.equal(Number(row.balanced), 1, `${String(row.owner_code)} 必须平衡`);
    }
    const byOwner = new Map(balances.map((row) => [String(row.owner_code), row]));
    assert.equal(Number(byOwner.get('DEMO-SUPPLIER')?.current_packages), 5);
    assert.equal(Number(byOwner.get(secondOwner)?.current_packages), 4);

    const unresolved = await c.db.all(statements[2]!);
    assert.deepEqual(unresolved, []);
  } finally {
    await c.dispose();
  }
});

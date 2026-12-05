import bcrypt from 'bcryptjs';
import type { Database } from './mysql.ts';
import { initializeCatalogV1 } from './catalog-bootstrap.ts';
import { decimalToGrams } from './weight.ts';
import type { CatalogEntry } from '../features/catalog/hash.ts';
import { backfillSeedSearchText } from '../features/master-data/search-text-backfill.ts';
import { stockReadTable } from './schema-support.ts';

// The test fixture keeps the historical DEMO-SUPPLIER code; after 032 that code is the default owner.
export async function seedDemo(db: Database, password: string): Promise<void> {
  const masterV2 = Boolean(await db.get("SHOW COLUMNS FROM master_products LIKE 'inventory_eligible'"));
  const ownerBase = Boolean(await db.get("SHOW TABLES LIKE 'master_owners'"));
  // 034 (P2-1) 之后商品必须有 UUID 身份与货主；旧库（through<034）仍按 code 身份播种。
  const productIdentity = Boolean(await db.get("SHOW COLUMNS FROM master_products LIKE 'owner_code'"));
  // 044 (P3-3b1) 之后单据行必须写 owner_code/product_id；旧库（through<044）仍按 code 身份播种。
  const lineIdentity = Boolean(await db.get("SHOW COLUMNS FROM inbound_lines LIKE 'owner_code'"));
  // 050 (P3-1) 之后聚合库存改名 stock_aggregate 且必须写 product_id；旧库（through<050）仍写 stock。
  const stockTable = await stockReadTable(db);
  const aggregateKey = stockTable === 'stock_aggregate';
  const passwordHash = await bcrypt.hash(password, 4);
  await db.transaction(async (tx) => {
    await tx.run('INSERT INTO app_meta(meta_key,value) VALUES(?,?)', ['identity', 'maozhi-local-mysql8-v1']);
    await tx.run('INSERT INTO owner(username,password_hash) VALUES(?,?)', ['owner', passwordHash]);
    await tx.run(
      'INSERT INTO master_warehouses(code,name,active,created_at,updated_at,source_del_flag) VALUES(?,?,?,?,?,?)',
      ['DEMO-WH', '合成仓库', 1, '2026-11-07 00:00:00.000', '2026-11-07 00:00:00.000', 0],
    );
    if (ownerBase)
      await tx.run(
        "UPDATE master_owners SET code='DEMO-SUPPLIER',name='合成货主',updated_at='2026-11-07 00:00:00.000' WHERE is_default=1",
      );
    else
      await tx.run(
        'INSERT INTO master_suppliers(code,name,active,created_at,updated_at,source_del_flag) VALUES(?,?,?,?,?,?)',
        ['DEMO-SUPPLIER', '合成货主', 1, '2026-11-07 00:00:00.000', '2026-11-07 00:00:00.000', 0],
      );
    if (productIdentity)
      await tx.run(
        `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_del_flag)
        VALUES(?,UUID(),(SELECT code FROM master_owners WHERE is_default=1),?,1,?,?,?,0)`,
        ['ACR-032', '腈纶原料 · 合成样本', '2026-11-07 00:00:00.000', '2026-11-07 00:00:00.000', 'erp-product'],
      );
    else
      await tx.run(
        'INSERT INTO master_products(code,name,active,created_at,updated_at,source_kind,source_del_flag) VALUES(?,?,?,?,?,?,?)',
        ['ACR-032', '腈纶原料 · 合成样本', 1, '2026-11-07 00:00:00.000', '2026-11-07 00:00:00.000', 'erp-product', 0],
      );
    if (masterV2)
      await tx.run("UPDATE master_products SET origin_kind='legacy',inventory_eligible=1 WHERE code='ACR-032'");
    for (let n = 1; n <= 3; n++)
      await tx.run(
        'INSERT INTO master_customers(code,name,active,created_at,updated_at,source_del_flag) VALUES(?,?,?,?,?,?)',
        [`DEMO-CUST-${n}`, `合成客户 ${n}`, 1, '2026-11-07 00:00:00.000', '2026-11-07 00:00:00.000', 0],
      );
    if (aggregateKey) {
      const productId = String((await tx.get("SELECT id FROM master_products WHERE code='ACR-032'"))?.id);
      await tx.run(
        `INSERT INTO ${stockTable}(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
        VALUES(?,?,?,?,?,?,?)`,
        ['DEMO-WH', 'DEMO-SUPPLIER', 'ACR-032', productId, 6, '1.8000', 0],
      );
    } else if (ownerBase)
      await tx.run(
        `INSERT INTO ${stockTable}(warehouse_code,owner_code,product_code,packages,weight_tonnes,source_del_flag) VALUES(?,?,?,?,?,?)`,
        ['DEMO-WH', 'DEMO-SUPPLIER', 'ACR-032', 6, '1.8000', 0],
      );
    else
      await tx.run(
        `INSERT INTO ${stockTable}(warehouse_code,product_code,packages,weight_tonnes,source_del_flag) VALUES(?,?,?,?,?)`,
        ['DEMO-WH', 'ACR-032', 6, '1.8000', 0],
      );
    const entries: CatalogEntry[] = [];
    for (let n = 1; n <= 3; n++) entries.push(...(await seedPlan(tx, n, ownerBase, lineIdentity)));
    await initializeCatalogV1(tx, entries);
    await backfillSeedSearchText(tx);
  });
}

async function seedPlan(db: Database, n: number, ownerBase: boolean, lineIdentity: boolean): Promise<CatalogEntry[]> {
  const id = `DEMO-00${n}`;
  if (ownerBase)
    await db.run(
      `INSERT INTO outbound_orders(id,order_no,customer_name,customer_code,owner_code,owner_name_snapshot,warehouse_code,vehicle_no,created_at,status,source_del_flag)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      [
        id,
        `DEMO-OUT-20261107-00${n}`,
        `合成客户 ${n}`,
        `DEMO-CUST-${n}`,
        'DEMO-SUPPLIER',
        '合成货主',
        'DEMO-WH',
        `测试车辆 ${n}`,
        '2026-11-07 00:00:00.000',
        'open',
        0,
      ],
    );
  else
    await db.run(
      `INSERT INTO outbound_orders(id,order_no,customer_name,customer_code,warehouse_code,vehicle_no,created_at,status,source_del_flag)
      VALUES(?,?,?,?,?,?,?,?,?)`,
      [
        id,
        `DEMO-OUT-20261107-00${n}`,
        `合成客户 ${n}`,
        `DEMO-CUST-${n}`,
        'DEMO-WH',
        `测试车辆 ${n}`,
        '2026-11-07 00:00:00.000',
        'open',
        0,
      ],
    );
  if (lineIdentity)
    await db.run(
      `INSERT INTO outbound_lines
      (id,order_id,owner_code,product_code,product_id,product_name,planned_packages,planned_weight_tonnes,source_del_flag)
      VALUES(?,?,(SELECT code FROM master_owners WHERE is_default=1),?,(SELECT id FROM master_products WHERE code='ACR-032'),?,?,?,?)`,
      [`${id}-L1`, id, 'ACR-032', '腈纶原料 · 合成样本', 2, '0.6000', 0],
    );
  else
    await db.run(
      `INSERT INTO outbound_lines(id,order_id,product_code,product_name,planned_packages,planned_weight_tonnes,source_del_flag)
      VALUES(?,?,?,?,?,?,?)`,
      [`${id}-L1`, id, 'ACR-032', '腈纶原料 · 合成样本', 2, '0.6000', 0],
    );
  const weights = [
    ['0.3025', '0.2975'],
    ['0.2800', '0.3200'],
    ['0.3100', '0.2900'],
  ][n - 1]!;
  return weights.map((weight, index) => ({
    barcode: `DEMO-032-${n}${index + 1}`,
    legacyProductCode: 'ACR-032',
    sourceSpec: '合成规格',
    rawWeightKg: String(decimalToGrams(weight) / 1000),
    weightGrams: decimalToGrams(weight),
  }));
}

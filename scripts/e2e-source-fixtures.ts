import type { Database } from '../apps/api/src/db/mysql.ts';
import { addV1Fixture } from '../apps/api/tests/catalog-fixture.ts';
import { insertStockCell } from './stock-fixture.ts';
import { randomUUID } from 'node:crypto';
import { stockReadTable } from '../apps/api/src/db/schema-support.ts';

// Disposable adversarial fixtures: non-ERP stock is invalid business data used to prove exclusion.
// Never creates inventory in the sample development database.
export async function seedSourceEvidence(db: Database): Promise<void> {
  const name = String((await db.get('SELECT DATABASE() AS name'))?.name);
  if (!/^maozhi_test_[a-f0-9]{24}$/.test(name)) throw new Error('Source fixtures require a disposable test database');
  const owner = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
  await addProductStock(db, owner, { code: 'SRC-ERP-A', source: 'erp-product', packages: 7, tonnes: '2.1175' });
  await addProductStock(db, owner, { code: 'SPEC-LOOKALIKE', source: 'erp-product', packages: 11, tonnes: '3.3285' });
  await addProductStock(db, owner, { code: 'SRC-SPEC-A', source: 'sku-spec', packages: 13, tonnes: '3.9130' });
  await addProductStock(db, owner, { code: 'ERP-LOOKALIKE', source: 'sku-spec', packages: 17, tonnes: '5.2310' });
  await addProductStock(db, owner, { code: 'SRC-LOCAL', source: 'app', packages: 3, tonnes: '0.9300' });
  // 对抗夹具：库存行引用主数据里不存在的商品编码（未识别来源），050 后仍用匿名 product_id 构造该历史形状。
  if ((await stockReadTable(db)) === 'stock_aggregate')
    await db.run(
      `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes)
       VALUES('DEMO-WH',?,'SRC-MISSING',?,2,'0.6100')`,
      [owner, randomUUID()],
    );
  else
    await db.run(
      `INSERT INTO stock(warehouse_code,owner_code,product_code,packages,weight_tonnes)
       VALUES('DEMO-WH',?,'SRC-MISSING',2,'0.6100')`,
      [owner],
    );
  await insertStockCell(db, {
    warehouseCode: 'DEMO-WH',
    ownerCode: owner,
    productCode: 'SRC-ERP-A',
    packages: 999,
    tonnes: '299.7000',
    sourceDelFlag: 1,
  });
  await db.run(`INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,created_at,source_del_flag,effective_date,effective_date_source)
    VALUES('DEMO-WH',?,'SRC-ERP-A',999,'299.7000',UTC_TIMESTAMP(3),1,DATE(UTC_TIMESTAMP() + INTERVAL 8 HOUR),'created_at')`, [owner]);
  await addV1Fixture(db, { barcode: 'SRC-CATALOG-ONLY', product: 'SRC-SPEC-A', tonnes: '0.3895' });
}
interface ProductStock {
  code: string;
  source: string;
  packages: number;
  tonnes: string;
}
async function addProductStock(db: Database, owner: string, row: ProductStock): Promise<void> {
  await db.run(
    `INSERT INTO master_products(code,name,active,created_at,updated_at,source_kind,origin_kind,inventory_eligible,owner_code)
    VALUES(?,'同名验收商品',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),?,?,?,?)`,
    [row.code, row.source, row.source === 'erp-product' ? 'legacy' : 'unknown', Number(row.source === 'erp-product'), owner],
  );
  await insertStockCell(db, {
    warehouseCode: 'DEMO-WH',
    ownerCode: owner,
    productCode: row.code,
    packages: row.packages,
    tonnes: row.tonnes,
  });
  await db.run(
    `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,created_at,source_business_type,effective_date,effective_date_source)
    VALUES('DEMO-WH',?,?,1,'0.3000',UTC_TIMESTAMP(3),'source_fixture',DATE(UTC_TIMESTAMP() + INTERVAL 8 HOUR),'created_at')`,
    [owner, row.code],
  );
}

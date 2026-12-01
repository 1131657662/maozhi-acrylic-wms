import { randomUUID } from 'node:crypto';
import type { Database } from '../../apps/api/src/db/mysql';

export interface AsOfSeedRow {
  name: string;
  packages: number;
  tonnes: string;
  /** 这笔库存变化归属的业务日期。 */
  effectiveDate: string;
}

export interface AsOfSeed {
  productCode: string;
  productName: string;
}

/** 单条夹具，便于用例直接拿到商品编码与名称。 */
export async function seedAsOfStockOne(db: Database, row: AsOfSeedRow): Promise<AsOfSeed> {
  return (await seedAsOfStock(db, [row]))[0]!;
}

/** 截止库存 E2E 夹具：直接写入可判定的库存流水，业务日期由用例指定（一次性测试库）。 */
export async function seedAsOfStock(db: Database, rows: AsOfSeedRow[]): Promise<AsOfSeed[]> {
  const owner = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
  const seeded: AsOfSeed[] = [];
  for (const row of rows) {
    const code = `ASOF-${randomUUID().slice(0, 8)}`;
    await db.run(
      `INSERT INTO master_products(code,name,active,created_at,updated_at,source_kind,origin_kind,inventory_eligible,owner_code)
      VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product','legacy',1,?)`,
      [code, row.name, owner],
    );
    await db.run(
      `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,created_at,source_business_type,effective_date,effective_date_source)
      VALUES('DEMO-WH',?,?,?,?,UTC_TIMESTAMP(3),'as_of_fixture',?,'business_date')`,
      [owner, code, row.packages, row.tonnes, row.effectiveDate],
    );
    seeded.push({ productCode: code, productName: row.name });
  }
  return seeded;
}

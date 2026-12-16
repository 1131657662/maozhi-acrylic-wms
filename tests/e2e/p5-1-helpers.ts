import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { detailSchema, type Detail } from '@wms/contracts';
import { E2E_API_ORIGIN, E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { insertStockCell } from '../../scripts/stock-fixture';
import { e2eDatabase } from './inventory-helpers';

export const P51_WAREHOUSE = 'DEMO-WH';

export async function p51Product(name: string): Promise<string> {
  const db = e2eDatabase();
  try {
    const code = `P51-${randomUUID().slice(0, 8)}`;
    await db.run(
      `INSERT INTO master_products(code,name,active,source_kind,created_at,updated_at,origin_kind,inventory_eligible,owner_code)
       VALUES(?,?,1,'erp-product',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'legacy',1,
         (SELECT code FROM master_owners WHERE is_default=1))`,
      [code, name],
    );
    await insertStockCell(db, { warehouseCode: P51_WAREHOUSE, productCode: code, packages: 200, tonnes: '60.0000' });
    return code;
  } finally {
    await db.close();
  }
}

export async function p51Order(
  page: Page,
  names: string[],
  options: { vehicleNo?: string; containerNo?: string } = {},
): Promise<{ order: Detail; products: string[] }> {
  const products: string[] = [];
  for (const name of names) products.push(await p51Product(name));
  const lines = products.map((productCode, index) => ({
    productCode,
    plannedPackages: index === 0 ? 20 : 10,
    plannedWeightGrams: index === 0 ? 6_000_000 : 3_000_000,
  }));
  const response = await p51Send(page, 'POST', '/outbound', {
    warehouseCode: P51_WAREHOUSE,
    customerCode: 'DEMO-CUST-1',
    vehicleNo: options.vehicleNo ?? '苏F51001',
    ownerCode: 'DEMO-SUPPLIER',
    ...(options.containerNo ? { containerNo: options.containerNo } : {}),
    lines,
  });
  if (response.status() !== 200) throw new Error(`创建 P5-1 出库单失败：${response.status()} ${await response.text()}`);
  const order = detailSchema.parse((await response.json()).data);
  return { order, products };
}

export async function p51Send(
  page: Page,
  method: 'POST' | 'PATCH',
  path: string,
  data: unknown,
  key = randomUUID(),
) {
  return page.request.fetch(`${E2E_API_ORIGIN}/api/v1${path}`, {
    method,
    data,
    headers: { Origin: E2E_WEB_ORIGIN, 'Idempotency-Key': key },
  });
}

export async function p51Get(page: Page, path: string) {
  return page.request.get(`${E2E_API_ORIGIN}/api/v1${path}`);
}

export async function p51Stock(page: Page, productCodes: string[]) {
  const db = e2eDatabase();
  try {
    const rows: Record<string, { packages: number; weight_tonnes: string }> = {};
    for (const code of productCodes) {
      const row = await db.get(
        'SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code=?',
        [code],
      );
      if (row) rows[code] = { packages: Number(row.packages), weight_tonnes: String(row.weight_tonnes) };
    }
    return rows;
  } finally {
    await db.close();
  }
}

export async function p51Db<T>(read: (db: ReturnType<typeof e2eDatabase>) => Promise<T>): Promise<T> {
  const db = e2eDatabase();
  try {
    return await read(db);
  } finally {
    await db.close();
  }
}

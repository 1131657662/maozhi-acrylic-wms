import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { insertStockCell, physicalStockTable } from '../../scripts/stock-fixture';
import type { Database } from '../../apps/api/src/db/mysql';

const OWNER_011 = 'P24S011';
const OWNER_014 = 'P24S014';
let internalCode = '';
const createdOwners = new Set<string>();
const createdProductCodes = new Set<string>();
const insertedStockCodes = new Set<string>();

async function ensureOwner(db: Database, code: string, name: string) {
  const existing = await db.get('SELECT code FROM master_owners WHERE code=?', [code]);
  if (!existing) {
    await db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
       VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
      [code, name],
    );
    createdOwners.add(code);
  }
}
async function ensureProduct(
  db: Database,
  input: { code: string; ownerCode: string; name: string; model: string | null },
) {
  const existing = await db.get('SELECT code FROM master_products WHERE code=?', [input.code]);
  if (!existing) {
    await db.run(
      `INSERT INTO master_products(id,code,owner_code,name,model,external_code,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible,origin_kind)
       VALUES(?,?,?,?,?,NULL,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1,'legacy')`,
      [randomUUID(), input.code, input.ownerCode, input.name, input.model],
    );
    createdProductCodes.add(input.code);
  }
}
async function cleanup(db: Database) {
  const table = await physicalStockTable(db);
  for (const code of insertedStockCodes) await db.run(`DELETE FROM ${table} WHERE product_code=?`, [code]);
  for (const code of createdProductCodes) await db.run('DELETE FROM master_products WHERE code=?', [code]);
  for (const code of createdOwners) await db.run('DELETE FROM master_owners WHERE code=?', [code]);
}

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await cleanup(db);
    await ensureOwner(db, OWNER_011, 'P24 商品编码 011 货主');
    await ensureOwner(db, OWNER_014, 'P24 商品编码 014 货主');
    await ensureProduct(db, { code: '003', ownerCode: 'DEMO-SUPPLIER', name: 'P24 中新003 腈纶', model: '1.5D' });
    await ensureProduct(db, { code: '011', ownerCode: OWNER_011, name: 'P24 第二货主011 腈纶', model: '1.5D' });
    await ensureProduct(db, { code: '014', ownerCode: OWNER_014, name: 'P24 第三货主014 腈纶', model: '1.5D' });
    internalCode = randomUUID();
    await ensureProduct(db, {
      code: internalCode,
      ownerCode: 'DEMO-SUPPLIER',
      name: 'P24 内部编码商品',
      model: '1.5D',
    });
    await insertStockCell(db, { warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: '003', packages: 2, tonnes: '0.6050' });
    insertedStockCodes.add('003');
    await insertStockCell(db, { warehouseCode: 'DEMO-WH', ownerCode: OWNER_011, productCode: '011', packages: 1, tonnes: '0.3025' });
    insertedStockCodes.add('011');
    await insertStockCell(db, { warehouseCode: 'DEMO-WH', ownerCode: OWNER_014, productCode: '014', packages: 1, tonnes: '0.3025' });
    insertedStockCodes.add('014');
    await insertStockCell(db, { warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: internalCode, packages: 1, tonnes: '0.3025' });
    insertedStockCodes.add(internalCode);
  } finally {
    await db.close();
  }
});

test.afterAll(async () => {
  const db = e2eDatabase();
  try {
    await cleanup(db);
  } finally {
    await db.close();
  }
});

test('P24 库存综合搜索：不选货主输入 003/011/014 命中真实商品编码；内部 UUID 不命中；商品编码字段可选项', async ({ page }) => {
  // 主套件共享同一测试库：其它 spec 也会创建编码/型号包含 "003" 的合成商品。
  // 用契约允许的最大页大小（200）取回全部命中，避免仅看默认第 1 页 20 行时把“003 不在首页”误判为搜索失败；
  // 查询仍是“不选货主 + 综合搜索 003”，不增加货主/精确编码过滤，原有断言全部保留。
  await page.goto('/stock/query?pageSize=200');
  await expect(page.getByTestId('stock-list')).toBeVisible();
  const filters = page.getByTestId('list-filters');
  const search = filters.getByLabel('综合搜索');
  const query = filters.getByRole('button', { name: /^查\s*询$/ });
  expect(new URL(page.url()).searchParams.get('owner')).toBeNull();
  async function runSearch(text: string) {
    await search.fill(text);
    const pending = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/v1/web/lists/stock');
    await query.click();
    const response = await pending;
    expect(response.status()).toBe(200);
    const body = (await response.json()).data;
    return body as { total: number; items: Array<{ productCode: string; ownerCode: string }> };
  }

  // 综合搜索（默认 all，不选货主）：003/011/014 分别命中各自真实商品编码；内部 UUID 商品不参与。
  const hit003 = await runSearch('003');
  expect(hit003.total).toBeGreaterThan(0);
  expect(hit003.items.map((item) => item.productCode)).toContain('003');
  expect(hit003.items.some((item) => item.productCode === internalCode)).toBe(false);
  await expect(page.getByTestId('stock-list')).toContainText('003');
  const hit011 = await runSearch('011');
  expect(hit011.items.some((item) => item.productCode === '011' && item.ownerCode === OWNER_011)).toBe(true);
  await expect(page.getByTestId('stock-list')).toContainText('011');
  const hit014 = await runSearch('014');
  expect(hit014.items.some((item) => item.productCode === '014' && item.ownerCode === OWNER_014)).toBe(true);
  await expect(page.getByTestId('stock-list')).toContainText('014');
  const missUuid = await runSearch(internalCode);
  expect(missUuid.total).toBe(0);
  expect(missUuid.items.some((item) => item.productCode === internalCode)).toBe(false);
  await expect(page.getByTestId('stock-list').locator('tbody tr[data-row-key]')).toHaveCount(0);

  // 搜索项切换到「商品编码」：字段选项存在，003 精确命中；内部 UUID 仍不命中。
  await search.fill('');
  await filters.getByLabel('搜索项').click();
  await expect(
    page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '商品编码' }).first(),
  ).toBeVisible();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: '商品编码' })
    .first()
    .click();
  const fieldHit = await runSearch('003');
  // Full-suite shared DB may contain other synthetic products whose code also contains "003"
  // (e.g. WL-P000003); the field filter must still hit the real 003 and exclude internal UUID codes.
  expect(fieldHit.items.map((item) => item.productCode)).toContain('003');
  expect(fieldHit.items.every((item) => item.productCode.includes('003'))).toBe(true);
  expect(fieldHit.items.some((item) => item.productCode === internalCode)).toBe(false);
  const fieldMiss = await runSearch(internalCode);
  expect(fieldMiss.total).toBe(0);
});

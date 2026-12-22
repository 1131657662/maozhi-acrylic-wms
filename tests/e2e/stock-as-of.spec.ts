import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { expect, type Page } from '@playwright/test';
import {
  businessErrorText,
  shanghaiToday,
  stockAsOfCopy,
  STOCK_AS_OF_EXPORT_HEADERS,
  STOCK_AS_OF_PRODUCT_HEADERS,
  STOCK_AS_OF_RECONCILIATION_HEADERS,
  STOCK_AS_OF_WAREHOUSE_HEADERS,
  WEB_LIST_VIEW_SCHEMA_VERSION,
} from '@wms/contracts';
import type { Database } from '../../apps/api/src/db/mysql';
import { STOCK_AS_OF_SOURCE_NOTE } from '../../apps/api/src/features/stock/as-of-export';
import { test } from './list-test';
import { e2eDatabase, post } from './inventory-helpers';
import { chooseOwner } from './owner-filter-helpers';
import { insertStockCell, stockTable } from '../../scripts/stock-fixture';

const DAY_MS = 86_400_000;

function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function previousMonthEnd(today: string): string {
  return shiftDay(`${today.slice(0, 7)}-01`, -1);
}

const asOfPath = '/api/v1/stock/as-of';
const isAsOf = (url: string) => new URL(url).pathname === asOfPath;

interface SeedInput {
  name: string;
  packages: number;
  tonnes: string;
  effectiveDate: string;
  /** 已有商品编码：同一商品跨仓/多笔流水时复用，不再新建商品档案。 */
  code?: string;
  ownerCode?: string;
  ownerName?: string;
  warehouseCode?: string;
  warehouseName?: string;
  externalCode?: string;
  model?: string;
}

interface Seeded {
  code: string;
  name: string;
}

/** 用例自带的货主：所有断言按该货主收窄，只校验本夹具数据。 */
interface SeedOwner {
  code: string;
  name: string;
}

interface SeedContext {
  products: Seeded[];
  owners: string[];
  warehouses: string[];
}

/**
 * 截止库存夹具：直接写已入账流水（一次性测试库）。
 * 与 stock-as-of-fixtures.ts 同口径，额外支持第二个货主/仓库与业务编码，用于单家范围与文件名区分。
 */
async function seedAsOf(db: Database, rows: SeedInput[]): Promise<SeedContext> {
  const defaultOwner = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
  const context: SeedContext = { products: [], owners: [], warehouses: [] };
  for (const row of rows) {
    const ownerCode = row.ownerCode ?? defaultOwner;
    if (row.ownerCode && row.ownerName) {
      await db.run(
        `INSERT IGNORE INTO master_owners(code,name,active,is_default,created_at,updated_at,source_del_flag)
        VALUES(?,?,1,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
        [ownerCode, row.ownerName],
      );
      if (!context.owners.includes(ownerCode)) context.owners.push(ownerCode);
    }
    const warehouseCode = row.warehouseCode ?? 'DEMO-WH';
    if (row.warehouseCode) {
      await db.run(
        'INSERT IGNORE INTO master_warehouses(code,name,active,created_at,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))',
        [warehouseCode, row.warehouseName ?? row.warehouseCode],
      );
      if (!context.warehouses.includes(warehouseCode)) context.warehouses.push(warehouseCode);
    }
    const code = row.code ?? `ASOF-${randomUUID().slice(0, 8)}`;
    if (!row.code)
      await db.run(
        `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,origin_kind,inventory_eligible,model,external_code,source_del_flag)
        VALUES(?,UUID(),?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product','legacy',1,?,?,0)`,
        [code, ownerCode, row.name, row.model ?? null, row.externalCode ?? null],
      );
    await db.run(
      `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,created_at,source_business_type,effective_date,effective_date_source)
      VALUES(?,?,?,?,?,UTC_TIMESTAMP(3),'as_of_fixture',?,'business_date')`,
      [warehouseCode, ownerCode, code, row.packages, row.tonnes, row.effectiveDate],
    );
    if (!context.products.some((item) => item.code === code)) context.products.push({ code, name: row.name });
  }
  return context;
}

interface CleanupDocuments {
  /** 本用例创建的待确认入库单：先删行/单，再删商品，避免 inbound_lines 的商品外键。 */
  receiptIds?: string[];
  /** 本用例创建的出库计划：先删依赖单据的关联表/行/单，再删商品。 */
  orderIds?: string[];
}

/**
 * 收尾：按外键依赖顺序删掉本用例新增的单据/流水/商品/货主/仓库。
 * 商品被 inbound_lines/outbound_lines 等以 ON DELETE RESTRICT 引用，必须先清单据再删商品。
 */
async function cleanupSeed(context: SeedContext, documents: CleanupDocuments = {}): Promise<void> {
  const db = e2eDatabase();
  const marks = (items: unknown[]) => items.map(() => '?').join(',');
  const codes = context.products.map((item) => item.code);
  const receiptIds = documents.receiptIds ?? [];
  const orderIds = documents.orderIds ?? [];
  try {
    if (codes.length) {
      // 1) 流水同时引用入库单/出库单，先删流水。
      await db.run(
        `DELETE FROM stock_journal WHERE product_code IN (${marks(codes)})`,
        codes,
      );
      // 2) 入库：明细行（商品外键）→ 单据头。
      await db.run(`DELETE FROM inbound_lines WHERE product_code IN (${marks(codes)})`, codes);
      if (receiptIds.length) {
        await db.run(`DELETE FROM inbound_lines WHERE receipt_id IN (${marks(receiptIds)})`, receiptIds);
        await db.run(`DELETE FROM inbound_receipts WHERE id IN (${marks(receiptIds)})`, receiptIds);
      }
      // 3) 出库：依赖单据的关联表 → 明细行 → 单据头（车辆使用记录等同样 ON DELETE RESTRICT）。
      if (orderIds.length) {
        await db.run(`DELETE FROM vehicle_document_uses WHERE document_id IN (${marks(orderIds)})`, orderIds);
        await db.run(`DELETE FROM outbound_plan_exposures WHERE plan_id IN (${marks(orderIds)})`, orderIds);
        await db.run(`DELETE FROM outbound_line_closures WHERE order_id IN (${marks(orderIds)})`, orderIds);
        await db.run(`DELETE FROM outbound_pending_items WHERE order_id IN (${marks(orderIds)})`, orderIds);
        await db.run(`DELETE FROM outbound_plan_changes WHERE order_id IN (${marks(orderIds)})`, orderIds);
      }
      await db.run(`DELETE FROM outbound_lines WHERE product_code IN (${marks(codes)})`, codes);
      if (orderIds.length) {
        await db.run(`DELETE FROM outbound_lines WHERE order_id IN (${marks(orderIds)})`, orderIds);
        await db.run(`DELETE FROM outbound_orders WHERE id IN (${marks(orderIds)})`, orderIds);
      }
      // 4) 商品档案。
      await db.run(`DELETE FROM master_products WHERE code IN (${marks(codes)})`, codes);
    }
    if (context.owners.length) await db.run(`DELETE FROM master_owners WHERE code IN (${marks(context.owners)})`, context.owners);
    if (context.warehouses.length)
      await db.run(`DELETE FROM master_warehouses WHERE code IN (${marks(context.warehouses)})`, context.warehouses);
  } finally {
    await db.close();
  }
}

async function seedAndClose(rows: SeedInput[]): Promise<SeedContext> {
  const db = e2eDatabase();
  try {
    return await seedAsOf(db, rows);
  } finally {
    await db.close();
  }
}

/** 批量夹具（>200 行场景）：一条多值 INSERT 写商品与流水，避免逐行往返拖慢用例。 */
async function seedManyAndClose(
  count: number,
  effectiveDate: string,
  prefix: string,
  owner: SeedOwner,
): Promise<SeedContext> {
  const db = e2eDatabase();
  try {
    await db.run(
      `INSERT IGNORE INTO master_owners(code,name,active,is_default,created_at,updated_at,source_del_flag)
      VALUES(?,?,1,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
      [owner.code, owner.name],
    );
    const codes = Array.from({ length: count }, (_, index) => `${prefix}${String(index).padStart(3, '0')}`);
    const names = codes.map((_, index) => `${prefix}商品 ${index + 1}`);
    const productValues = codes
      .map(
        () =>
          `(?,UUID(),?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product','legacy',1,NULL,NULL,0)`,
      )
      .join(',');
    await db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,origin_kind,inventory_eligible,model,external_code,source_del_flag)
      VALUES ${productValues}`,
      codes.flatMap((code, index) => [code, owner.code, names[index]]),
    );
    const journalValues = codes
      .map(() => `('DEMO-WH',?,?,1,'0.1000',UTC_TIMESTAMP(3),'as_of_fixture',?,'business_date')`)
      .join(',');
    await db.run(
      `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,created_at,source_business_type,effective_date,effective_date_source)
      VALUES ${journalValues}`,
      codes.flatMap((code) => [owner.code, code, effectiveDate]),
    );
    return {
      products: codes.map((code, index) => ({ code, name: names[index]! })),
      owners: [owner.code],
      warehouses: [],
    };
  } finally {
    await db.close();
  }
}

/** F-04R：筛选区两行、包/吨输入框可用宽度、页面零横滚；同时重拍双尺寸截图。 */
async function assertFilterLayout(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 960 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.getByTestId('as-of-filter-row-1')).toBeVisible();
  await expect(page.getByTestId('as-of-filter-row-2')).toBeVisible();
  // 没有第三行：所有表单项都挂在两行容器内。
  const strays = await page.getByTestId('as-of-filters').evaluate(
    (form) =>
      [...form.querySelectorAll('.ant-form-item')].filter(
        (item) => !item.closest('[data-testid^="as-of-filter-row-"]'),
      ).length,
  );
  expect(strays).toBe(0);
  const rows = await page.evaluate(() => {
    const list = [...document.querySelectorAll<HTMLElement>('[data-testid^="as-of-filter-row-"]')];
    return list.map((row) => {
      const box = row.getBoundingClientRect();
      return { top: Math.round(box.top), height: Math.round(box.height) };
    });
  });
  expect(rows).toHaveLength(2);
  // 两行各自单行高：标签 + 控件约 70–90px，超过即说明行内控件被挤到折行。
  expect(rows[0]!.height).toBeLessThan(120);
  expect(rows[1]!.height).toBeLessThan(120);
  expect(rows[1]!.top).toBeGreaterThan(rows[0]!.top);
  // 包/吨 InputNumber 可用宽度（不得出现 ~50px 的「最…」截断）：
  // 控件宽度 ≥ 80px、输入区 ≥ 64px，占位符只用「≥/≤」单字符。
  const widths = await page.evaluate(() => {
    const inputs = [...document.querySelectorAll('input')];
    const pick = (label: string) => {
      const input = inputs.find((el) => el.getAttribute('aria-label') === label);
      if (!input) return { input: 0, control: 0 };
      const control = input.closest('.ant-input-number');
      return {
        input: input.getBoundingClientRect().width,
        control: control ? control.getBoundingClientRect().width : 0,
      };
    };
    return { packages: pick('包数范围最小'), tonnes: pick('吨数范围最小') };
  });
  expect(widths.packages.control).toBeGreaterThanOrEqual(80);
  expect(widths.tonnes.control).toBeGreaterThanOrEqual(80);
  expect(widths.packages.input).toBeGreaterThanOrEqual(64);
  expect(widths.tonnes.input).toBeGreaterThanOrEqual(64);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `.local/evidence/p17/as-of-${width}.png`, fullPage: true, animations: 'disabled' });
}

async function openPage(page: Page, query: string): Promise<URL> {
  const response = page.waitForResponse((res) => isAsOf(res.url()));
  await page.goto(`/stock/as-of${query}`);
  const url = new URL((await response).url());
  await expect(page.getByTestId('stock-as-of')).toBeVisible();
  await expect(page.getByTestId('as-of-kpi-onHand-value')).toBeVisible();
  return url;
}

async function headerLabel(page: Page, owners: number, rows: number): Promise<void> {
  await expect(page.getByTestId('as-of-export-primary')).toHaveText(`导出 ${owners} 家 · ${rows} 行`);
}

/** 点「查询」并等本次截止查询返回（422 也算返回，用于统计方式/范围失效断言）。 */
async function submitQuery(page: Page): Promise<URL> {
  const response = page.waitForResponse((res) => isAsOf(res.url()));
  await page.getByRole('button', { name: /^查\s*询$/ }).click();
  return new URL((await response).url());
}

async function openDialog(page: Page) {
  await page.getByTestId('as-of-export-preview-open').click();
  const dialog = page.getByTestId('as-of-export-dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function closeDialog(page: Page): Promise<void> {
  await page.getByTestId('as-of-export-close').click();
  await expect(page.getByTestId('as-of-export-dialog')).toHaveCount(0);
}

async function download(page: Page, trigger: () => Promise<void>): Promise<{ name: string; path: string }> {
  const [event] = await Promise.all([page.waitForEvent('download'), trigger()]);
  return { name: event.suggestedFilename(), path: (await event.path())! };
}

async function workbook(path: string): Promise<ExcelJS.Workbook> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await readFile(path));
  return book;
}

function allCellText(book: ExcelJS.Workbook): string {
  const values: string[] = [];
  book.eachSheet((sheet) => {
    sheet.eachRow((row) => row.eachCell((cell) => values.push(cell.text)));
  });
  return values.join('\n');
}

/**
 * 分仓明细数据行（T12 回读口径：表头在第 8 行、数据从第 9 行起，跳过合计行）。
 * ExcelJS 的 col 是 1-based；这里把表头文本直接映射为列号，避免 indexOf + 1 的 off-by-one 错列。
 */
function warehouseRows(book: ExcelJS.Workbook): { name: string; model: string; packages: string; weight: string }[] {
  const sheet = book.getWorksheet('分仓明细');
  if (!sheet) return [];
  const columns: Record<string, number> = {};
  sheet.getRow(8).eachCell((cell, col) => {
    columns[cell.text] = col;
  });
  const nameCol = columns['品名'];
  const modelCol = columns['型号'];
  const packagesCol = columns['包数'];
  const weightCol = columns['重量（吨）'];
  if (!nameCol || !modelCol || !packagesCol || !weightCol) return [];
  const list: { name: string; model: string; packages: string; weight: string }[] = [];
  for (let r = 9; r <= sheet.rowCount; r += 1) {
    const row = sheet.getRow(r);
    const name = row.getCell(nameCol).text;
    if (!name) continue;
    // 包数/重量是数值单元格：ExcelJS 的 cell.text 不套 numFmt，重量按 4 位小数回读验证。
    const packagesValue = row.getCell(packagesCol).value;
    const weightValue = row.getCell(weightCol).value;
    list.push({
      name,
      model: row.getCell(modelCol).text,
      packages: typeof packagesValue === 'number' ? String(packagesValue) : row.getCell(packagesCol).text,
      weight: typeof weightValue === 'number' ? weightValue.toFixed(4) : row.getCell(weightCol).text,
    });
  }
  return list;
}

/** 只建档、不写流水：用于「有效但无余额」与「仅待确认」的商品夹具。 */
async function seedProductOnly(
  ownerCode: string,
  name: string,
  model: string | null,
  externalCode: string | null,
): Promise<string> {
  const db = e2eDatabase();
  try {
    const code = `ASOF-P-${randomUUID().slice(0, 8)}`;
    await db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,origin_kind,inventory_eligible,model,external_code,source_del_flag)
      VALUES(?,UUID(),?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product','legacy',1,?,?,0)`,
      [code, ownerCode, name, model, externalCode],
    );
    return code;
  } finally {
    await db.close();
  }
}

test('截止库存范围写 URL：刷新与浏览器返回恢复同一范围，非法层与未来日期明确提示并禁导出', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -5);
  const seed = await seedAndClose([
    { name: '截止恢复商品 · 短纤', packages: 2, tonnes: '0.6050', effectiveDate: mid, model: 'ASOF-M1' },
  ]);
  try {
    const query = `?date=${mid}&owner=DEMO-SUPPLIER&warehouseCodes=DEMO-WH&productModel=ASOF-M1&keyword=${encodeURIComponent('短纤')}&layer=aggregate&summaryBy=warehouse&pageSize=100&sortBy=packages&direction=desc`;
    const url = await openPage(page, query);
    expect(url.searchParams.get('owner')).toBe('DEMO-SUPPLIER');
    expect(url.searchParams.get('warehouseCodes')).toBe('DEMO-WH');
    expect(url.searchParams.get('productModel')).toBe('ASOF-M1');
    expect(url.searchParams.get('keyword')).toBe('短纤');
    expect(url.searchParams.get('layer')).toBe('aggregate');
    expect(url.searchParams.get('summaryBy')).toBe('warehouse');
    expect(url.searchParams.get('pageSize')).toBe('100');
    expect(url.searchParams.get('sortBy')).toBe('packages');

    // 刷新：同一 URL 发出同一组范围条件，不会回退到全部货主/全部仓库。
    const reloaded = page.waitForResponse((res) => isAsOf(res.url()));
    await page.reload();
    const again = new URL((await reloaded).url());
    expect(again.searchParams.get('owner')).toBe('DEMO-SUPPLIER');
    expect(again.searchParams.get('warehouseCodes')).toBe('DEMO-WH');
    expect(again.searchParams.get('productModel')).toBe('ASOF-M1');

    // 浏览器返回：回到上一个更窄的地址，前进恢复该范围。
    const narrow = `?date=${mid}&product=${encodeURIComponent(seed.products[0]!.code)}`;
    await page.goto(`/stock/as-of${narrow}`);
    await expect.poll(() => new URL(page.url()).searchParams.get('product')).toBe(seed.products[0]!.code);
    await page.goto(`/stock/as-of${query}`);
    await expect.poll(() => new URL(page.url()).searchParams.get('owner')).toBe('DEMO-SUPPLIER');
    await page.goBack();
    await expect.poll(() => new URL(page.url()).searchParams.get('product')).toBe(seed.products[0]!.code);

    // 无效层：不发请求、不显示任何库存，提示失效并禁止导出。
    const requests: string[] = [];
    page.on('request', (request) => {
      if (isAsOf(request.url())) requests.push(request.url());
    });
    await page.goto(`/stock/as-of?date=${mid}&layer=bogus`);
    await expect(page.getByTestId('as-of-invalid')).toBeVisible();
    await expect(page.getByTestId('as-of-invalid')).toContainText('原筛选范围已失效，未加载其他库存');
    await expect(page.getByTestId('as-of-invalid')).toContainText('库存计量方式条件无法识别');
    await expect(page.getByTestId('stock-as-of')).not.toContainText('截止恢复商品');
    await expect(page.getByTestId('as-of-export-primary')).toBeDisabled();
    expect(requests).toHaveLength(0);
    await page.getByTestId('as-of-invalid-retry').click();
    // F-06：重新查询只移除不可用的层条件，日期与原条件保留，不重置成全量。
    await expect.poll(() => new URL(page.url()).searchParams.get('date')).toBe(mid);
    await expect.poll(() => new URL(page.url()).searchParams.has('layer')).toBe(false);
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toBeVisible();

    // 未来日期：服务端明确拒绝，页面同样禁导出，绝不换成可查范围。
    const future = shiftDay(today, 1);
    await page.goto(`/stock/as-of?date=${future}`);
    await expect(page.getByTestId('as-of-invalid')).toBeVisible();
    await expect(page.getByTestId('as-of-invalid')).toContainText(stockAsOfCopy.futureDate);
    await expect(page.getByTestId('as-of-export-primary')).toBeDisabled();

    await openPage(page, narrow);
    await expect(page.getByTestId('stock-as-of')).not.toContainText('供应商');
    await expect(page.getByTestId('stock-as-of')).not.toContainText('DEMO-SUPPLIER');
    expect(page.url()).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i);
  } finally {
    await cleanupSeed(seed);
  }
});

test('KPI/汇总/明细：4 项指标、按货主与按仓库汇总列、服务端分页合计不受当前页影响', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -6);
  // 断言只针对本用例的货主：同测试库其他 spec 在相同日期上的库存不参与统计。
  const owner: SeedOwner = { code: 'ASOF-OWNER-PAGE', name: '截止分页货主' };
  const context = await seedAndClose(
    Array.from({ length: 55 }, (_, index) => ({
      name: `截止分页商品 ${String(index + 1).padStart(2, '0')}`,
      packages: 1,
      tonnes: '0.1000',
      effectiveDate: mid,
      model: 'ASOF-PAGE',
      ownerCode: owner.code,
      ownerName: owner.name,
    })),
  );
  try {
    await openPage(page, `?date=${mid}&owner=${owner.code}&pageSize=50&sortBy=packages&direction=desc`);
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('5.5000 吨');
    await expect(page.getByTestId('as-of-kpi-onHand-sub')).toHaveText('55 包');
    await expect(page.getByTestId('as-of-kpi-scope-value')).toHaveText('1 个货主 · 55 款');
    await expect(page.getByTestId('as-of-kpi-scope-sub')).toHaveText('55 行库存 · 1 个仓库');
    await expect(page.getByTestId('as-of-kpi-negativeRows-value')).toHaveText('0 行');
    await expect(page.getByTestId('as-of-kpi-pendingInbound')).toHaveText('入库 0 张');
    await expect(page.getByTestId('as-of-kpi-pendingOutbound')).toHaveText('出库 0 张');

    const summaryRows = page.getByTestId('as-of-summary-table').locator('tbody tr[data-row-key]');
    await expect(summaryRows).toHaveCount(1);
    const cells = summaryRows.first().locator('td');
    await expect(cells.nth(0)).toHaveText(owner.name);
    await expect(cells.nth(1)).toHaveText('1');
    await expect(cells.nth(2)).toHaveText('55');
    await expect(cells.nth(3)).toHaveText('55');
    await expect(cells.nth(4)).toHaveText('55');
    await expect(cells.nth(5)).toHaveText('5.5000');
    await expect(cells.nth(6)).toHaveText('0');
    await expect(page.getByTestId('as-of-warehouse-total-row')).toContainText('55');

    // 分页只影响明细行；KPI 与合计仍是全筛选。
    await expect(page.getByTestId('as-of-table').locator('tbody tr[data-row-key]')).toHaveCount(50);
    await page.locator('.ant-pagination-item-2').click();
    await expect.poll(() => new URL(page.url()).searchParams.get('page')).toBe('2');
    await expect(page.getByTestId('as-of-table').locator('tbody tr[data-row-key]')).toHaveCount(5);
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('5.5000 吨');
    await expect(page.getByTestId('as-of-warehouse-total-row')).toContainText('55');

    // 汇总视角写 URL：按仓库后列与行都换成仓库口径。
    await page.getByTestId('as-of-summary-mode').getByText('按仓库').click();
    await expect.poll(() => new URL(page.url()).searchParams.get('summaryBy')).toBe('warehouse');
    const warehouseRows = page.getByTestId('as-of-summary-table').locator('tbody tr[data-row-key]');
    await expect(warehouseRows).toHaveCount(1);
    await expect(warehouseRows.first().locator('td').nth(0)).toHaveText('合成仓库');
    // T3b：按仓库汇总的「货主数」直接取 summary[].ownerCount（全筛选集，服务端值）。
    await expect(warehouseRows.first().locator('td').nth(1)).toHaveText('1');
    await expect(warehouseRows.first().locator('td').nth(2)).toHaveText('55');
    await expect(page.getByTestId('as-of-warehouse-total-row').locator('td').nth(1)).toHaveText('1');
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('5.5000 吨');
  } finally {
    await cleanupSeed(context);
  }
});

test('待确认入库/出库独立页签：按业务日期列出未入账单据，不计入合计，出库列头为当前待发', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -5);
  const context = await seedAndClose([
    { name: '截止验收商品 · 待确认', packages: 1, tonnes: '0.3025', effectiveDate: mid },
  ]);
  let receiptId: string | undefined;
  let orderId: string | undefined;
  try {
    const productCode = context.products[0]!.code;
    const receipt = await post(page, '/inbound', {
      warehouseCode: 'DEMO-WH',
      ownerCode: 'DEMO-SUPPLIER',
      businessDate: mid,
      lines: [{ productCode, packages: 3, weightGrams: 907500 }],
    });
    expect(receipt.status()).toBe(200);
    const receiptBody = (await receipt.json()).data as { id: string; receiptNo: string };
    receiptId = receiptBody.id;
    const receiptNo = receiptBody.receiptNo;
    const plan = await post(page, '/outbound', {
      customerCode: 'DEMO-CUST-1',
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P17-E2E-01',
      businessDate: mid,
      lines: [{ productCode, plannedPackages: 2, plannedWeightGrams: 605000 }],
    });
    expect(plan.status()).toBe(200);
    const planBody = (await plan.json()).data as { id: string; orderNo: string };
    orderId = planBody.id;
    const orderNo = planBody.orderNo;

    await openPage(page, `?date=${mid}&product=${encodeURIComponent(productCode)}`);
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.3025 吨');
    await expect(page.getByTestId('as-of-kpi-pendingInbound')).toHaveText('入库 1 张');
    await expect(page.getByTestId('as-of-kpi-pendingOutbound')).toHaveText('出库 1 张');

    await page.getByRole('tab', { name: /待确认入库/ }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('tab')).toBe('pending-inbound');
    const inbound = page.getByTestId('as-of-pending-inbound');
    await expect(inbound.getByTestId('as-of-pending-inbound-total')).toHaveText('共 1 条');
    await expect(inbound).toContainText(receiptNo);
    await expect(inbound).toContainText('不计入截止库存汇总');
    const inboundCells = inbound.locator('tbody tr[data-row-key]').first().locator('td');
    await expect(inboundCells.nth(1)).toHaveText(mid);
    await expect(inboundCells.nth(4)).toHaveText('3');
    await expect(inboundCells.nth(5)).toHaveText('0.9075');

    await page.getByRole('tab', { name: /待确认出库/ }).click();
    const outbound = page.getByTestId('as-of-pending-outbound');
    await expect(outbound.getByTestId('as-of-pending-outbound-total')).toHaveText('共 1 条');
    await expect(outbound).toContainText(orderNo);
    await expect(outbound).toContainText('当前待发是当前未发量，不是截止日余额');
    await expect(outbound).toContainText('当前待发包数');
    await expect(outbound).toContainText('当前待发吨数');
    const outboundCells = outbound.locator('tbody tr[data-row-key]').first().locator('td');
    await expect(outboundCells.nth(1)).toHaveText(mid);
    await expect(outboundCells.nth(2)).toHaveText('计划中');
    await expect(outboundCells.nth(5)).toHaveText('2');
    await expect(outboundCells.nth(6)).toHaveText('0.6050');

    // F-06/P24：待确认子列表按真实系统商品编码（非内部 UUID）精确搜索命中；all 综合搜索同样纳入。
    await openPage(
      page,
      `?date=${mid}&searchText=${encodeURIComponent(productCode)}&searchField=productCode&searchExact=1&tab=pending-inbound`,
    );
    const inboundSearch = page.getByTestId('as-of-pending-inbound');
    await expect(inboundSearch.getByTestId('as-of-pending-inbound-total')).toHaveText('共 1 条');
    await expect(inboundSearch).toContainText(receiptNo);
    await openPage(
      page,
      `?date=${mid}&searchText=${encodeURIComponent(`${productCode}-NO-MATCH`)}&searchField=productCode&searchExact=1&tab=pending-inbound`,
    );
    await expect(page.getByTestId('as-of-pending-inbound')).toContainText('共 0 条');

    // 恢复原商品范围后再看明细（上一步 productCode 搜索不命中，会过滤掉该商品）。
    await openPage(page, `?date=${mid}&product=${encodeURIComponent(productCode)}`);
    await page.getByRole('tab', { name: /库存明细/ }).click();
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.3025 吨');
  } finally {
    // 先清单据再删商品：inbound_lines/outbound_lines 以 ON DELETE RESTRICT 引用 master_products。
    await cleanupSeed(context, {
      receiptIds: receiptId ? [receiptId] : [],
      orderIds: orderId ? [orderId] : [],
    });
  }
});

test('导出范围与页头一致：页头显示货主数与行数，单家只在本次下载收窄，关闭后页头恢复', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -4);
  // 两家本用例货主：页头/预览/文件都以这两家为全集，其他 spec 的数据不进入断言。
  const ownerA: SeedOwner = { code: 'ASOF-OWNER-A', name: '截止单家货主甲' };
  const ownerB: SeedOwner = { code: 'ASOF-OWNER-B', name: '截止单家货主乙' };
  const context = await seedAndClose([
    {
      name: '截止一家商品',
      packages: 2,
      tonnes: '0.6050',
      effectiveDate: mid,
      ownerCode: ownerA.code,
      ownerName: ownerA.name,
    },
    {
      name: '截止二家商品',
      packages: 3,
      tonnes: '0.9075',
      effectiveDate: mid,
      ownerCode: ownerB.code,
      ownerName: ownerB.name,
      warehouseCode: 'ASOF-WH2',
      warehouseName: '截止二仓',
    },
  ]);
  try {
    await openPage(page, `?date=${mid}&owner=${ownerA.code},${ownerB.code}`);
    await headerLabel(page, 2, 2);
    await expect(page.getByTestId('as-of-range-line')).toContainText('2 家货主 · 全部 2 行');
    await expect(page.getByTestId('as-of-range-line')).toContainText('不受当前分页影响');

    const dialog = await openDialog(page);
    await expect(dialog.getByTestId('as-of-export-scope')).toContainText('当前筛选全部（2 家）');
    await expect(dialog.getByTestId('as-of-export-counts')).toContainText('2 行');
    await expect(dialog.getByTestId('as-of-export-counts')).toContainText('2 款');
    // F-12：预览直接显示服务端货主数与仓库数。
    await expect(page.getByTestId('as-of-export-scope-counts')).toHaveText('2 家货主 · 2 个仓库');
    await expect(page.getByTestId('as-of-export-filename')).toContainText('多货主');
    await expect(page.getByTestId('as-of-export-filename')).toContainText('2款_2行');

    // 单家：只影响本次下载；弹窗明确写「仅本次下载」与覆盖仓库数。
    await dialog.getByTestId('as-of-export-scope').click();
    await page.locator('.ant-select-item-option').filter({ hasText: ownerB.name }).first().click();
    await expect(dialog.getByTestId('as-of-export-single-owner')).toContainText(ownerB.name);
    await expect(dialog.getByTestId('as-of-export-single-owner')).toContainText('覆盖 1 个仓库');
    await expect(dialog.getByTestId('as-of-export-counts')).toContainText('1 行');
    await expect(page.getByTestId('as-of-export-filename')).toContainText(ownerB.name);
    await expect(page.getByTestId('as-of-export-download')).toBeEnabled();
    const single = await download(page, () => page.getByTestId('as-of-export-download').click());
    expect(single.name).toContain(ownerB.name);
    expect(single.name).toContain('1款_1行');
    const singleBook = await workbook(single.path);
    const singleText = allCellText(singleBook);
    expect(singleText).toContain(ownerB.name);
    expect(singleText).not.toContain(ownerA.name);
    expect(singleText).not.toContain('截止一家商品');

    // 关闭后页头范围不变（仍是 2 家 2 行）。
    await headerLabel(page, 2, 2);
    await expect(page.getByTestId('as-of-range-line')).toContainText('2 家货主 · 全部 2 行');

    // D3 严格：关闭单家预览后，再点页头主导出先重开范围预览确认（不直接下载全部货主）。
    await expect(page.getByTestId('as-of-reconfirm-note')).toBeVisible();
    await page.getByTestId('as-of-export-primary').click();
    const confirm = page.getByTestId('as-of-export-dialog');
    await expect(confirm).toBeVisible();
    await expect(page.getByTestId('as-of-export-counts')).toContainText('2 行');
    // 确认范围后仍是当前有效全筛选。
    const all = await download(page, () => page.getByTestId('as-of-export-download').click());
    expect(all.name).toContain('多货主');
    const allBook = await workbook(all.path);
    const allText = allCellText(allBook);
    expect(allText).toContain(ownerA.name);
    expect(allText).toContain(ownerB.name);

    // 货主多选写 URL：页头范围随筛选收窄到 1 家 1 行。
    await openPage(page, `?date=${mid}`);
    await chooseOwner(page, page.getByTestId('stock-as-of'), ownerB.name);
    const narrowed = page.waitForResponse(
      (res) => isAsOf(res.url()) && new URL(res.url()).searchParams.get('owner') === ownerB.code,
    );
    await page.getByRole('button', { name: /^查\s*询$/ }).click();
    await narrowed;
    await expect.poll(() => new URL(page.url()).searchParams.get('owner')).toBe(ownerB.code);
    await headerLabel(page, 1, 1);
  } finally {
    await cleanupSeed(context);
  }
});

test('导出预览：三工作表前 5 行、CSV 选项、文件内注明截止日与有效范围，同款可区分', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -3);
  const owner: SeedOwner = { code: 'ASOF-OWNER-RECON', name: '截止对账货主' };
  const context = await seedAndClose([
    {
      name: '截止对账商品甲',
      packages: 2,
      tonnes: '0.6050',
      effectiveDate: mid,
      externalCode: '0006',
      ownerCode: owner.code,
      ownerName: owner.name,
    },
    {
      name: '截止对账商品乙',
      packages: 1,
      tonnes: '0.3025',
      effectiveDate: mid,
      externalCode: '0012',
      ownerCode: owner.code,
      ownerName: owner.name,
    },
  ]);
  try {
    await openPage(page, `?date=${mid}&owner=${owner.code}&summaryBy=owner`);
    await headerLabel(page, 1, 2);
    const dialog = await openDialog(page);
    await expect(dialog.getByTestId('as-of-export-range')).toContainText(`截止 ${mid}`);
    await expect(dialog.getByTestId('as-of-export-range')).toContainText('全部库存');
    await expect(page.getByTestId('as-of-export-filename')).toContainText(`${mid}`);
    await expect(page.getByTestId('as-of-export-filename')).toContainText('2款_2行');
    await expect(dialog.getByTestId('as-of-export-sheets')).toContainText('对账汇总');
    await expect(dialog.getByTestId('as-of-export-sheets')).toContainText('商品汇总');
    await expect(dialog.getByTestId('as-of-export-sheets')).toContainText('分仓明细');
    await expect(dialog.getByTestId('as-of-export-preview-table')).toContainText(owner.name);
    await dialog.getByTestId('as-of-export-sheets').getByText('商品汇总').click();
    await expect(dialog.getByTestId('as-of-export-preview-table')).toContainText('0006');
    await dialog.getByTestId('as-of-export-sheets').getByText('分仓明细').click();
    await expect(dialog.getByTestId('as-of-export-preview-table')).toContainText('合成仓库');

    const xlsx = await download(page, () => page.getByTestId('as-of-export-download').click());
    const book = await workbook(xlsx.path);
    expect(book.worksheets.map((sheet) => sheet.name)).toEqual(['对账汇总', '商品汇总', '分仓明细']);
    const reconciliation = book.getWorksheet('对账汇总')!;
    expect(reconciliation.getRow(1).getCell(1).text).toBe(stockAsOfCopy.reconciliationTitle);
    expect(reconciliation.getRow(2).getCell(2).text).toContain(mid);
    expect(reconciliation.getRow(3).getCell(1).text).toBe('有效范围');
    expect(STOCK_AS_OF_RECONCILIATION_HEADERS.map((_, index) => reconciliation.getRow(8).getCell(index + 1).text)).toEqual([
      ...STOCK_AS_OF_RECONCILIATION_HEADERS,
    ]);
    const product = book.getWorksheet('商品汇总')!;
    expect(STOCK_AS_OF_PRODUCT_HEADERS.map((_, index) => product.getRow(8).getCell(index + 1).text)).toEqual([
      ...STOCK_AS_OF_PRODUCT_HEADERS,
    ]);
    const codes = [product.getRow(9).getCell(2).text, product.getRow(10).getCell(2).text].sort();
    expect(codes).toEqual(['0006', '0012']);
    expect(product.getRow(9).getCell(2).value).toBe('0006');
    const warehouseSheet = book.getWorksheet('分仓明细')!;
    expect(STOCK_AS_OF_WAREHOUSE_HEADERS.map((_, index) => warehouseSheet.getRow(8).getCell(index + 1).text)).toEqual([
      ...STOCK_AS_OF_WAREHOUSE_HEADERS,
    ]);

    // CSV：固定 8 列明细 + 合计，文件名同样区分同日不同范围。
    await openDialog(page);
    await page.getByTestId('as-of-export-format').getByText('CSV 明细').click();
    const csv = await download(page, () => page.getByTestId('as-of-export-download').click());
    expect(csv.name.endsWith('.csv')).toBe(true);
    expect(csv.name).toContain('2款_2行');
    const text = (await readFile(csv.path, 'utf8')).replace(/^\ufeff/, '').trimEnd();
    const lines = text.split('\r\n');
    expect(lines[0]).toBe(STOCK_AS_OF_EXPORT_HEADERS.join(','));
    expect(lines).toHaveLength(4);
    expect(lines[3]!.startsWith('合计')).toBe(true);

    // 同一货主同一天的两款商品：文件名带业务编码与生成时刻，可区分。
    const first = await exportFor(page, mid, owner.code, context.products[0]!.code);
    const second = await exportFor(page, mid, owner.code, context.products[1]!.code);
    expect(first).toContain('1款_1行');
    expect(second).toContain('1款_1行');
    expect(first).not.toBe(second);
  } finally {
    await cleanupSeed(context);
  }
});

/** 单款导出：打开预览并下载，返回文件名。 */
async function exportFor(page: Page, date: string, ownerCode: string, code: string): Promise<string> {
  await openPage(page, `?date=${date}&owner=${ownerCode}&product=${encodeURIComponent(code)}`);
  await openDialog(page);
  const file = await download(page, () => page.getByTestId('as-of-export-download').click());
  return file.name;
}

test('旧版 8 列入口保留：legacy 文件名与旧表头、负数提示与合计不变', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -5);
  const context = await seedAndClose([
    { name: '截止验收商品 · 负数', packages: -1, tonnes: '-0.3025', effectiveDate: mid },
  ]);
  try {
    const productCode = context.products[0]!.code;
    await openPage(page, `?date=${mid}&product=${encodeURIComponent(productCode)}`);
    await expect(page.getByTestId('as-of-negative')).toHaveText(stockAsOfCopy.negative);
    await expect(page.getByTestId('as-of-kpi-negativeRows-value')).toHaveText('1 行');
    await openDialog(page);
    const legacy = await download(page, () => page.getByTestId('as-of-export-legacy').click());
    expect(legacy.name).toBe(`截止库存_${mid}.xlsx`);
    const book = await workbook(legacy.path);
    const sheet = book.getWorksheet('截止库存')!;
    expect(STOCK_AS_OF_EXPORT_HEADERS.map((_, index) => sheet.getRow(1).getCell(index + 1).text)).toEqual([
      ...STOCK_AS_OF_EXPORT_HEADERS,
    ]);
    expect(sheet.getRow(2).getCell(1).text).toBe('合成仓库');
    expect(sheet.getRow(2).getCell(2).text).toBe('合成货主');
    expect(sheet.getRow(2).getCell(3).text).toBe('截止验收商品 · 负数');
    expect(sheet.getRow(2).getCell(4).text).toBe('');
    expect(sheet.getRow(2).getCell(5).value).toBe(-1);
    expect(sheet.getRow(2).getCell(6).text).toBe('-0.3025');
    expect(sheet.getRow(2).getCell(7).text).toBe(mid);
    expect(sheet.getRow(2).getCell(8).text).toBe(stockAsOfCopy.negative);
    expect(sheet.getRow(3).getCell(1).text).toBe('合计');
    expect(sheet.getRow(3).getCell(5).text).toBe('-1');
    expect(allCellText(book)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/i);
  } finally {
    await cleanupSeed(context);
  }
});

test('按批/等级转截止时先提示范围变化：页头主按钮先打开预览，弹窗同样提示', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -4);
  const context = await seedAndClose([
    { name: '截止验收商品 · 加成', packages: 45, tonnes: '14.8724', effectiveDate: mid },
  ]);
  try {
    const productCode = context.products[0]!.code;
    await openPage(page, `?date=${mid}&product=${encodeURIComponent(productCode)}&batchNo=26A-101&grade=A`);
    await expect(page.getByTestId('as-of-scope-warning')).toBeVisible();
  await expect(page.getByTestId('as-of-scope-warning')).toContainText('截止库存按仓库、货主和商品合计，未限定批号、等级或单件重量');
    await expect(page.getByTestId('as-of-scope-chip')).toBeVisible();
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('14.8724 吨');

    await page.getByTestId('as-of-export-primary').click();
    const dialog = page.getByTestId('as-of-export-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('as-of-export-scope-warning')).toBeVisible();
    await expect(dialog.getByTestId('as-of-export-counts')).toContainText('1 行');
    await closeDialog(page);
    await expect(page.getByTestId('as-of-export-primary')).toHaveText('导出 1 家 · 1 行');
  } finally {
    await cleanupSeed(context);
  }
});

test('汇总仓库数/货主数直接取服务端值：跨仓同码、单仓与停用货主', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -3);
  const ownerA: SeedOwner = { code: 'ASOF-OWNER-SUM-A', name: '截止汇总货主甲' };
  const ownerB: SeedOwner = { code: 'ASOF-OWNER-SUM-B', name: '截止汇总停用货主' };
  const db = e2eDatabase();
  const context: SeedContext = { products: [], owners: [], warehouses: [] };
  const merge = (part: SeedContext) => {
    context.products.push(...part.products.filter((item) => !context.products.some((old) => old.code === item.code)));
    context.owners.push(...part.owners);
    context.warehouses.push(...part.warehouses);
  };
  try {
    // 同一款商品跨两个仓库（跨仓同码），另一款只在一个仓库。
    const {
      products: [crossWarehouse],
    } = await seedAsOf(db, [
      {
        name: '截止汇总商品 · 跨仓',
        packages: 2,
        tonnes: '0.6050',
        effectiveDate: mid,
        ownerCode: ownerA.code,
        ownerName: ownerA.name,
        warehouseCode: 'ASOF-WH-A',
        warehouseName: '汇总仓甲',
      },
    ]);
    merge(await seedAsOf(db, [
      {
        code: crossWarehouse!.code,
        name: crossWarehouse!.name,
        packages: 1,
        tonnes: '0.3025',
        effectiveDate: mid,
        ownerCode: ownerA.code,
        ownerName: ownerA.name,
        warehouseCode: 'ASOF-WH-B',
        warehouseName: '汇总仓乙',
      },
    ]));
    merge(await seedAsOf(db, [
      {
        name: '截止汇总商品 · 单仓',
        packages: 1,
        tonnes: '0.5000',
        effectiveDate: mid,
        ownerCode: ownerA.code,
        ownerName: ownerA.name,
        warehouseCode: 'ASOF-WH-A',
        warehouseName: '汇总仓甲',
      },
    ]));
    // 停用货主的库存仍按历史范围显示（截止页不按启用状态过滤）。
    merge(
      await seedAsOf(db, [
        {
          name: '截止汇总商品 · 停用货主',
          packages: 1,
          tonnes: '0.2500',
          effectiveDate: mid,
          ownerCode: ownerB.code,
          ownerName: ownerB.name,
          warehouseCode: 'ASOF-WH-A',
          warehouseName: '汇总仓甲',
        },
      ]),
    );
    await db.run('UPDATE master_owners SET active=0 WHERE code=?', [ownerB.code]);
  } finally {
    await db.close();
  }
  try {
    const row = (name: string) =>
      page.getByTestId('as-of-summary-table').locator('tbody tr[data-row-key]').filter({ hasText: name });
    await openPage(page, `?date=${mid}&owner=${ownerA.code},${ownerB.code}&summaryBy=owner`);
    await expect(page.getByTestId('as-of-summary-table').locator('tbody tr[data-row-key]')).toHaveCount(2);
    // 仓库数 = 服务端 summary[].warehouseCount：跨仓货主 2 个仓库，停用货主 1 个仓库。
    await expect(row(ownerA.name).locator('td').nth(1)).toHaveText('2');
    await expect(row(ownerB.name).locator('td').nth(1)).toHaveText('1');
    await expect(row(ownerA.name).locator('td').nth(2)).toHaveText('2');
    await expect(row(ownerB.name).locator('td').nth(2)).toHaveText('1');

    // 货主数 = 服务端 summary[].ownerCount：汇总仓甲 2 家货主，汇总仓乙 1 家。
    await page.getByTestId('as-of-summary-mode').getByText('按仓库').click();
    await expect.poll(() => new URL(page.url()).searchParams.get('summaryBy')).toBe('warehouse');
    await expect(row('汇总仓甲').locator('td').nth(1)).toHaveText('2');
    await expect(row('汇总仓乙').locator('td').nth(1)).toHaveText('1');
    await expect(row('汇总仓甲').locator('td').nth(2)).toHaveText('3');
    await expect(page.getByTestId('as-of-warehouse-total-row').locator('td').nth(1)).toHaveText('2');

    // 按商品同样消费 ownerCount：跨仓那一款仍是 1 家货主、2 行库存。
    await page.getByTestId('as-of-summary-mode').getByText('按商品').click();
    await expect.poll(() => new URL(page.url()).searchParams.get('summaryBy')).toBe('product');
    await expect(row('截止汇总商品 · 跨仓').locator('td').nth(1)).toHaveText('1');
    await expect(row('截止汇总商品 · 跨仓').locator('td').nth(2)).toHaveText('2');
  } finally {
    await cleanupSeed(context);
  }
});

test('超过 200 行仍显示服务端仓库数，且不再额外拉取明细行', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -2);
  const owner: SeedOwner = { code: 'ASOF-OWNER-MANY', name: '截止大批货主' };
  const prefix = `ASOFM${randomUUID().slice(0, 4)}-`;
  const context = await seedManyAndClose(205, mid, prefix, owner);
  try {
    const requests: string[] = [];
    page.on('request', (request) => {
      if (isAsOf(request.url())) requests.push(request.url());
    });
    await openPage(page, `?date=${mid}&owner=${owner.code}&pageSize=50`);
    await expect(page.getByTestId('as-of-kpi-scope-sub')).toHaveText('205 行库存 · 1 个仓库');
    const ownerRows = page.getByTestId('as-of-summary-table').locator('tbody tr[data-row-key]');
    await expect(ownerRows).toHaveCount(1);
    await expect(ownerRows.first().locator('td').nth(0)).toHaveText(owner.name);
    // 205 行 > 200 行页上限：仓库数仍是服务端在全筛选集上的值，不再出现「—」。
    await expect(ownerRows.first().locator('td').nth(1)).toHaveText('1');
    await expect(ownerRows.first().locator('td').nth(3)).toHaveText('205');
    await expect(page.getByTestId('as-of-warehouse-total-row')).toContainText('205');
    // 只发出 1 次 /stock/as-of 查询：统计不再额外拉 200 行。
    await expect.poll(() => requests.filter((url) => isAsOf(url)).length).toBe(1);

    // 翻到第 2 页仍用服务端 summary（全筛选），不随当前页变化。
    await page.locator('.ant-pagination-item-2').click();
    await expect.poll(() => new URL(page.url()).searchParams.get('page')).toBe('2');
    await expect(page.getByTestId('as-of-summary-table').locator('tbody tr[data-row-key]').first().locator('td').nth(1)).toHaveText('1');
    await expect(page.getByTestId('as-of-warehouse-total-row')).toContainText('205');
  } finally {
    await cleanupSeed(context);
  }
});

test('空态：没有已入账库存时明确说明并按当前档案标注名称来源，不给 0 冒充', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -7);
  await openPage(page, `?date=${mid}&product=ASOF-NOT-EXIST-P17`);
  await expect(page.getByTestId('as-of-table')).toContainText('该截止日没有已入账库存');
  await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.0000 吨');
  await expect(page.getByTestId('as-of-summary-table')).toContainText('该截止日没有已入账库存');
  // F-03：历史行名称/型号的来源说明（不是当日名称与规格）。
  await expect(page.getByTestId('as-of-source-note')).toContainText('未保留当日名称与规格');
  // 空结果不生成排除空文件：主出口禁下载。
  await expect(page.getByTestId('as-of-export-primary')).toBeDisabled();
});

test('高级筛选：包/吨范围、仅负库存与商品写 URL 并参与服务端统计', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -8);
  const owner: SeedOwner = { code: 'ASOF-OWNER-ADV', name: '截止高级筛选货主' };
  const context = await seedAndClose([
    { name: '截止高级筛选商品甲', packages: 5, tonnes: '1.0000', effectiveDate: mid, ownerCode: owner.code, ownerName: owner.name },
    { name: '截止高级筛选商品乙', packages: 2, tonnes: '0.5000', effectiveDate: mid, ownerCode: owner.code, ownerName: owner.name },
    { name: '截止高级筛选商品丙', packages: -1, tonnes: '-0.3025', effectiveDate: mid, ownerCode: owner.code, ownerName: owner.name },
  ]);
  try {
    await openPage(page, `?date=${mid}&owner=${owner.code}`);
    const rows = page.getByTestId('as-of-table').locator('tbody tr[data-row-key]');
    await expect(rows).toHaveCount(3);

    await page.getByLabel('包数范围最小').fill('2');
    const packagesUrl = await submitQuery(page);
    expect(packagesUrl.searchParams.get('packagesMin')).toBe('2');
    await expect(rows).toHaveCount(2);
    await expect(page.getByTestId('as-of-kpi-scope-sub')).toHaveText('2 行库存 · 1 个仓库');
    await expect(page.getByTestId('as-of-chips')).toContainText('包数范围');

    await page.getByLabel('吨数范围最小').fill('0.4');
    const weightUrl = await submitQuery(page);
    expect(weightUrl.searchParams.get('weightGramsMin')).toBe('400000');
    await expect(rows).toHaveCount(2);

    // 清空数量范围，改用仅负库存：只剩负数那一行。
    await page.getByLabel('包数范围最小').fill('');
    await page.getByLabel('吨数范围最小').fill('');
    await page.getByRole('switch', { name: '仅负库存' }).click();
    const negativeUrl = await submitQuery(page);
    expect(negativeUrl.searchParams.get('negativeOnly')).toBe('1');
    expect(negativeUrl.searchParams.has('packagesMin')).toBe(false);
    expect(negativeUrl.searchParams.has('weightGramsMin')).toBe(false);
    await expect(rows).toHaveCount(1);
    await expect(page.getByTestId('as-of-table')).toContainText('截止高级筛选商品丙');
    await expect(page.getByTestId('as-of-chips')).toContainText('仅负库存');

    // 单个条件可移除：清除「仅负库存」后恢复全部 3 行。
    await page
      .getByTestId('as-of-chips')
      .locator('.ant-tag')
      .filter({ hasText: '仅负库存' })
      .locator('.anticon-close')
      .click();
    await expect.poll(() => new URL(page.url()).searchParams.has('negativeOnly')).toBe(false);
    await expect(rows).toHaveCount(3);

    // 商品单选按编码写 URL，界面只显示名称。
    const productCode = context.products[1]!.code;
    const productPicker = page.getByRole('combobox', { name: '商品', exact: true });
    await productPicker.click();
    await productPicker.fill('截止高级筛选商品乙');
    await page.locator('.ant-select-item-option').filter({ hasText: '截止高级筛选商品乙' }).first().click();
    const productUrl = await submitQuery(page);
    expect(productUrl.searchParams.get('product')).toBe(productCode);
    await expect(rows).toHaveCount(1);
    await expect(page.getByTestId('as-of-chips')).toContainText('商品 截止高级筛选商品乙');
  } finally {
    await cleanupSeed(context);
  }
});

test('统计方式切换：关账版本不可用时给中文原因，重新查询按流水重算并保留条件', async ({ page }) => {
  const today = shanghaiToday();
  const monthEnd = previousMonthEnd(today);
  const owner: SeedOwner = { code: 'ASOF-OWNER-CLOSE', name: '截止关账货主' };
  const context = await seedAndClose([
    { name: '截止关账商品', packages: 2, tonnes: '0.6050', effectiveDate: monthEnd, ownerCode: owner.code, ownerName: owner.name },
  ]);
  try {
    await openPage(page, `?date=${monthEnd}&owner=${owner.code}&basis=auto`);
    await expect(page.getByTestId('as-of-basis')).toHaveText(stockAsOfCopy.basisRecalc);
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.6050 吨');

    await page.getByLabel('统计方式').click();
    await page.locator('.ant-select-item-option').filter({ hasText: stockAsOfCopy.basisClose }).first().click();
    await submitQuery(page);
    await expect(page.getByTestId('as-of-invalid')).toBeVisible();
    // 服务端中文经统一业务词映射后展示（如「快照」按业务口径显示为「当时记录」）。
    await expect(page.getByTestId('as-of-invalid')).toContainText(businessErrorText(stockAsOfCopy.closeUnavailable));
    await expect(page.getByTestId('as-of-export-primary')).toBeDisabled();

    // F-06：重新查询只把不可用的关账方式切换为按流水重算，日期与货主保留。
    await page.getByTestId('as-of-invalid-retry').click();
    await expect.poll(() => new URL(page.url()).searchParams.get('basis')).toBe('recalc');
    await expect.poll(() => new URL(page.url()).searchParams.get('owner')).toBe(owner.code);
    await expect.poll(() => new URL(page.url()).searchParams.get('date')).toBe(monthEnd);
    await expect(page.getByTestId('as-of-basis')).toHaveText(stockAsOfCopy.basisRecalc);
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.6050 吨');
  } finally {
    await cleanupSeed(context);
  }
});

test('实桶层为空时给中文解释，不显示 0 冒充库存', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -9);
  const owner: SeedOwner = { code: 'ASOF-OWNER-BUCKET', name: '截止实桶货主' };
  const context = await seedAndClose([
    { name: '截止实桶商品', packages: 3, tonnes: '0.9075', effectiveDate: mid, ownerCode: owner.code, ownerName: owner.name },
  ]);
  try {
    await openPage(page, `?date=${mid}&owner=${owner.code}&layer=bucket`);
    await expect(page.getByTestId('as-of-bucket-empty')).toBeVisible();
    await expect(page.getByTestId('as-of-bucket-empty')).toContainText('当前范围没有可查的件重明细');
    await expect(page.getByTestId('as-of-bucket-empty')).toContainText('当前条件下未查到已入账的件重明细。请核对日期、货主和仓库。');
    await expect(page.getByTestId('as-of-table').locator('tbody tr[data-row-key]')).toHaveCount(0);
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.0000 吨');
  } finally {
    await cleanupSeed(context);
  }
});

test('版本令牌失效：409 提示条件已失效并禁导出，重新查询保留条件并刷新合计', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -10);
  const owner: SeedOwner = { code: 'ASOF-OWNER-STALE', name: '截止过期货主' };
  const context = await seedAndClose([
    { name: '截止过期商品', packages: 1, tonnes: '0.3025', effectiveDate: mid, ownerCode: owner.code, ownerName: owner.name },
  ]);
  try {
    await openPage(page, `?date=${mid}&owner=${owner.code}`);
    await headerLabel(page, 1, 1);
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.3025 吨');
    // 数据在预览之后变化 → 服务端版本令牌变化，页头仍持旧令牌。
    const db = e2eDatabase();
    try {
      await db.run(
        `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,created_at,source_business_type,effective_date,effective_date_source)
        VALUES('DEMO-WH',?,?,1,'0.1000',UTC_TIMESTAMP(3),'as_of_fixture',?,'business_date')`,
        [owner.code, context.products[0]!.code, mid],
      );
    } finally {
      await db.close();
    }
    await page.getByTestId('as-of-export-primary').click();
    await expect(page.getByTestId('as-of-stale')).toBeVisible();
    await expect(page.getByTestId('as-of-stale')).toContainText('条件已失效，请重新查询');
    await expect(page.getByTestId('as-of-export-primary')).toBeDisabled();

    await page.getByTestId('as-of-stale-retry').click();
    await expect(page.getByTestId('as-of-stale')).toHaveCount(0);
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.4025 吨');
    expect(new URL(page.url()).searchParams.get('owner')).toBe(owner.code);
    expect(new URL(page.url()).searchParams.get('date')).toBe(mid);
  } finally {
    await cleanupSeed(context);
  }
});

test('同名货主按服务端 code 区分：两行都在，行内单家导出不串单', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -11);
  const ownerA: SeedOwner = { code: 'ASOF-SAME-A', name: '截止同名货主' };
  const ownerB: SeedOwner = { code: 'ASOF-SAME-B', name: '截止同名货主' };
  const context = await seedAndClose([
    { name: '同名甲商品', packages: 2, tonnes: '0.6050', effectiveDate: mid, externalCode: '0006', ownerCode: ownerA.code, ownerName: ownerA.name },
    { name: '同名乙商品', packages: 5, tonnes: '1.5125', effectiveDate: mid, externalCode: '0012', ownerCode: ownerB.code, ownerName: ownerB.name },
  ]);
  try {
    await openPage(page, `?date=${mid}&owner=${ownerA.code},${ownerB.code}`);
    const rows = page.getByTestId('as-of-summary-table').locator('tbody tr[data-row-key]');
    await expect(rows).toHaveCount(2);
    await expect(rows.first().locator('td').nth(0)).toHaveText('截止同名货主');
    // 包数列（第 5 列）为 5 的那一行属于 B 货主。
    const target = rows.filter({ has: page.locator('td:nth-child(5)', { hasText: /^5$/ }) });
    await expect(target).toHaveCount(1);
    await target.getByText('导出该货主').click();
    const dialog = page.getByTestId('as-of-export-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('as-of-export-scope-counts')).toHaveText('1 家货主 · 1 个仓库');
    await expect(dialog.getByTestId('as-of-export-counts')).toContainText('1 行');
    const file = await download(page, () => page.getByTestId('as-of-export-download').click());
    const text = allCellText(await workbook(file.path));
    expect(text).toContain('0012');
    expect(text).not.toContain('0006');
  } finally {
    await cleanupSeed(context);
  }
});

test('目录超过 200 项时仍可按 code 操作单家导出', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -12);
  const db = e2eDatabase();
  const codes = Array.from({ length: 205 }, (_, index) => `ASOF-DIR-${String(index).padStart(3, '0')}`);
  const names = codes.map((_, index) => `截止目录货主 ${String(index).padStart(3, '0')}`);
  try {
    const values = codes.map(() => '(?,?,1,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)').join(',');
    await db.run(
      `INSERT IGNORE INTO master_owners(code,name,active,is_default,created_at,updated_at,source_del_flag) VALUES ${values}`,
      codes.flatMap((code, index) => [code, names[index]]),
    );
    // 取一个不在第一页目录（200 项）里的自建货主：它的名称解析不可能命中目录。
    const directory = await page.request.get('/api/v1/master/owners?page=1&pageSize=200&status=all');
    expect(directory.ok()).toBeTruthy();
    const listed = new Set<string>(
      ((await directory.json()).data.items as { code: string }[]).map((item) => item.code),
    );
    const targetIndex = codes.findIndex((code) => !listed.has(code));
    expect(targetIndex).toBeGreaterThanOrEqual(0);
    const targetCode = codes[targetIndex]!;
    const targetName = names[targetIndex]!;
    const seeded = await seedAsOf(db, [
      { name: '目录外商品', packages: 1, tonnes: '0.3025', effectiveDate: mid, ownerCode: targetCode, ownerName: targetName },
    ]);
    await db.close();
    try {
      await openPage(page, `?date=${mid}&owner=${targetCode}`);
      const row = page.getByTestId('as-of-summary-table').locator('tbody tr[data-row-key]').filter({ hasText: targetName });
      await expect(row).toHaveCount(1);
      const action = row.getByText('导出该货主');
      await expect(action).toHaveAttribute('aria-disabled', 'false');
      await action.click();
      await expect(page.getByTestId('as-of-export-dialog')).toBeVisible();
      await expect(page.getByTestId('as-of-export-filename')).toContainText(targetName);
    } finally {
      await cleanupSeed({
        products: seeded.products,
        owners: [...codes],
        warehouses: seeded.warehouses,
      });
    }
  } catch (error) {
    await db.close().catch(() => undefined);
    await cleanupSeed({ products: [], owners: [...codes], warehouses: [] });
    throw error;
  }
});

test('预览显示货主数与仓库数，超过 5 家给批量提示', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -13);
  const owners: SeedOwner[] = Array.from({ length: 6 }, (_, index) => ({
    code: `ASOF-OWNER-BULK-${index}`,
    name: `截止多货主 ${index}`,
  }));
  const context = await seedAndClose(
    owners.map((owner, index) => ({
      name: `截止多货主商品 ${index}`,
      packages: 1,
      tonnes: '0.1000',
      effectiveDate: mid,
      ownerCode: owner.code,
      ownerName: owner.name,
    })),
  );
  try {
    await openPage(page, `?date=${mid}&owner=${owners.map((owner) => owner.code).join(',')}`);
    await headerLabel(page, 6, 6);
    const dialog = await openDialog(page);
    // F-12：预览直接显示服务端货主数与仓库数。
    await expect(page.getByTestId('as-of-export-scope-counts')).toHaveText('6 家货主 · 1 个仓库');
    await expect(page.getByTestId('as-of-export-bulk')).toBeVisible();
    await expect(page.getByTestId('as-of-export-bulk')).toContainText('共 6 位货主');
    await expect(dialog.getByTestId('as-of-export-counts')).toContainText('6 行');
    // 预览只列前 5 个货主，下载文件含全部行。
    await expect(dialog.getByTestId('as-of-export-preview-table').locator('tbody tr[data-row-key]')).toHaveCount(5);
    await closeDialog(page);
  } finally {
    await cleanupSeed(context);
  }
});

test('F-04R 筛选两行：1440/1280 两行内、包/吨输入框可用宽度，F-03R 来源说明与文件同口径', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -14);
  const owner: SeedOwner = { code: 'ASOF-OWNER-LAYOUT', name: '截止布局货主' };
  const context = await seedAndClose([
    { name: '截止布局商品', packages: 2, tonnes: '0.6050', effectiveDate: mid, ownerCode: owner.code, ownerName: owner.name },
  ]);
  try {
    await openPage(page, `?date=${mid}&owner=${owner.code}`);
    // 带上已生效条件（chips）后仍保持两行、零横滚。
    await assertFilterLayout(page, 1440);
    await assertFilterLayout(page, 1280);

    // F-03R：范围说明与后端三表表头同口径。
    await expect(page.getByTestId('as-of-range-source')).toHaveText(STOCK_AS_OF_SOURCE_NOTE);
    const dialog = await openDialog(page);
    await expect(page.getByTestId('as-of-export-range')).toContainText(STOCK_AS_OF_SOURCE_NOTE);
    const dialogText = await dialog.innerText();
    expect(dialogText.split(STOCK_AS_OF_SOURCE_NOTE).length - 1).toBe(1);
    await closeDialog(page);
  } finally {
    await cleanupSeed(context);
  }
});

test('P19 型号候选：来自服务端 model-options，按日期/货主/仓库联动，片段搜索与精确商品（003 不命中 1003）', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -16);
  const owner: SeedOwner = { code: 'ASOF-OWNER-MODEL', name: '截止候选货主' };
  const other: SeedOwner = { code: 'ASOF-OWNER-MODEL-B', name: '截止候选他家货主' };
  const context = await seedAndClose([
    {
      name: '截止候选商品甲',
      packages: 2,
      tonnes: '0.6050',
      effectiveDate: mid,
      model: 'ASOF-M-003',
      externalCode: '003',
      ownerCode: owner.code,
      ownerName: owner.name,
    },
    {
      name: '截止候选商品乙',
      packages: 3,
      tonnes: '0.9075',
      effectiveDate: mid,
      model: 'ASOF-M-1003',
      externalCode: '1003',
      ownerCode: owner.code,
      ownerName: owner.name,
    },
    {
      name: '截止候选他家商品',
      packages: 4,
      tonnes: '1.2100',
      effectiveDate: mid,
      model: 'ASOF-M-OTHER',
      externalCode: '003X',
      ownerCode: other.code,
      ownerName: other.name,
      warehouseCode: 'ASOF-WH-MODEL',
      warehouseName: '候选他家仓',
    },
  ]);
  const productA = context.products.find((item) => item.name === '截止候选商品甲')!.code;
  const productB = context.products.find((item) => item.name === '截止候选商品乙')!.code;
  let receiptId: string | undefined;
  try {
    // 仅出现在待确认入库（截止日尚未入账）的商品：候选列出并标注「仅待确认」，不伪造库存。
    const pendingCode = await seedProductOnly(owner.code, '截止候选待确认商品', 'ASOF-M-PEND', '0099');
    context.products.push({ code: pendingCode, name: '截止候选待确认商品' });
    const receipt = await post(page, '/inbound', {
      warehouseCode: 'DEMO-WH',
      ownerCode: owner.code,
      businessDate: mid,
      lines: [{ productCode: pendingCode, packages: 1, weightGrams: 302500 }],
    });
    expect(receipt.status()).toBe(200);
    receiptId = ((await receipt.json()).data as { id: string }).id;

    const candidateRequests: URL[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname === '/api/v1/stock/as-of/model-options') candidateRequests.push(url);
    });
    await openPage(page, `?date=${mid}&owner=${owner.code}&warehouseCodes=DEMO-WH`);
    await expect.poll(() => candidateRequests.length).toBeGreaterThan(0);
    const first = candidateRequests[candidateRequests.length - 1]!;
    expect(first.searchParams.get('date')).toBe(mid);
    expect(first.searchParams.get('owner')).toBe(owner.code);
    expect(first.searchParams.get('warehouseCodes')).toBe('DEMO-WH');
    expect(first.searchParams.get('basis')).toBe('auto');

    const picker = page.getByRole('combobox', { name: '按型号选商品' });
    await picker.click();
    const visibleOptions = page.locator('.ant-select-dropdown:visible .ant-select-item-option');
    const optionA = visibleOptions.filter({ hasText: '截止候选商品甲' });
    await expect(optionA).toContainText('ASOF-M-003');
    await expect(optionA).toContainText('编码 003');
    await expect(optionA).toContainText('截止候选货主');
    await expect(optionA).toContainText('1 个仓库');
    await expect(optionA).toContainText('2 包 / 0.6050 吨');
    const pendingOption = visibleOptions.filter({ hasText: '截止候选待确认商品' });
    await expect(pendingOption).toContainText('ASOF-M-PEND');
    await expect(pendingOption).toContainText('仅待确认');
    await expect(pendingOption).toContainText('0 包 / 0.0000 吨');
    // 联动：当前货主/仓库之外的商品不进入候选。
    await expect(visibleOptions.filter({ hasText: '截止候选他家商品' })).toHaveCount(0);

    // 片段搜索：003 同时命中 003 与 1003，由用户选真实那款；应用后按精确商品过滤。
    await picker.fill('003');
    await expect(visibleOptions.filter({ hasText: '截止候选商品乙' })).toContainText('ASOF-M-1003');
    const option003 = visibleOptions.filter({ hasText: 'ASOF-M-003' });
    await expect(option003).toContainText('编码 003');
    await option003.click();
    // T28：tag 以「货主+商品」身份展示货主/型号/业务编码，避免同款跨货主丢失身份。
    // 仅真正可见的真实标签：排除 AntD 响应式测量用的 aria-hidden/opacity:0 隐藏项。
    const visibleTags = page
      .locator('xpath=//*[@data-testid="as-of-model-tag" and not(ancestor::*[@aria-hidden="true"])]')
      .filter({ visible: true });
    const tag003 = visibleTags.filter({ hasText: 'ASOF-M-003' });
    await expect(tag003).toHaveText('截止候选货主 · ASOF-M-003 · 003');
    // 清空：候选选择器的清空不影响已生效条件。
    await expect(tag003).toBeVisible();
    await page.getByTestId('as-of-model-clear').click();
    await expect(visibleTags).toHaveCount(0);
    await picker.click();
    await picker.fill('003');
    await option003.click();
    await page.keyboard.press('Escape');
    const firstQuery = page.waitForResponse(
      (res) => isAsOf(res.url()) && new URL(res.url()).searchParams.has('ownerProducts'),
    );
    await page.getByRole('button', { name: /^查\s*询$/ }).click();
    const productUrl = new URL((await firstQuery).url());
    expect(productUrl.searchParams.get('ownerProducts')).toBe(JSON.stringify([[owner.code, productA]]));
    // T28：型号候选按「货主+商品」成对应用，不再用裸 productCodes 造成同款跨货主混入。
    expect(productUrl.searchParams.has('productCodes')).toBe(false);
    expect(productUrl.searchParams.get('keyword')).toBeNull();
    await expect(page.getByTestId('as-of-table')).toContainText('截止候选商品甲');
    await expect(page.getByTestId('as-of-table')).not.toContainText('截止候选商品乙');
    await expect(page.getByTestId('as-of-chips')).toContainText('已选货主商品 截止候选货主 · ASOF-M-003 · 003');

    // 清掉精确商品 chip 后改选 1003：只返回 1003，不带回 003。
    await page
      .getByTestId('as-of-chips')
      .locator('.ant-tag')
      .filter({ hasText: '已选货主商品' })
      .locator('.anticon-close')
      .click();
    await expect.poll(() => new URL(page.url()).searchParams.has('ownerProducts')).toBe(false);
    await picker.click();
    await picker.fill('1003');
    const option1003 = page
      .locator('.ant-select-dropdown:visible .ant-select-item-option')
      .filter({ hasText: 'ASOF-M-1003' });
    await expect(option1003).toContainText('编码 1003');
    await option1003.click();
    await page.keyboard.press('Escape');
    const secondQuery = page.waitForResponse(
      (res) =>
        isAsOf(res.url()) && new URL(res.url()).searchParams.get('ownerProducts') === JSON.stringify([[owner.code, productB]]),
    );
    await page.getByRole('button', { name: /^查\s*询$/ }).click();
    await secondQuery;
    await expect(page.getByTestId('as-of-table')).toContainText('截止候选商品乙');
    await expect(page.getByTestId('as-of-table')).not.toContainText('截止候选商品甲');
  } finally {
    await cleanupSeed(context, { receiptIds: receiptId ? [receiptId] : [] });
  }
});

test('P19 T28 F-DR-03/04：型号候选弹层可读、1003 无候选不误列已选、货主+商品 ownerProducts 精确应用', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -24);
  const ownerA: SeedOwner = { code: 'ASOF-OWNER-OC-A', name: '候选货主甲' };
  const ownerB: SeedOwner = { code: 'ASOF-OWNER-OC-B', name: '候选货主乙' };
  const context = await seedAndClose([
    {
      name: '跨货主同款',
      packages: 2,
      tonnes: '0.6050',
      effectiveDate: mid,
      model: 'ASOF-OC-M',
      externalCode: '777',
      ownerCode: ownerA.code,
      ownerName: ownerA.name,
    },
  ]);
  const productCode = context.products[0]!.code;
  // 历史同码跨货主流水（同一 productCode 属于货主甲，但货主乙也有该商品流水）：候选不得按 productCode 折叠。
  const seedDb = e2eDatabase();
  try {
    const second = await seedAsOf(seedDb, [
      {
        code: productCode,
        name: '跨货主同款',
        packages: 3,
        tonnes: '0.9075',
        effectiveDate: mid,
        ownerCode: ownerB.code,
        ownerName: ownerB.name,
      },
    ]);
    for (const code of second.owners) if (!context.owners.includes(code)) context.owners.push(code);
    for (const code of second.warehouses) if (!context.warehouses.includes(code)) context.warehouses.push(code);
    for (const product of second.products)
      if (!context.products.some((item) => item.code === product.code)) context.products.push(product);
  } finally {
    await seedDb.close();
  }
  try {
    await openPage(page, `?date=${mid}&owner=${ownerA.code},${ownerB.code}&warehouseCodes=DEMO-WH`);
    const picker = page.getByRole('combobox', { name: '按型号选商品' });
    const visibleOptions = page.locator('.ant-select-dropdown:visible .ant-select-item-option');
    const optionA = visibleOptions.filter({ hasText: '候选货主甲' });
    const optionB = visibleOptions.filter({ hasText: '候选货主乙' });

    // 同款跨货主返回两个候选（不按 productCode 折叠），均显示品名/型号/业务编码/货主/仓库数/包吨。
    await picker.click();
    await expect(visibleOptions).toHaveCount(2);
    await expect(optionA).toContainText('跨货主同款');
    await expect(optionA).toContainText('ASOF-OC-M');
    await expect(optionA).toContainText('编码 777');
    await expect(optionA).toContainText('1 个仓库');
    await expect(optionA).toContainText('2 包 / 0.6050 吨');
    await expect(optionB).toContainText('跨货主同款');
    await expect(optionB).toContainText('ASOF-OC-M');
    await expect(optionB).toContainText('编码 777');
    await expect(optionB).toContainText('1 个仓库');
    await expect(optionB).toContainText('3 包 / 0.9075 吨');

    // F-DR-03：1440/1280 弹层宽于字段且候选内容不被 nowrap/窄容器裁切（完整落在弹层与视口内）。
    // 全量负载下弹层/布局会在点击后异步完成（rc-trigger 定位与入场动画）；单次 evaluate 可能读到
    // 弹层/选项尚未就位的瞬间（T10 L3：layout.popup=null）。用 expect.poll 等布局达到稳定有效状态，
    // 再对捕获的布局做原业务断言（不放宽阈值）。
    const readLayout = () =>
      page.evaluate(() => {
        const options = [
          ...document.querySelectorAll('.ant-select-dropdown:not(.ant-select-dropdown-hidden) [data-testid="as-of-model-option"]'),
        ].filter((node) => {
          const rect = node.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        }) as HTMLElement[];
        let popup: HTMLElement | null = null;
        for (const option of options) {
          let node = option.parentElement;
          while (node) {
            if (node.classList.contains('ant-select-dropdown')) {
              const box = node.getBoundingClientRect();
              if (box.width > 0) {
                popup = node as HTMLElement;
                break;
              }
            }
            node = node.parentElement;
          }
          if (popup) break;
        }
        const rect = popup?.getBoundingClientRect();
        return {
          viewport: window.innerWidth,
          popup: rect ? { left: rect.left, right: rect.right, width: rect.width } : null,
          options: options.map((option) => {
            const content = (option.closest('.ant-select-item-option-content') as HTMLElement | null) ?? option;
            const optionBox =
              (option.closest('.ant-select-item-option') as HTMLElement | null)?.getBoundingClientRect() ??
              option.getBoundingClientRect();
            const box = option.getBoundingClientRect();
            const textBoxes = [...option.querySelectorAll('span')].map((node) => node.getBoundingClientRect());
            return {
              optionLeft: optionBox.left,
              optionRight: optionBox.right,
              contentClient: content.clientWidth,
              contentScroll: content.scrollWidth,
              left: box.left,
              right: box.right,
              minTextLeft: Math.min(...textBoxes.map((item) => item.left)),
              maxTextRight: Math.max(...textBoxes.map((item) => item.right)),
            };
          }),
        };
      });
    type CandidateLayout = Awaited<ReturnType<typeof readLayout>>;
    const layoutValid = (layout: CandidateLayout | null): boolean => {
      if (!layout?.popup || layout.options.length !== 2) return false;
      if (layout.popup.width < 400 || layout.popup.left < 0 || layout.popup.right > layout.viewport) return false;
      return layout.options.every(
        (item) =>
          item.contentScroll <= item.contentClient + 1 &&
          item.left >= item.optionLeft - 1 &&
          item.right <= item.optionRight + 1 &&
          item.minTextLeft >= item.optionLeft - 1 &&
          item.maxTextRight <= item.optionRight + 1,
      );
    };
    for (const width of [1440, 1280]) {
      await page.setViewportSize({ width, height: 960 });
      await page.keyboard.press('Escape');
      await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
      await picker.click();
      await expect(page.locator('.ant-select-dropdown:visible')).toBeVisible();
      await expect(page.locator('[data-testid="as-of-model-option"]:visible')).toHaveCount(2);
      let layout: CandidateLayout | null = null;
      await expect
        .poll(
          async () => {
            layout = await readLayout();
            return layoutValid(layout);
          },
          { timeout: 15_000, message: '截止型号候选弹层应稳定可读（宽≥400、不出视口、选项内容不裁切）' },
        )
        .toBe(true);
      // 保留原业务断言：对已达到稳定有效状态的布局快照再断言。
      expect(layout).not.toBeNull();
      expect(layout!.popup).not.toBeNull();
      expect(layout!.popup!.width).toBeGreaterThanOrEqual(400);
      expect(layout!.popup!.left).toBeGreaterThanOrEqual(0);
      expect(layout!.popup!.right).toBeLessThanOrEqual(layout!.viewport);
      expect(layout!.options).toHaveLength(2);
      for (const item of layout!.options) {
        expect(item.contentScroll).toBeLessThanOrEqual(item.contentClient + 1);
        expect(item.left).toBeGreaterThanOrEqual(item.optionLeft - 1);
        expect(item.right).toBeLessThanOrEqual(item.optionRight + 1);
        expect(item.minTextLeft).toBeGreaterThanOrEqual(item.optionLeft - 1);
        expect(item.maxTextRight).toBeLessThanOrEqual(item.optionRight + 1);
      }
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
    await page.setViewportSize({ width: 1440, height: 960 });

    // 选择货主甲的「跨货主同款」：tag 显示货主/型号/业务编码。
    await picker.click();
    await expect(page.locator('.ant-select-dropdown:visible')).toBeVisible();
    await optionA.click();
    const visibleTags = page.locator('[data-testid="as-of-model-tag"]:visible');
    const tag = visibleTags.filter({ hasText: 'ASOF-OC-M' });
    await expect(tag).toHaveText('候选货主甲 · ASOF-OC-M · 777');

    // F-DR-03：搜 1003 无候选时，不把已选商品误列为候选；已选只在输入框保留并与候选区分。
    await picker.fill('1003');
    await expect(page.locator('.ant-select-dropdown:visible .ant-select-item-option')).toHaveCount(0);
    await expect(page.locator('.ant-select-dropdown:visible')).toContainText('没有匹配的候选商品');
    await expect(page.locator('.ant-select-dropdown:visible')).toContainText('已选商品保留在输入框，不列为候选');
    await expect(page.locator('.ant-select-dropdown:visible')).toContainText('候选 0 款 · 已选 1 款');
    await expect(tag).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);

    // 草稿守卫：仅选候选未查询仍禁下载；查询应用后按 ownerProducts 精确成对（不带货主乙的同一商品）。
    await expect(page.getByTestId('as-of-draft-warning')).toBeVisible();
    await page.getByRole('button', { name: /^查\s*询$/ }).click();
    await expect
      .poll(() => new URL(page.url()).searchParams.get('ownerProducts'))
      .toBe(JSON.stringify([[ownerA.code, productCode]]));
    await expect(page.getByTestId('as-of-table')).toContainText('候选货主甲');
    await expect(page.getByTestId('as-of-table')).not.toContainText('候选货主乙');
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.6050 吨');
    await expect(page.getByTestId('as-of-chips')).toContainText('已选货主商品 候选货主甲 · ASOF-OC-M · 777');

    // 再选货主乙（同一 productCode，不按商品码折叠）：已选 2 项，按成对 ownerProducts 同时保留两行。
    await picker.click();
    await picker.fill('777');
    await optionB.click();
    await expect(page.locator('.ant-select-dropdown:visible')).toContainText('已选 2 款');
    await page.keyboard.press('Escape');
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
    // 关闭下拉后：至少 1 个真实标签可见（货主·型号·业务编码），溢出占位为真实文本而非误导 fallback。
    await expect(visibleTags.filter({ hasText: 'ASOF-OC-M' })).toHaveCount(1);
    await expect(visibleTags.filter({ hasText: 'ASOF-OC-M' })).toContainText('候选货主');
    await expect(page.getByTestId('as-of-model-tag-rest')).toHaveText('+1 项已选');
    await page.getByRole('button', { name: /^查\s*询$/ }).click();
    await expect
      .poll(() =>
        JSON.parse(new URL(page.url()).searchParams.get('ownerProducts') ?? '[]')
          .map((pair: string[]) => pair.join(' / '))
          .sort(),
      )
      .toEqual([`${ownerA.code} / ${productCode}`, `${ownerB.code} / ${productCode}`].sort());
    await expect(page.getByTestId('as-of-table').locator('tbody tr[data-row-key]')).toHaveCount(2);
    await expect(page.getByTestId('as-of-table')).toContainText('候选货主甲');
    await expect(page.getByTestId('as-of-table')).toContainText('候选货主乙');
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('1.5125 吨');
    // 查询应用后：真实标签仍可见（不被隐藏测量元素干扰）。
    await expect(visibleTags.filter({ hasText: 'ASOF-OC-M' })).toHaveCount(1);
    await expect(page.getByTestId('as-of-model-tag-rest')).toHaveText('+1 项已选');

    // 刷新后 URL/筛选保留 ownerProducts，tag 仍可解析货主/型号。
    const reloaded = page.waitForResponse(
      (res) => isAsOf(res.url()) && new URL(res.url()).searchParams.has('ownerProducts'),
    );
    await page.reload();
    const again = new URL((await reloaded).url());
    expect(
      JSON.parse(again.searchParams.get('ownerProducts') ?? '[]')
        .map((pair: string[]) => pair.join(' / '))
        .sort(),
    ).toEqual([`${ownerA.code} / ${productCode}`, `${ownerB.code} / ${productCode}`].sort());
    await expect(visibleTags.filter({ hasText: 'ASOF-OC-M' })).toHaveCount(1);
    await expect(visibleTags.filter({ hasText: 'ASOF-OC-M' })).toContainText('候选货主');
    await expect(page.getByTestId('as-of-model-tag-rest')).toHaveText('+1 项已选');
    await expect(page.getByTestId('as-of-table').locator('tbody tr[data-row-key]')).toHaveCount(2);

    // 清空已选货主商品后只选货主乙：tag 显示货主乙/型号，结果只含货主乙一行（成对不笛卡尔）。
    await page
      .getByTestId('as-of-chips')
      .locator('.ant-tag')
      .filter({ hasText: '已选货主商品' })
      .locator('.anticon-close')
      .click();
    await expect.poll(() => new URL(page.url()).searchParams.has('ownerProducts')).toBe(false);
    await picker.click();
    await picker.fill('777');
    await optionB.click();
    await expect(visibleTags.filter({ hasText: 'ASOF-OC-M' })).toHaveText('候选货主乙 · ASOF-OC-M · 777');
    await expect(page.getByTestId('as-of-model-tag-rest')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
    await page.getByRole('button', { name: /^查\s*询$/ }).click();
    await expect
      .poll(() => new URL(page.url()).searchParams.get('ownerProducts'))
      .toBe(JSON.stringify([[ownerB.code, productCode]]));
    await expect(page.getByTestId('as-of-table').locator('tbody tr[data-row-key]')).toHaveCount(1);
    await expect(page.getByTestId('as-of-table')).toContainText('候选货主乙');
    await expect(page.getByTestId('as-of-table')).not.toContainText('候选货主甲');
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.9075 吨');
    await expect(visibleTags.filter({ hasText: 'ASOF-OC-M' })).toHaveText('候选货主乙 · ASOF-OC-M · 777');

    // 旧 productCodes URL 兼容：仍按商品精确过滤（同一商品两货主两行），不被 ownerProducts 取代。
    await openPage(page, `?date=${mid}&owner=${ownerA.code},${ownerB.code}&productCodes=${encodeURIComponent(productCode)}`);
    await expect(page.getByTestId('as-of-table').locator('tbody tr[data-row-key]')).toHaveCount(2);
    await expect(page.getByTestId('as-of-chips')).toContainText('精确商品');
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('1.5125 吨');
  } finally {
    await cleanupSeed(context);
  }
});

test('P19 按已选查截止：cells 精确保留并先只读核对，无余额/失效分列，刷新不扩大', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -17);
  const owner: SeedOwner = { code: 'ASOF-OWNER-CELLS', name: '截止组合货主' };
  const context = await seedAndClose([
    {
      name: '截止组合商品甲',
      packages: 2,
      tonnes: '0.6050',
      effectiveDate: mid,
      ownerCode: owner.code,
      ownerName: owner.name,
      warehouseCode: 'ASOF-CELLS-A',
      warehouseName: '组合仓甲',
    },
    {
      name: '截止组合商品乙',
      packages: 3,
      tonnes: '0.9075',
      effectiveDate: mid,
      ownerCode: owner.code,
      ownerName: owner.name,
      warehouseCode: 'ASOF-CELLS-B',
      warehouseName: '组合仓乙',
    },
    {
      name: '截止组合商品丙',
      packages: 1,
      tonnes: '0.3025',
      effectiveDate: mid,
      ownerCode: owner.code,
      ownerName: owner.name,
      warehouseCode: 'ASOF-CELLS-A',
      warehouseName: '组合仓甲',
    },
  ]);
  const codeA = context.products.find((item) => item.name === '截止组合商品甲')!.code;
  const codeB = context.products.find((item) => item.name === '截止组合商品乙')!.code;
  let noBalanceCode = '';
  try {
    noBalanceCode = await seedProductOnly(owner.code, '截止组合无余额商品', 'ASOF-CELLS-NOBAL', '0091');
    context.products.push({ code: noBalanceCode, name: '截止组合无余额商品' });
    // P20-24（N08）：无余额 = 合法库存身份存在、截止日无余额；写入当前库存聚合行（不写截止日前流水）。
    const identityDb = e2eDatabase();
    try {
      await insertStockCell(identityDb, {
        warehouseCode: 'ASOF-CELLS-A',
        ownerCode: owner.code,
        productCode: noBalanceCode,
        packages: 1,
        tonnes: '0.1000',
      });
    } finally {
      await identityDb.close();
    }
    // P20-24（N08）：outOfScope = 库存身份存在、截止日有余额但被当前筛选排除；
    // 为 codeB 建立当前库存身份（余额由本用例 seed 的截止日前流水提供），使其不落 absent。
    const outOfScopeIdentityDb = e2eDatabase();
    try {
      await insertStockCell(outOfScopeIdentityDb, {
        warehouseCode: 'ASOF-CELLS-B',
        ownerCode: owner.code,
        productCode: codeB,
        packages: 3,
        tonnes: '0.9075',
      });
    } finally {
      await outOfScopeIdentityDb.close();
    }
    const absentCode = await seedProductOnly(owner.code, '截止组合失效商品', 'ASOF-CELLS-ABSENT', '0092');
    context.products.push({ code: absentCode, name: '截止组合失效商品' });

    const cells = JSON.stringify([
      [owner.code, 'ASOF-CELLS-A', codeA],
      [owner.code, 'ASOF-CELLS-B', codeB],
    ]);
    const url = await openPage(page, `?date=${mid}&owner=${owner.code}&from=selection&cells=${encodeURIComponent(cells)}`);
    expect(url.searchParams.get('from')).toBe('selection');
    expect(url.searchParams.get('cells')).toBe(cells);
    await expect(page.getByTestId('as-of-source-line')).toContainText('已选商品组合');
    await expect(page.getByTestId('as-of-selection-note')).toContainText('来自已选 2 个仓库商品组合');
    await expect(page.getByTestId('as-of-cells-summary')).toContainText('已选组合 2 个 · 命中 2 个');
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('1.5125 吨');
    const rows = page.getByTestId('as-of-table').locator('tbody tr[data-row-key]');
    await expect(rows).toHaveCount(2);
    await expect(page.getByTestId('as-of-table')).toContainText('截止组合商品甲');
    await expect(page.getByTestId('as-of-table')).toContainText('截止组合商品乙');
    await expect(page.getByTestId('as-of-table')).not.toContainText('截止组合商品丙');

    // 只读核对：页头点击先开范围预览（不直接下载），弹窗同来源说明；下载只含所选组合。
    await page.getByTestId('as-of-export-primary').click();
    const dialog = page.getByTestId('as-of-export-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('as-of-export-selection-note')).toContainText('来自已选 2 个仓库商品组合');
    await expect(page.getByTestId('as-of-export-source')).toContainText('已选商品组合');
    await expect(page.getByTestId('as-of-export-counts')).toContainText('2 行');
    const file = await download(page, () => page.getByTestId('as-of-export-download').click());
    const names = warehouseRows(await workbook(file.path))
      .map((row) => row.name)
      .sort();
    expect(names).toEqual(['截止组合商品甲', '截止组合商品乙'].sort());
    expect(names).not.toContain('截止组合商品丙');

    // 刷新仍保留 cells/from，不扩大为全部商品。
    const reloaded = page.waitForResponse((res) => isAsOf(res.url()) && new URL(res.url()).searchParams.has('cells'));
    await page.reload();
    const again = new URL((await reloaded).url());
    expect(again.searchParams.get('cells')).toBe(cells);
    expect(again.searchParams.get('from')).toBe('selection');
    await expect(page.getByTestId('as-of-selection-note')).toContainText('来自已选 2 个仓库商品组合');

    // 有效但无余额的组合：列「无余额行」，只读确认后按实际返回行导出，不伪造 0 行。
    const noBalanceCells = JSON.stringify([
      [owner.code, 'ASOF-CELLS-A', codeA],
      [owner.code, 'ASOF-CELLS-A', noBalanceCode],
    ]);
    await openPage(page, `?date=${mid}&owner=${owner.code}&from=selection&cells=${encodeURIComponent(noBalanceCells)}`);
    await expect(page.getByTestId('as-of-cells-summary')).toContainText('已选组合 2 个 · 命中 1 个 · 无余额行 1 个');
    await expect(page.getByTestId('as-of-cells-no-balance')).toContainText('没有余额行');
    await expect(page.getByTestId('as-of-cells-no-balance')).toContainText('仅包含实际返回行');
    await expect(rows).toHaveCount(1);
    await page.getByTestId('as-of-export-primary').click();
    await expect(page.getByTestId('as-of-export-dialog')).toBeVisible();
    await expect(page.getByTestId('as-of-export-cells-no-balance')).toContainText('没有余额行');
    await expect(page.getByTestId('as-of-export-counts')).toContainText('1 行');
    const noBalanceFile = await download(page, () => page.getByTestId('as-of-export-download').click());
    const noBalanceNames = warehouseRows(await workbook(noBalanceFile.path)).map((row) => row.name);
    expect(noBalanceNames).toEqual(['截止组合商品甲']);
    expect(noBalanceNames).not.toContain('截止组合无余额商品');

    // P20-24（N08）：有余额但被当前筛选排除 → outOfScopeCells（筛选外/不可见），不得计为无余额或失效；
    // 与 noBalance/absent 分示，并禁用导出直到显式处理。
    const outOfScopeCells = JSON.stringify([
      [owner.code, 'ASOF-CELLS-A', codeA],
      [owner.code, 'ASOF-CELLS-B', codeB],
    ]);
    await openPage(
      page,
      `?date=${mid}&owner=${owner.code}&from=selection&productCodes=${encodeURIComponent(codeA)}&cells=${encodeURIComponent(outOfScopeCells)}`,
    );
    await expect(page.getByTestId('as-of-cells-summary')).toContainText(
      '已选组合 2 个 · 命中 1 个 · 筛选外/不可见 1 个',
    );
    await expect(page.getByTestId('as-of-cells-out-of-scope')).toContainText('被当前筛选');
    await expect(page.getByTestId('as-of-cells-out-of-scope')).toContainText('筛选外/不可见 1 个');
    await expect(page.getByTestId('as-of-cells-no-balance')).toHaveCount(0);
    await expect(page.getByTestId('as-of-cells-absent')).toHaveCount(0);
    await expect(page.getByTestId('as-of-export-primary')).toBeDisabled();
    await page.getByTestId('as-of-cells-out-of-scope-action').click();
    await expect.poll(() => new URL(page.url()).searchParams.has('cells')).toBe(false);
    await expect.poll(() => new URL(page.url()).searchParams.has('from')).toBe(false);
    await expect(page.getByTestId('as-of-cells-out-of-scope')).toHaveCount(0);
    await expect(page.getByTestId('as-of-table')).toContainText('截止组合商品甲');

    // 失效组合（合法库存主数据，但当前库存数据集无此身份）：absentCells 与无余额分示，禁用全部下载；
    // 显式移除后才恢复。未知主数据按 P20-24 走 422，不落 absent。
    const absentCells = JSON.stringify([[owner.code, 'ASOF-CELLS-A', absentCode]]);
    await openPage(page, `?date=${mid}&owner=${owner.code}&from=selection&cells=${encodeURIComponent(absentCells)}`);
    await expect(page.getByTestId('as-of-cells-absent')).toContainText('已失效');
    await expect(page.getByTestId('as-of-cells-summary')).toContainText('已选组合 1 个 · 命中 0 个');
    await expect(page.getByTestId('as-of-export-primary')).toBeDisabled();
    await expect(page.getByTestId('as-of-export-preview-open')).toBeDisabled();
    await page.getByTestId('as-of-cells-absent-retry').click();
    await expect.poll(() => new URL(page.url()).searchParams.has('cells')).toBe(false);
    await expect.poll(() => new URL(page.url()).searchParams.has('from')).toBe(false);
    await expect(page.getByTestId('as-of-cells-absent')).toHaveCount(0);
    await expect(page.getByTestId('as-of-table')).toContainText('截止组合商品丙');

    // 来源是已选却没有 cells：条件失效，不静默退回全量。
    await page.goto(`/stock/as-of?date=${mid}&owner=${owner.code}&from=selection`);
    await expect(page.getByTestId('as-of-invalid')).toContainText('已选组合');
    await expect(page.getByTestId('as-of-export-primary')).toBeDisabled();
  } finally {
    const cleanupDb = e2eDatabase();
    try {
      for (const code of [noBalanceCode, codeB].filter(Boolean)) {
        await cleanupDb.run(`DELETE FROM ${await stockTable(cleanupDb)} WHERE product_code=?`, [code]);
      }
    } finally {
      await cleanupDb.close();
    }
    await cleanupSeed(context);
  }
});

test('P19 筛选草稿守卫：未查询禁预览/导出/单家，恢复原值或查询+预览同版后开放；加载与失败同样禁下载', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -19);
  const owner: SeedOwner = { code: 'ASOF-OWNER-DRAFT', name: '截止草稿货主' };
  const context = await seedAndClose([
    { name: '截止草稿商品甲', packages: 2, tonnes: '0.6050', effectiveDate: mid, ownerCode: owner.code, ownerName: owner.name },
    { name: '截止草稿商品乙', packages: 1, tonnes: '0.3025', effectiveDate: mid, ownerCode: owner.code, ownerName: owner.name },
  ]);
  try {
    await openPage(page, `?date=${mid}&owner=${owner.code}`);
    await headerLabel(page, 1, 2);
    const keyword = page.getByLabel('关键词');
    const exportAction = page.getByTestId('as-of-summary-table').getByText('导出该货主');

    // 修改筛选但未点查询：提示先查询，全部下载入口禁用（页头、预览、行内单家）。
    await keyword.fill('甲');
    await expect(page.getByTestId('as-of-draft-warning')).toContainText('条件已变更，请先查询');
    await expect(page.getByTestId('as-of-export-primary')).toBeDisabled();
    await expect(page.getByTestId('as-of-export-preview-open')).toBeDisabled();
    await expect(exportAction).toHaveAttribute('aria-disabled', 'true');

    // 恢复原值：草稿消失，入口恢复。
    await keyword.fill('');
    await expect(page.getByTestId('as-of-draft-warning')).toHaveCount(0);
    await expect(page.getByTestId('as-of-export-primary')).toBeEnabled();
    await expect(page.getByTestId('as-of-export-preview-open')).toBeEnabled();
    await expect(exportAction).toHaveAttribute('aria-disabled', 'false');

    // 加载中：查询未返回前禁下载。
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const isAsOfQuery = (url: URL) => url.pathname === '/api/v1/stock/as-of';
    await page.route(isAsOfQuery, async (route) => {
      await gate;
      await route.continue();
    });
    await keyword.fill('乙');
    const pending = submitQuery(page);
    await expect(page.getByTestId('as-of-draft-warning')).toHaveCount(0);
    await expect(page.getByTestId('as-of-export-primary')).toBeDisabled();
    await expect(page.getByTestId('as-of-export-preview-open')).toBeDisabled();
    release?.();
    await pending;
    await page.unroute(isAsOfQuery);
    await headerLabel(page, 1, 1);
    await expect(page.getByTestId('as-of-export-primary')).toBeEnabled();
    await expect.poll(() => new URL(page.url()).searchParams.get('keyword')).toBe('乙');

    // 查询失败：同样禁下载，重试后按新查询+新预览同版恢复。
    await page.route(isAsOfQuery, (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'TEST', message: '服务暂时不可用', data: null, traceId: 'draft-test' }),
      }),
    );
    await keyword.fill('甲');
    await submitQuery(page);
    await expect(page.getByRole('button', { name: '重试' })).toBeVisible();
    await expect(page.getByTestId('as-of-export-primary')).toBeDisabled();
    await page.unroute(isAsOfQuery);
    const retried = page.waitForResponse((res) => isAsOf(res.url()));
    await page.getByRole('button', { name: '重试' }).click();
    await retried;
    await headerLabel(page, 1, 1);
    await expect(page.getByTestId('as-of-export-primary')).toBeEnabled();
    await expect.poll(() => new URL(page.url()).searchParams.get('keyword')).toBe('甲');
  } finally {
    await cleanupSeed(context);
  }
});

test('P19 同合计换明细：明细互换后旧令牌 409 提示重新核对，重新查询后按新版本下载', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -20);
  const owner: SeedOwner = { code: 'ASOF-OWNER-SWAP', name: '截止换明细货主' };
  const context = await seedAndClose([
    { name: '截止换明细商品甲', packages: 1, tonnes: '0.3000', effectiveDate: mid, ownerCode: owner.code, ownerName: owner.name },
    { name: '截止换明细商品乙', packages: 2, tonnes: '0.6000', effectiveDate: mid, ownerCode: owner.code, ownerName: owner.name },
  ]);
  const codeA = context.products.find((item) => item.name === '截止换明细商品甲')!.code;
  const codeB = context.products.find((item) => item.name === '截止换明细商品乙')!.code;
  try {
    await openPage(page, `?date=${mid}&owner=${owner.code}`);
    await headerLabel(page, 1, 2);
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.9000 吨');
    // 两款包数/吨数互换：合计仍 3 包 0.9000 吨，但明细内容已变 → 版本令牌必须失效。
    const db = e2eDatabase();
    try {
      await db.run('UPDATE stock_journal SET packages_delta=2, tonnes_delta=? WHERE product_code=?', ['0.6000', codeA]);
      await db.run('UPDATE stock_journal SET packages_delta=1, tonnes_delta=? WHERE product_code=?', ['0.3000', codeB]);
    } finally {
      await db.close();
    }
    await page.getByTestId('as-of-export-primary').click();
    await expect(page.getByTestId('as-of-stale')).toBeVisible();
    await expect(page.getByTestId('as-of-stale')).toContainText('条件已失效，请重新查询');
    await expect(page.getByTestId('as-of-export-primary')).toBeDisabled();
    // 合计没变，仍必须重新核对后才能导出；失效态下结果区（KPI/明细）隐藏旧数据，只给重新查询引导。
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveCount(0);
    await expect(page.getByTestId('as-of-table')).toHaveCount(0);
    await expect(page.getByTestId('as-of-stale-retry')).toBeVisible();

    await page.getByTestId('as-of-stale-retry').click();
    await expect(page.getByTestId('as-of-stale')).toHaveCount(0);
    // 待重新查询与预览同版（导出入口重新可用）后再断言 KPI/明细。
    await expect(page.getByTestId('as-of-export-primary')).toBeEnabled();
    // 重新查询后再断言 KPI/明细恢复，合计仍是 0.9000 吨，但导出按新明细内容。
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.9000 吨');
    await expect(page.getByTestId('as-of-table')).toBeVisible();
    await headerLabel(page, 1, 2);
    const file = await download(page, () => page.getByTestId('as-of-export-primary').click());
    const rows = warehouseRows(await workbook(file.path));
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.name === '截止换明细商品甲')).toMatchObject({ packages: '2', weight: '0.6000' });
    expect(rows.find((row) => row.name === '截止换明细商品乙')).toMatchObject({ packages: '1', weight: '0.3000' });
  } finally {
    await cleanupSeed(context);
  }
});

test('P19 201 行同款：服务端全量分组预览/合计/文件名不依赖前端 200 行，分页不影响', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -18);
  const owner: SeedOwner = { code: 'ASOF-OWNER-201', name: '截止201货主' };
  const productCode = `ASOF-201-${randomUUID().slice(0, 6)}`;
  const productName = '截止201同款商品';
  const warehouseCodes = Array.from({ length: 201 }, (_, index) => `ASOF201-WH-${String(index).padStart(3, '0')}`);
  const warehouseNames = warehouseCodes.map((_, index) => `截止201仓 ${String(index + 1).padStart(3, '0')}`);
  const db = e2eDatabase();
  try {
    await db.run(
      `INSERT IGNORE INTO master_owners(code,name,active,is_default,created_at,updated_at,source_del_flag)
      VALUES(?,?,1,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
      [owner.code, owner.name],
    );
    await db.run(
      `INSERT INTO master_warehouses(code,name,active,created_at,updated_at) VALUES ${warehouseCodes
        .map(() => '(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))')
        .join(',')}`,
      warehouseCodes.flatMap((code, index) => [code, warehouseNames[index]]),
    );
    await db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,origin_kind,inventory_eligible,model,external_code,source_del_flag)
      VALUES(?,UUID(),?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product','legacy',1,'ASOF-201','201X',0)`,
      [productCode, owner.code, productName],
    );
    await db.run(
      `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,created_at,source_business_type,effective_date,effective_date_source)
      VALUES ${warehouseCodes.map(() => "(?,'" + owner.code + "',?,1,'0.1000',UTC_TIMESTAMP(3),'as_of_fixture',?,'business_date')").join(',')}`,
      warehouseCodes.flatMap((code) => [code, productCode, mid]),
    );
  } finally {
    await db.close();
  }
  const context: SeedContext = {
    products: [{ code: productCode, name: productName }],
    owners: [owner.code],
    warehouses: warehouseCodes,
  };
  try {
    await openPage(page, `?date=${mid}&owner=${owner.code}`);
    await headerLabel(page, 1, 201);
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('20.1000 吨');
    await expect(page.getByTestId('as-of-kpi-onHand-sub')).toHaveText('201 包');
    await expect(page.getByTestId('as-of-kpi-scope-sub')).toHaveText('201 行库存 · 201 个仓库');

    await page.getByTestId('as-of-export-preview-open').click();
    const dialog = page.getByTestId('as-of-export-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('as-of-export-scope-counts')).toHaveText('1 家货主 · 201 个仓库');
    await expect(page.getByTestId('as-of-export-counts')).toContainText('201 行');
    await expect(page.getByTestId('as-of-export-counts')).toContainText('1 款');
    await expect(page.getByTestId('as-of-export-filename')).toContainText('1款_201行');
    // 对账汇总：1 个货主分组，商品数 1、库存行数 201（第 201 行同款也计入服务端全量分组）。
    const reconRow = page
      .getByTestId('as-of-export-preview-table')
      .locator('tbody tr[data-row-key]')
      .filter({ hasText: owner.name });
    await expect(reconRow).toHaveCount(1);
    await expect(reconRow.locator('td').nth(1)).toHaveText('1');
    await expect(reconRow.locator('td').nth(2)).toHaveText('201');
    await expect(reconRow.locator('td').nth(3)).toHaveText('201');

    await dialog.getByTestId('as-of-export-sheets').getByText('商品汇总').click();
    const productRow = page.getByTestId('as-of-export-preview-table').locator('tbody tr[data-row-key]');
    await expect(productRow).toHaveCount(1);
    await expect(productRow.locator('td').nth(1)).toHaveText('201X');
    await expect(productRow.locator('td').nth(4)).toHaveText('201');
    await expect(productRow.locator('td').nth(5)).toHaveText('201');
    await expect(productRow.locator('td').nth(6)).toHaveText('20.1000');

    await dialog.getByTestId('as-of-export-sheets').getByText('分仓明细').click();
    await expect(page.getByTestId('as-of-export-preview-note')).toContainText('共 201 行');
    await expect(page.getByTestId('as-of-export-preview-table').locator('tbody tr[data-row-key]')).toHaveCount(5);

    const file = await download(page, () => page.getByTestId('as-of-export-download').click());
    const book = await workbook(file.path);
    const rows = warehouseRows(book);
    expect(rows).toHaveLength(201);
    expect(rows.filter((row) => row.name === productName)).toHaveLength(201);
    // 回读校验：表头行 8、数据行 9+；品名/型号/包数/重量必须读自正确列（不是错位到型号/重量）。
    expect(
      rows.every(
        (row) => row.name === productName && row.model === 'ASOF-201' && row.packages === '1' && row.weight === '0.1000',
      ),
    ).toBe(true);
    const warehouse = book.getWorksheet('分仓明细')!;
    expect(STOCK_AS_OF_WAREHOUSE_HEADERS.map((_, index) => warehouse.getRow(8).getCell(index + 1).text)).toEqual([
      ...STOCK_AS_OF_WAREHOUSE_HEADERS,
    ]);
    expect(warehouse.getRow(warehouse.rowCount).getCell(1).text).toBe('全筛选合计');
    const product = book.getWorksheet('商品汇总')!;
    const productColumns: Record<string, number> = {};
    product.getRow(8).eachCell((cell, col) => {
      productColumns[cell.text] = col;
    });
    expect(product.getRow(9).getCell(productColumns['品名']!).text).toBe(productName);
    expect(product.getRow(9).getCell(productColumns['型号']!).text).toBe('ASOF-201');
    expect(product.getRow(9).getCell(productColumns['包数']!).text).toBe('201');
    expect(product.getRow(9).getCell(productColumns['仓库数']!).text).toBe('201');
  } finally {
    await cleanupSeed(context);
  }
});

test('P19 单家再确认（D3 严格）：普通同范围一键导出保留；关闭单家预览后主导出先重开预览确认', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -21);
  const ownerA: SeedOwner = { code: 'ASOF-OWNER-D3-A', name: '截止D3货主甲' };
  const ownerB: SeedOwner = { code: 'ASOF-OWNER-D3-B', name: '截止D3货主乙' };
  const context = await seedAndClose([
    { name: '截止D3商品甲', packages: 2, tonnes: '0.6050', effectiveDate: mid, ownerCode: ownerA.code, ownerName: ownerA.name },
    {
      name: '截止D3商品乙',
      packages: 3,
      tonnes: '0.9075',
      effectiveDate: mid,
      ownerCode: ownerB.code,
      ownerName: ownerB.name,
      warehouseCode: 'ASOF-D3-WH2',
      warehouseName: '截止D3二仓',
    },
  ]);
  try {
    await openPage(page, `?date=${mid}&owner=${ownerA.code},${ownerB.code}`);
    await headerLabel(page, 2, 2);

    // 普通未变更的同范围导出仍可一键完成（不弹预览）。
    const direct = await download(page, () => page.getByTestId('as-of-export-primary').click());
    expect(direct.name).toContain('多货主');
    await expect(page.getByTestId('as-of-export-dialog')).toHaveCount(0);

    // 单家预览只影响本次下载；关闭后再次点页头主导出必须先重开范围预览。
    const dialog = await openDialog(page);
    await dialog.getByTestId('as-of-export-scope').click();
    await page.locator('.ant-select-item-option').filter({ hasText: ownerB.name }).first().click();
    await expect(dialog.getByTestId('as-of-export-single-owner')).toContainText(ownerB.name);
    await expect(page.getByTestId('as-of-export-counts')).toContainText('1 行');
    await closeDialog(page);
    await expect(page.getByTestId('as-of-reconfirm-note')).toBeVisible();
    await headerLabel(page, 2, 2);

    await page.getByTestId('as-of-export-primary').click();
    await expect(page.getByTestId('as-of-export-dialog')).toBeVisible();
    await expect(page.getByTestId('as-of-export-scope')).toContainText('当前筛选全部（2 家）');
    await expect(page.getByTestId('as-of-export-counts')).toContainText('2 行');
    const all = await download(page, () => page.getByTestId('as-of-export-download').click());
    expect(all.name).toContain('多货主');
    const text = allCellText(await workbook(all.path));
    expect(text).toContain(ownerA.name);
    expect(text).toContain(ownerB.name);

    // 确认同一范围后恢复普通一键导出。
    await headerLabel(page, 2, 2);
    const again = await download(page, () => page.getByTestId('as-of-export-primary').click());
    expect(again.name).toContain('多货主');
  } finally {
    await cleanupSeed(context);
  }
});

test('P19 查询→截止真实来源链路：保留货主/仓库/关键词并加载同一范围，刷新仍恢复', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -22);
  const owner: SeedOwner = { code: 'ASOF-OWNER-LINK', name: '截止链路货主' };
  const context = await seedAndClose([
    { name: '截止链路商品', packages: 2, tonnes: '0.6050', effectiveDate: mid, ownerCode: owner.code, ownerName: owner.name },
  ]);
  const productCode = context.products[0]!.code;
  // 查询页读当前库存表（stock_aggregate/stock）；截止页读已入账流水，两者都造数才是真实来源链路。
  const seedDb = e2eDatabase();
  try {
    await insertStockCell(seedDb, {
      warehouseCode: 'DEMO-WH',
      ownerCode: owner.code,
      productCode,
      packages: 2,
      tonnes: '0.6050',
    });
  } finally {
    await seedDb.close();
  }
  try {
    // 查询页规范货主参数是 owner；旧 ownerCodes 不再静默忽略，列表接口显式 422（产品行为，不改）。
    const legacyParam = await page.request.get(
      `/api/v1/web/lists/stock?scope=inventory&ownerCodes=${encodeURIComponent(owner.code)}`,
    );
    expect(legacyParam.status()).toBe(422);
    const legacyError = (await legacyParam.json()) as {
      code?: string;
      message?: string;
      data?: { fields?: unknown[] };
    };
    expect(legacyError.code).toBe('VALIDATION_ERROR');
  expect(legacyError.message).toContain('提交内容或格式不正确');
    // 未知参数以校验错误字段明细显式拒绝（非静默忽略）；同范围规范 owner 参数为 200。
    expect(legacyError.data?.fields?.length).toBeGreaterThan(0);
    const canonicalParam = await page.request.get(
      `/api/v1/web/lists/stock?scope=inventory&owner=${encodeURIComponent(owner.code)}`,
    );
    expect(canonicalParam.status()).toBe(200);
    await page.goto(
      `/stock/query?pageSize=20&owner=${encodeURIComponent(owner.code)}&warehouseCodes=DEMO-WH&keyword=${encodeURIComponent('链路')}`,
    );
    await expect(page.getByTestId('stock-list')).toContainText('截止链路商品');
    const link = page.getByTestId('stock-as-of-link');
    await expect(link).toBeVisible();
    const href = new URL((await link.getAttribute('href')) ?? '', 'http://e2e.local');
    expect(href.pathname).toBe('/stock/as-of');
    expect(href.searchParams.get('ownerCodes') ?? href.searchParams.get('owner')).toBe(owner.code);
    expect(href.searchParams.get('warehouseCodes')).toBe('DEMO-WH');
    expect(href.searchParams.get('keyword')).toBe('链路');

    const response = page.waitForResponse((res) => isAsOf(res.url()));
    await link.click();
    const requested = new URL((await response).url());
    expect(new URL(page.url()).pathname).toBe('/stock/as-of');
    expect(requested.searchParams.get('owner') ?? requested.searchParams.get('ownerCodes')).toBe(owner.code);
    expect(requested.searchParams.get('warehouseCodes')).toBe('DEMO-WH');
    expect(requested.searchParams.get('keyword')).toBe('链路');
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.6050 吨');
    await expect(page.getByTestId('as-of-table')).toContainText('截止链路商品');

    // 刷新恢复同一范围，不会回到全量。
    const reloaded = page.waitForResponse((res) => isAsOf(res.url()));
    await page.reload();
    const again = new URL((await reloaded).url());
    expect(again.searchParams.get('owner') ?? again.searchParams.get('ownerCodes')).toBe(owner.code);
    expect(again.searchParams.get('warehouseCodes')).toBe('DEMO-WH');
    expect(again.searchParams.get('keyword')).toBe('链路');
    await expect(page.getByTestId('as-of-table')).toContainText('截止链路商品');
  } finally {
    const cleanupDb = e2eDatabase();
    try {
      await cleanupDb.run(`DELETE FROM ${await stockTable(cleanupDb)} WHERE product_code=?`, [productCode]);
    } finally {
      await cleanupDb.close();
    }
    await cleanupSeed(context);
  }
});

test('P10×F11 库存默认视图 → 查截止携带生效货主/仓库，范围不被扩大（含预览/导出文件回读）', async ({ page }) => {
  test.setTimeout(180000);
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -21);
  const suffix = randomUUID().slice(0, 6);
  const ownerA: SeedOwner = { code: 'ASOF-F11-A', name: '截止默认货主甲' };
  const ownerB: SeedOwner = { code: 'ASOF-F11-B', name: '截止范围外货主乙' };
  const whB = 'ASOF-F11-WH2';
  const keyword = '默认视图内';
  const productAName = `${keyword}商品-${suffix}`;
  const productBName = `范围外商品-${suffix}`;
  const context = await seedAndClose([
    {
      name: productAName,
      packages: 2,
      tonnes: '0.6050',
      effectiveDate: mid,
      ownerCode: ownerA.code,
      ownerName: ownerA.name,
    },
    {
      name: productBName,
      packages: 3,
      tonnes: '0.9000',
      effectiveDate: mid,
      ownerCode: ownerB.code,
      ownerName: ownerB.name,
      warehouseCode: whB,
      warehouseName: '截止范围外仓',
    },
  ]);
  const productA = context.products[0]!.code;
  const productB = context.products[1]!.code;
  // 查询页读当前库存表（stock_aggregate/stock），截止页读已入账流水，两者都要造数才是真实来源链路。
  const seedDb = e2eDatabase();
  try {
    await insertStockCell(seedDb, {
      warehouseCode: 'DEMO-WH',
      ownerCode: ownerA.code,
      productCode: productA,
      packages: 2,
      tonnes: '0.6050',
    });
    await insertStockCell(seedDb, {
      warehouseCode: whB,
      ownerCode: ownerB.code,
      productCode: productB,
      packages: 3,
      tonnes: '0.9000',
    });
  } finally {
    await seedDb.close();
  }
  // 用户显式默认视图（不写 URL）：只保存货主甲 + 仓库 + 关键词，模拟“进入页面即生效”的默认态。
  await page.addInitScript(
    ([viewsKey, defaultKey, view]) => {
      localStorage.setItem(viewsKey, JSON.stringify([view]));
      localStorage.setItem(defaultKey, JSON.stringify({ name: view.name }));
    },
    [
      `b6b-list-views:owner:stock:v${WEB_LIST_VIEW_SCHEMA_VERSION}`,
      `b6b-list-default-view:owner:stock:v${WEB_LIST_VIEW_SCHEMA_VERSION}`,
      {
        schemaVersion: WEB_LIST_VIEW_SCHEMA_VERSION,
        name: 'F11 截止范围',
        params: { owner: ownerA.code, warehouseCodes: 'DEMO-WH', keyword },
        columns: {},
      },
    ] as const,
  );
  try {
    // 独立单跑时先等应用完成首次编译/加载，避免冷启动期间等待首个列表请求超时。
    await page.goto('/inbound');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 120000 });
    const listResponse = page.waitForResponse((res) => {
      const url = new URL(res.url());
      return url.pathname === '/api/v1/web/lists/stock' && res.status() === 200;
    });
    await page.goto('/stock/query');
    const listUrl = new URL((await listResponse).url());
    expect(listUrl.searchParams.get('owner')).toBe(ownerA.code);
    expect(listUrl.searchParams.get('warehouseCodes')).toBe('DEMO-WH');
    expect(listUrl.searchParams.get('keyword')).toBe(keyword);
    expect(await page.evaluate(() => location.search)).toBe('');
    await expect(page.getByTestId('default-view-bar')).toBeVisible();
    await expect(page.getByTestId('default-view-name')).toHaveText('F11 截止范围');
    await expect(page.getByTestId('stock-list')).toContainText(productAName);
    await expect(page.getByTestId('stock-list')).not.toContainText(productBName);

    // 入口链接必须读取与列表请求同一份生效参数，而不是原始 URL。
    const link = page.getByTestId('stock-as-of-link');
    await expect(link).toBeVisible();
    const href = new URL((await link.getAttribute('href')) ?? '', 'http://e2e.local');
    expect(href.pathname).toBe('/stock/as-of');
    expect(href.searchParams.get('ownerCodes')).toBe(ownerA.code);
    expect(href.searchParams.get('warehouseCodes')).toBe('DEMO-WH');
    expect(href.searchParams.get('keyword')).toBe(keyword);
    expect(href.searchParams.get('from')).toBeNull();

    const response = page.waitForResponse((res) => isAsOf(res.url()));
    await link.click();
    const requested = new URL((await response).url());
    expect(new URL(page.url()).pathname).toBe('/stock/as-of');
    expect(requested.searchParams.get('owner') ?? requested.searchParams.get('ownerCodes')).toBe(ownerA.code);
    expect(requested.searchParams.get('warehouseCodes')).toBe('DEMO-WH');
    expect(requested.searchParams.get('keyword')).toBe(keyword);
    await expect(page.getByTestId('stock-as-of')).toBeVisible();
    await headerLabel(page, 1, 1);
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.6050 吨');
    await expect(page.getByTestId('as-of-table')).toContainText(productAName);
    await expect(page.getByTestId('as-of-table')).not.toContainText(productBName);
    await expect(page.getByTestId('as-of-export-dialog')).toHaveCount(0);
    // 目标页范围不含范围外货主/仓库；摘要只列货主甲。
    await expect(page.getByTestId('as-of-summary-table')).toContainText(ownerA.name);
    await expect(page.getByTestId('as-of-summary-table')).not.toContainText(ownerB.name);

    // 预览与导出文件与屏幕同一范围：范围外货主/商品不进入文件。
    const dialog = await openDialog(page);
    await expect(dialog.getByTestId('as-of-export-counts')).toContainText('1 行');
    await expect(dialog.getByTestId('as-of-export-scope')).toContainText('当前筛选全部（1 家）');
    await expect(dialog.getByTestId('as-of-export-scope')).not.toContainText(ownerB.name);
    const exported = await download(page, () => page.getByTestId('as-of-export-download').click());
    const book = await workbook(exported.path);
    const text = allCellText(book);
    expect(text).toContain(ownerA.name);
    expect(text).toContain(productAName);
    expect(text).not.toContain(ownerB.name);
    expect(text).not.toContain(productBName);
  } finally {
    const cleanupDb = e2eDatabase();
    try {
      await cleanupDb.run(`DELETE FROM ${await stockTable(cleanupDb)} WHERE product_code IN (?,?)`, [
        productA,
        productB,
      ]);
    } finally {
      await cleanupDb.close();
    }
    await cleanupSeed(context);
  }
});

test('P19 批次转整款来源一致：页头/预览/单家入口显示同一 batchWarning 与范围说明', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -23);
  const owner: SeedOwner = { code: 'ASOF-OWNER-BATCH', name: '截止整款货主' };
  const context = await seedAndClose([
    { name: '截止整款商品', packages: 2, tonnes: '0.6050', effectiveDate: mid, ownerCode: owner.code, ownerName: owner.name },
  ]);
  const productCode = context.products[0]!.code;
  try {
    await openPage(page, `?date=${mid}&owner=${owner.code}&product=${encodeURIComponent(productCode)}&from=batch`);
    await headerLabel(page, 1, 1);
    await expect(page.getByTestId('as-of-source-line')).toContainText('批次筛选');
    await expect(page.getByTestId('as-of-batch-warning')).toContainText('整款的全部库存');
    await expect(page.getByTestId('as-of-scope-warning')).toBeVisible();
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.6050 吨');

    // 页头主导出先开范围预览，弹窗展示同一批次来源与整款提示。
    await page.getByTestId('as-of-export-primary').click();
    const dialog = page.getByTestId('as-of-export-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('as-of-export-batch-warning')).toContainText('整款的全部库存');
    await expect(page.getByTestId('as-of-export-source')).toContainText('批次筛选');
    await expect(page.getByTestId('as-of-export-range')).toContainText('整款的全部库存');
    await expect(page.getByTestId('as-of-export-scope-warning')).toBeVisible();
    await closeDialog(page);

    // 行内单家入口预选该货主，并展示同一范围/批次提示。
    await page.getByTestId('as-of-summary-table').getByText('导出该货主').click();
    await expect(page.getByTestId('as-of-export-dialog')).toBeVisible();
    await expect(page.getByTestId('as-of-export-batch-warning')).toContainText('整款的全部库存');
    await expect(page.getByTestId('as-of-export-source')).toContainText('批次筛选');
    await expect(page.getByTestId('as-of-export-scope')).toContainText(owner.name);
    await expect(page.getByTestId('as-of-export-single-owner')).toContainText(owner.name);
    await closeDialog(page);
  } finally {
    await cleanupSeed(context);
  }
});

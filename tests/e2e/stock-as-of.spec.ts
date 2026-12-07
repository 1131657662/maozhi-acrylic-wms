import { readFile } from 'node:fs/promises';
import ExcelJS from 'exceljs';
import { expect, type Locator, type Page } from '@playwright/test';
import { shanghaiToday, stockAsOfCopy, STOCK_AS_OF_EXPORT_HEADERS } from '@wms/contracts';
import type { Database } from '../../apps/api/src/db/mysql';
import { test } from './list-test';
import { e2eDatabase, post } from './inventory-helpers';
import { chooseOwner } from './owner-filter-helpers';
import { seedAsOfStock, seedAsOfStockOne } from './stock-as-of-fixtures';

const DAY_MS = 86_400_000;

function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function previousMonthEnd(today: string): string {
  return shiftDay(`${today.slice(0, 7)}-01`, -1);
}

function currentMonthEnd(today: string): string {
  return new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).toISOString().slice(0, 10);
}

const asOfApi = (url: string) => new URL(url).pathname === '/api/v1/stock/as-of';

async function screenshotWidths(page: Page, name: string) {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await page.screenshot({ path: `.local/evidence/${name}-${width}.png`, fullPage: true, animations: 'disabled' });
  }
}

async function withSeed<T>(seed: (db: Database) => Promise<T>): Promise<T> {
  const db = e2eDatabase();
  try {
    return await seed(db);
  } finally {
    await db.close();
  }
}

async function openPage(page: Page, query: string): Promise<void> {
  await page.goto(`/stock/as-of${query}`);
  await expect(page.getByTestId('stock-as-of')).toBeVisible();
  await expect(page.getByTestId('as-of-kpi-onHand-value')).toBeVisible();
}

async function pickDate(page: Page, date: string) {
  const input = page.getByLabel('截止日', { exact: true });
  await input.fill(date);
  await page.keyboard.press('Enter');
  await expect(input).toHaveValue(date);
}

async function chooseMaster(page: Page, scope: Locator, label: string, text: string) {
  const input = scope.getByLabel(label, { exact: true });
  await input.click();
  await input.fill(text);
  const option = page.locator('.ant-select-item-option').filter({ hasText: text }).first();
  await expect(option).toBeVisible();
  await option.click();
  await page.keyboard.press('Escape');
}

async function search(page: Page): Promise<URL> {
  const response = page.waitForResponse((res) => asOfApi(res.url()));
  await page.getByRole('button', { name: /^查\s*询$/ }).click();
  return new URL((await response).url());
}

test('截止库存独立 URL：上月末预设、商品筛选、汇总不显示内部编码，1440/1280 无整页横滚', async ({ page }) => {
  const today = shanghaiToday();
  const lastEnd = previousMonthEnd(today);
  const monthEnd = currentMonthEnd(today);
  const positive = await withSeed((db) =>
    seedAsOfStockOne(db, { name: '截止验收商品 · 正数', packages: 2, tonnes: '0.6050', effectiveDate: lastEnd }),
  );

  await openPage(page, '');
  expect(new URL(page.url()).searchParams.get('date')).toBe(today);
  await expect(page.getByTestId('as-of-cutoff-line')).toContainText(`统计至 ${today} 当天结束`);

  const monthEndButton = page.getByRole('button', { name: '本月末' });
  if (monthEnd > today) await expect(monthEndButton).toBeDisabled();
  else await expect(monthEndButton).toBeEnabled();
  const presetResponse = page.waitForResponse(
    (res) => asOfApi(res.url()) && new URL(res.url()).searchParams.get('date') === lastEnd,
  );
  await page.getByRole('button', { name: '上月末' }).click();
  await presetResponse;
  await expect.poll(() => new URL(page.url()).searchParams.get('date')).toBe(lastEnd);

  const requests: string[] = [];
  page.on('request', (request) => {
    if (asOfApi(request.url())) requests.push(request.url());
  });
  await chooseMaster(page, page.locator('form'), '商品', positive.productCode);
  const url = await search(page);
  expect(url.searchParams.get('date')).toBe(lastEnd);
  expect(url.searchParams.get('product')).toBe(positive.productCode);
  expect(requests).toHaveLength(1);

  await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.6050 吨');
  await expect(page.getByTestId('as-of-table')).toContainText(positive.productName);
  await expect(page.getByTestId('as-of-table')).toContainText('合成仓库');
  await expect(page.getByTestId('as-of-table')).toContainText('合成货主');
  await expect(page.getByTestId('as-of-table')).not.toContainText(positive.productCode);
  await expect(page.getByTestId('as-of-warehouse-totals')).toContainText('合成仓库');
  await expect(page.getByTestId('as-of-pending-inbound')).toHaveCount(0);
  await page.getByRole('tab', { name: /待确认入库/ }).click();
  await expect(page.getByTestId('as-of-pending-inbound-total')).toHaveText('共 0 条');
  await page.getByRole('tab', { name: /待确认出库/ }).click();
  await expect(page.getByTestId('as-of-pending-outbound-total')).toHaveText('共 0 条');
  await screenshotWidths(page, 'p6-1-stock-as-of');
});

test('负数行标红并提示，仓库/货主/商品筛选生效，无匹配时回到空态', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -5);
  const negative = await withSeed((db) =>
    seedAsOfStockOne(db, { name: '截止验收商品 · 负数', packages: -1, tonnes: '-0.3025', effectiveDate: mid }),
  );

  await openPage(page, `?date=${mid}`);
  await pickDate(page, mid);
  await chooseOwner(page, page.getByTestId('stock-as-of'), '合成货主');
  await chooseMaster(page, page.locator('form'), '仓库', '合成仓库');
  await chooseMaster(page, page.locator('form'), '商品', negative.productCode);
  const url = await search(page);
  expect(url.searchParams.get('date')).toBe(mid);
  expect(url.searchParams.get('warehouse')).toBe('DEMO-WH');
  expect(url.searchParams.get('owner')).toBe('DEMO-SUPPLIER');

  await expect(page.getByTestId('as-of-kpi-negativeRows-value')).toHaveText('1 行');
  await expect(page.getByTestId('as-of-kpi-negativeRows')).not.toHaveAttribute('role', 'button');
  await expect(page.getByTestId('as-of-negative')).toHaveText(stockAsOfCopy.negative);
  await expect(page.getByTestId('as-of-negative').locator('.anticon-warning')).toBeVisible();
  await expect(page.getByTestId('as-of-packages')).toHaveText('-1');
  await expect(page.getByTestId('as-of-tonnes')).toHaveText('-0.3025');
  await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('-0.3025 吨');

  await openPage(page, `?date=${mid}&product=NOT-EXIST-P61`);
  await expect(page.getByTestId('as-of-table')).toContainText('该截止日没有已入账库存');
  await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.0000 吨');
});

test('待确认清单按业务日期列出未入账入库/出库，且不计入截止汇总', async ({ page }) => {
  const today = shanghaiToday();
  const lastEnd = previousMonthEnd(today);
  const mid = shiftDay(lastEnd, -5);
  const pending = await withSeed((db) =>
    seedAsOfStockOne(db, { name: '截止验收商品 · 待确认', packages: 1, tonnes: '0.3025', effectiveDate: mid }),
  );
  const receipt = await post(page, '/inbound', {
    warehouseCode: 'DEMO-WH',
    ownerCode: 'DEMO-SUPPLIER',
    businessDate: mid,
    lines: [{ productCode: pending.productCode, packages: 3, weightGrams: 907500 }],
  });
  expect(receipt.status()).toBe(200);
  const receiptNo = (await receipt.json()).data.receiptNo as string;
  const plan = await post(page, '/outbound', {
    customerCode: 'DEMO-CUST-1',
    warehouseCode: 'DEMO-WH',
    vehicleNo: 'P3-E2E-01',
    businessDate: mid,
    lines: [{ productCode: pending.productCode, plannedPackages: 2, plannedWeightGrams: 605000 }],
  });
  expect(plan.status()).toBe(200);
  const orderNo = (await plan.json()).data.orderNo as string;

  await openPage(page, `?date=${lastEnd}&product=${encodeURIComponent(pending.productCode)}`);
  await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.3025 吨');
  await expect(page.getByRole('tab', { name: /待确认入库（1）/ })).toBeVisible();
  await expect(page.getByRole('tab', { name: /待确认出库（1）/ })).toBeVisible();

  await page.getByRole('tab', { name: /待确认入库/ }).click();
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
  const outboundCells = outbound.locator('tbody tr[data-row-key]').first().locator('td');
  await expect(outboundCells.nth(1)).toHaveText(mid);
  await expect(outboundCells.nth(2)).toHaveText('计划中');
  await expect(outboundCells.nth(5)).toHaveText('2');
  await expect(outboundCells.nth(6)).toHaveText('0.6050');

  await page.getByRole('tab', { name: /库存结果/ }).click();
  await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.3025 吨');
});

test('服务端分页/排序：每页 50 条、当前页只含分页行，合计与仓库汇总为全筛选', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -6);
  const rows = await withSeed((db) =>
    seedAsOfStock(
      db,
      Array.from({ length: 55 }, (_, index) => ({
        name: `截止分页商品 ${String(index + 1).padStart(2, '0')}`,
        packages: 1,
        tonnes: '0.1000',
        effectiveDate: mid,
      })),
    ),
  );
  expect(rows).toHaveLength(55);

  await openPage(page, `?date=${mid}&pageSize=50&sortBy=packages&direction=desc&product=${encodeURIComponent('截止分页商品')}`);
  await expect(page.getByTestId('as-of-table').locator('tbody tr[data-row-key]')).toHaveCount(50);
  await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('5.5000 吨');
  await expect(page.getByTestId('as-of-kpi-onHand-sub')).toHaveText('55 包 · 55 种商品');
  await expect(page.getByTestId('as-of-warehouse-total-row')).toContainText('55');
  await page.locator('.ant-pagination-item-2').click();
  await expect.poll(() => new URL(page.url()).searchParams.get('page')).toBe('2');
  await expect(page.getByTestId('as-of-table').locator('tbody tr[data-row-key]')).toHaveCount(5);

  await page.getByTestId('as-of-warehouse-totals').locator('tbody tr[data-row-key]').first().click();
  await expect.poll(() => new URL(page.url()).searchParams.get('warehouse')).toBe('DEMO-WH');
  await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('5.5000 吨');
});

test('导出 XLSX/CSV：直链附件、中文表头含规格、只写名称、负数提示与合计', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -5);
  const negative = await withSeed((db) =>
    seedAsOfStockOne(db, { name: '截止验收商品 · 负数', packages: -1, tonnes: '-0.3025', effectiveDate: mid }),
  );

  await openPage(page, `?date=${mid}&product=${encodeURIComponent(negative.productCode)}`);
  await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('-0.3025 吨');
  const exportButton = page.getByRole('button', { name: /导\s*出/ });
  await expect(exportButton).toBeEnabled();

  const downloaded = page.waitForEvent('download');
  await exportButton.click();
  const xlsx = await downloaded;
  expect(xlsx.suggestedFilename()).toBe(`截止库存_${mid}.xlsx`);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await readFile((await xlsx.path())!));
  const sheet = book.getWorksheet('截止库存')!;
  expect(STOCK_AS_OF_EXPORT_HEADERS.map((_, index) => sheet.getRow(1).getCell(index + 1).text)).toEqual([
    ...STOCK_AS_OF_EXPORT_HEADERS,
  ]);
  expect(sheet.getRow(2).getCell(1).text).toBe('合成仓库');
  expect(sheet.getRow(2).getCell(2).text).toBe('合成货主');
  expect(sheet.getRow(2).getCell(3).text).toBe(negative.productName);
  expect(sheet.getRow(2).getCell(4).text).toBe('');
  expect(sheet.getRow(2).getCell(5).value).toBe(-1);
  expect(sheet.getRow(2).getCell(6).text).toBe('-0.3025');
  expect(sheet.getRow(2).getCell(7).text).toBe(mid);
  expect(sheet.getRow(2).getCell(8).text).toBe(stockAsOfCopy.negative);
  expect(sheet.getRow(3).getCell(1).text).toBe('合计');
  expect(sheet.getRow(3).getCell(5).text).toBe('-1');

  await page.getByLabel('导出格式').click();
  await page.locator('.ant-select-item-option').filter({ hasText: 'CSV' }).first().click();
  const csvDownload = page.waitForEvent('download');
  await exportButton.click();
  const csv = await csvDownload;
  expect(csv.suggestedFilename()).toBe(`截止库存_${mid}.csv`);
  const text = (await readFile((await csv.path())!, 'utf8')).replace(/^\ufeff/, '').trimEnd();
  expect(text.split('\r\n')).toEqual([
    STOCK_AS_OF_EXPORT_HEADERS.join(','),
    ['合成仓库', '合成货主', negative.productName, '', '-1', '-0.3025', mid, stockAsOfCopy.negative].join(','),
    ['合计', '', '', '', '-1', '-0.3025', mid, ''].join(','),
  ]);
  expect(text).not.toContain(negative.productCode);
  expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/i);
});

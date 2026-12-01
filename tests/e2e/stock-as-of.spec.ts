import { readFile } from 'node:fs/promises';
import ExcelJS from 'exceljs';
import { expect, type Locator, type Page } from '@playwright/test';
import { shanghaiToday, stockAsOfCopy, STOCK_AS_OF_EXPORT_HEADERS } from '@wms/contracts';
import type { Database } from '../../apps/api/src/db/mysql';
import { test } from './list-test';
import { e2eDatabase, post, screenshotWidths } from './inventory-helpers';
import { chooseOwner } from './owner-filter-helpers';
import { seedAsOfStockOne, type AsOfSeed, type AsOfSeedRow } from './stock-as-of-fixtures';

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

const asOfUrl = (url: string) => new URL(url).pathname === '/api/v1/stock/as-of';

async function withSeed<T>(seed: (db: Database) => Promise<T>): Promise<T> {
  const db = e2eDatabase();
  try {
    return await seed(db);
  } finally {
    await db.close();
  }
}

async function openPanel(page: Page): Promise<Locator> {
  await page.goto('/stock');
  await page.getByRole('button', { name: '截止日查询' }).click();
  const drawer = page.getByRole('dialog', { name: '截止库存' });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByTestId('as-of-cutoff')).toBeVisible();
  return drawer;
}

async function pickDate(page: Page, drawer: Locator, date: string) {
  const input = drawer.getByLabel('截止日', { exact: true });
  await input.fill(date);
  await page.keyboard.press('Enter');
  await expect(input).toHaveValue(date);
}

async function search(page: Page, drawer: Locator): Promise<URL> {
  const response = page.waitForResponse((res) => asOfUrl(res.url()));
  await drawer.getByRole('button', { name: /查\s*询/ }).click();
  return new URL((await response).url());
}

test('截止日查询：上月末预设、商品筛选与汇总不显示内部编码，1440/1280 无整页横滚', async ({ page }) => {
  const today = shanghaiToday();
  const lastEnd = previousMonthEnd(today);
  const monthEnd = currentMonthEnd(today);
  const positive = await withSeed((db) =>
    seedAsOfStockOne(db, { name: '截止验收商品 · 正数', packages: 2, tonnes: '0.6050', effectiveDate: lastEnd }),
  );

  const drawer = await openPanel(page);
  const monthEndButton = drawer.getByRole('button', { name: '本月末' });
  await expect(monthEndButton).toBeVisible();
  if (monthEnd > today) await expect(monthEndButton).toBeDisabled();
  else await expect(monthEndButton).toBeEnabled();

  const presetResponse = page.waitForResponse((res) => asOfUrl(res.url()));
  await drawer.getByRole('button', { name: '上月末' }).click();
  expect(new URL((await presetResponse).url()).searchParams.get('date')).toBe(lastEnd);

  const requests: string[] = [];
  page.on('request', (request) => {
    if (asOfUrl(request.url())) requests.push(request.url());
  });
  await drawer.getByLabel('商品', { exact: true }).fill(positive.productCode);
  const url = await search(page, drawer);
  expect(url.searchParams.get('date')).toBe(lastEnd);
  expect(url.searchParams.get('product')).toBe(positive.productCode);
  expect(requests).toHaveLength(1);

  await expect(drawer.getByTestId('as-of-packages')).toHaveText('2');
  await expect(drawer.getByTestId('as-of-tonnes')).toHaveText('0.6050');
  await expect(drawer.getByTestId('as-of-totals')).toHaveText('合计 2 包 / 0.6050 吨');
  await expect(drawer.getByTestId('as-of-cutoff')).toHaveText(`截止日 ${lastEnd}（含当天 23:59:59.999）`);
  await expect(drawer.getByTestId('as-of-table')).toContainText(positive.productName);
  await expect(drawer.getByTestId('as-of-table')).toContainText('合成仓库');
  await expect(drawer.getByTestId('as-of-table')).toContainText('合成货主');
  await expect(drawer.getByTestId('as-of-table')).not.toContainText(positive.productCode);
  await expect(drawer.getByTestId('as-of-negative-hint')).toHaveCount(0);
  await expect(drawer.getByTestId('as-of-pending-inbound-total')).toHaveText('共 0 条');
  await expect(drawer.getByTestId('as-of-pending-outbound-total')).toHaveText('共 0 条');
  expect(new URL(page.url()).pathname).toBe('/stock');
  await screenshotWidths(page, 'p3-0b-stock-as-of');
});

test('负数行标红并提示，仓库/货主/商品筛选生效，无匹配时回到空态', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -5);
  const negative = await withSeed((db) =>
    seedAsOfStockOne(db, { name: '截止验收商品 · 负数', packages: -1, tonnes: '-0.3025', effectiveDate: mid }),
  );

  const drawer = await openPanel(page);
  await pickDate(page, drawer, mid);
  await chooseOwner(page, drawer, '合成货主');
  await drawer.getByLabel('仓库', { exact: true }).fill('合成仓库');
  await drawer.getByLabel('商品', { exact: true }).fill(negative.productCode);
  const url = await search(page, drawer);
  expect(url.searchParams.get('date')).toBe(mid);
  expect(url.searchParams.get('warehouse')).toBe('合成仓库');
  expect(url.searchParams.get('owner')).toBe('DEMO-SUPPLIER');

  await expect(drawer.getByTestId('as-of-negative-hint')).toContainText('1 行负库存，需核对');
  await expect(drawer.getByTestId('as-of-negative')).toHaveText(stockAsOfCopy.negative);
  await expect(drawer.getByTestId('as-of-packages')).toHaveText('-1');
  await expect(drawer.getByTestId('as-of-tonnes')).toHaveText('-0.3025');
  await expect(drawer.getByTestId('as-of-totals')).toHaveText('合计 -1 包 / -0.3025 吨');

  await drawer.getByLabel('仓库', { exact: true }).fill('不存在的仓库');
  await search(page, drawer);
  await expect(drawer.getByTestId('as-of-table')).toContainText('该截止日没有已入账库存');
  await expect(drawer.getByTestId('as-of-totals')).toHaveText('合计 0 包 / 0.0000 吨');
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

  const drawer = await openPanel(page);
  await pickDate(page, drawer, lastEnd);
  await drawer.getByLabel('商品', { exact: true }).fill(pending.productCode);
  const url = await search(page, drawer);
  expect(url.searchParams.get('date')).toBe(lastEnd);

  const inbound = drawer.getByTestId('as-of-pending-inbound');
  await expect(inbound.getByTestId('as-of-pending-inbound-total')).toHaveText('共 1 条');
  await expect(inbound).toContainText(receiptNo);
  const inboundCells = inbound.locator('tbody tr').first().locator('td');
  await expect(inboundCells.nth(1)).toHaveText(mid);
  await expect(inboundCells.nth(4)).toHaveText('3');
  await expect(inboundCells.nth(5)).toHaveText('0.9075');

  const outbound = drawer.getByTestId('as-of-pending-outbound');
  await expect(outbound.getByTestId('as-of-pending-outbound-total')).toHaveText('共 1 条');
  await expect(outbound).toContainText(orderNo);
  const outboundCells = outbound.locator('tbody tr').first().locator('td');
  await expect(outboundCells.nth(1)).toHaveText(mid);
  await expect(outboundCells.nth(2)).toHaveText('计划中');
  await expect(outboundCells.nth(5)).toHaveText('2');
  await expect(outboundCells.nth(6)).toHaveText('0.6050');

  await expect(drawer.getByTestId('as-of-totals')).toHaveText('合计 1 包 / 0.3025 吨');
});

test('导出 XLSX/CSV：直链附件、中文表头、只写名称、负数提示与合计', async ({ page }) => {
  const today = shanghaiToday();
  const mid = shiftDay(previousMonthEnd(today), -5);
  const negative = await withSeed((db) =>
    seedAsOfStockOne(db, { name: '截止验收商品 · 负数', packages: -1, tonnes: '-0.3025', effectiveDate: mid }),
  );

  const drawer = await openPanel(page);
  await pickDate(page, drawer, mid);
  await drawer.getByLabel('商品', { exact: true }).fill(negative.productCode);
  await search(page, drawer);

  const downloaded = page.waitForEvent('download');
  await drawer.getByRole('button', { name: /导\s*出/ }).click();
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
  expect(sheet.getRow(2).getCell(4).value).toBe(-1);
  expect(sheet.getRow(2).getCell(5).text).toBe('-0.3025');
  expect(sheet.getRow(2).getCell(6).text).toBe(mid);
  expect(sheet.getRow(2).getCell(7).text).toBe(stockAsOfCopy.negative);
  expect(sheet.getRow(3).getCell(1).text).toBe('合计');
  expect(sheet.getRow(3).getCell(4).text).toBe('-1');

  await drawer.getByLabel('导出格式').click();
  await page.locator('.ant-select-item-option').filter({ hasText: 'CSV' }).first().click();
  const csvDownload = page.waitForEvent('download');
  await drawer.getByRole('button', { name: /导\s*出/ }).click();
  const csv = await csvDownload;
  expect(csv.suggestedFilename()).toBe(`截止库存_${mid}.csv`);
  const text = (await readFile((await csv.path())!, 'utf8')).replace(/^\ufeff/, '').trimEnd();
  expect(text.split('\r\n')).toEqual([
    STOCK_AS_OF_EXPORT_HEADERS.join(','),
    ['合成仓库', '合成货主', negative.productName, '-1', '-0.3025', mid, stockAsOfCopy.negative].join(','),
    ['合计', '', '', '-1', '-0.3025', mid, ''].join(','),
  ]);
  expect(text).not.toContain(negative.productCode);
  expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/i);
});

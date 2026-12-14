import { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import ExcelJS from 'exceljs';
import { listCellText, stockExportFields, webStockQueryListSchema } from '@wms/contracts';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';
import { screenRows, downloadAndCompare } from './export-helpers';

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
});
const pages = [
  { kind: 'inbound', url: '/inbound?keyword=WL-RK-&sortBy=receiptNo&direction=asc&pageSize=200' },
  { kind: 'outbound', url: '/?keyword=WL-CK-&sortBy=orderNo&direction=asc&pageSize=200' },
  { kind: 'audit', url: '/audit?action=list.fixture&sortBy=id&direction=asc&pageSize=200' },
];
for (const config of pages)
  test(`B1b2 ${config.kind} XLSX 三范围与屏幕逐字段一致`, async ({ page }) => {
    test.setTimeout(90000);
    await page.goto(config.url);
    const list = page.getByTestId(config.kind + '-list');
    await expect(list.locator('tbody tr[data-row-key]')).toHaveCount(200);
    const first = await screenRows(page, config.kind);
    await list.locator('tbody tr[data-row-key]').first().getByRole('checkbox').check();
    await list.locator('li[title="2"]').click();
    await expect(list.locator('tbody tr[data-row-key]')).toHaveCount(40);
    const second = await screenRows(page, config.kind);
    await list.locator('tbody tr[data-row-key]').first().getByRole('checkbox').check();
    const selectedLabel = `选中记录 · 2 ${['inbound', 'outbound'].includes(config.kind) ? '单' : '条'}`;
    for (const scope of ['all', 'page', 'selected']) {
      await (config.kind === 'audit' ? page : list)
        .getByRole('button', {
          name: ['inbound', 'outbound'].includes(config.kind) ? '批量导出' : '导出',
          exact: true,
        })
        .click();
      await expect(page.getByRole('radio', { name: '全部筛选结果 · 240 条' })).toBeVisible();
      await expect(page.getByRole('radio', { name: '当前页 · 40 条' })).toBeVisible();
      await expect(page.getByRole('radio', { name: selectedLabel })).toBeVisible();
      const scopeLabel =
        scope === 'all' ? '全部筛选结果 · 240 条' : scope === 'page' ? '当前页 · 40 条' : selectedLabel;
      await page.getByRole('radio', { name: scopeLabel }).check();
      const created = page.waitForResponse((r) => r.url().endsWith('/web/exports') && r.request().method() === 'POST');
      await page.getByRole('button', { name: '生成 XLSX' }).click();
      const response = await created;
      expect(response.status()).toBe(202);
      const id = (await response.json()).data.id;
      await expect(page.locator(`a[href$="/${id}/download"]`)).toBeVisible();
      const expected = scope === 'all' ? [...first, ...second] : scope === 'page' ? second : [first[0]!, second[0]!];
      await downloadAndCompare(page, { kind: config.kind, scope, expected });
      if (scope === 'page')
        for (const width of [1440, 1280]) {
          await page.setViewportSize({ width, height: 960 });
          await page.evaluate(() => window.scrollTo(0, 0));
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
          const downloadBox = await page.getByRole('link', { name: '下载 XLSX' }).boundingBox();
          expect(downloadBox && downloadBox.y + downloadBox.height <= 960).toBeTruthy();
          await page.screenshot({ path: `.local/evidence/b1b2-${config.kind}-preview-${width}.png`, fullPage: true });
        }
      await page.keyboard.press('Escape');
    }
  });

test('B1b2 stock XLSX 导出列契约、服务端字段与合计', async ({ page }) => {
  test.setTimeout(120000);
  const query = 'scope=inventory&product=WL-P&sortBy=productCode&direction=asc';
  const first = webStockQueryListSchema.parse(
    (
      (await (await page.request.get(`/api/v1/web/lists/stock?${query}&page=1&pageSize=200`)).json()) as {
        data: unknown;
      }
    ).data,
  );
  const second = webStockQueryListSchema.parse(
    (
      (await (await page.request.get(`/api/v1/web/lists/stock?${query}&page=2&pageSize=200`)).json()) as {
        data: unknown;
      }
    ).data,
  );
  const rows = [...first.items, ...second.items];
  expect(rows).toHaveLength(240);

  await page.goto(`/stock/query?${query}&pageSize=200`);
  const list = page.getByTestId('stock-list');
  await expect(list.locator('tbody tr[data-row-key]')).toHaveCount(200);
  await list.getByRole('button', { name: '导出', exact: true }).click();
  await page.getByRole('radio', { name: '全部筛选结果 · 240 条' }).check();
  const created = page.waitForResponse((r) => r.url().endsWith('/web/exports') && r.request().method() === 'POST');
  await page.getByRole('button', { name: '生成 XLSX' }).click();
  expect((await created).status()).toBe(202);
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: '下载 XLSX' }).click();
  const file = await download;
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await readFile((await file.path())!));
  const sheet = book.worksheets[0]!;
  const fields = stockExportFields('all');
  expect(sheet.rowCount).toBe(rows.length + 2);
  // F-09：内部商品编码不再导出，列头改为业务编码，且真实文件表头与元数据一致。
  expect(fields.some((field) => field.key === 'productCode')).toBe(false);
  expect(fields.find((field) => field.key === 'externalCode')).toMatchObject({ label: '业务编码' });
  expect(sheet.getRow(1).values).not.toContain('商品编码');
  expect(sheet.getRow(1).values).toContain('业务编码');
  expect(fields.slice(0, 13)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ key: 'warehouseName' }),
      expect.objectContaining({ key: 'productModel' }),
      expect.objectContaining({ key: 'agingOver90Grams' }),
      expect.objectContaining({ key: 'unagingGrams' }),
      expect.objectContaining({ key: 'lastMovementAt' }),
    ]),
  );
  expect(fields.map((field) => sheet.getRow(1).getCell(fields.indexOf(field) + 1).text)).toEqual(
    fields.map((field) => field.label),
  );
  const text = (cell: ExcelJS.Cell) =>
    cell.value instanceof Date
      ? cell.value.toISOString().slice(0, 19).replace('T', ' ')
      : cell.numFmt === '0.0000' && typeof cell.value === 'number'
        ? cell.value.toFixed(4)
        : cell.text;
  for (let index = 0; index < rows.length; index++) {
    const expected = fields.map((field) =>
      field.key === 'externalCode'
        ? String((rows[index] as Record<string, unknown>).externalCode || '未记录')
        : listCellText('stock', field, rows[index] as Record<string, unknown>),
    );
    const actual = fields.map((_field, column) => text(sheet.getRow(index + 2).getCell(column + 1)));
    expect(actual).toEqual(expected);
  }
  const lastRow = sheet.getRow(sheet.rowCount);
  expect(lastRow.getCell(fields.findIndex((field) => field.key === 'packages') + 1).text).toBe('480');
  expect(text(lastRow.getCell(fields.findIndex((field) => field.key === 'weightGrams') + 1))).toBe('144.0000');
  expect(rows[0]!.warehouseCode).toMatch(/^DEMO-WH$/);
  expect(sheet.getRow(2).getCell(fields.findIndex((field) => field.key === 'warehouseCode') + 1).text).toBe(
    rows[0]!.warehouseCode,
  );
  console.log('B1B2_STOCK_COLUMNS', JSON.stringify(fields.map((field) => field.key)));
});

test('B1b2 列隐藏和重排跟随文件，生成时页面仍可操作', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'b6b-list-columns:owner:outbound:v1',
      JSON.stringify({
        customerName: { show: false },
        createdAt: { show: true, order: 1 },
        vehicleNo: { show: true, order: 2 },
        plannedPackages: { show: true, order: 3 },
      }),
    ),
  );
  await page.goto('/?keyword=WL-CK-&pageSize=20');
  const list = page.getByTestId('outbound-list');
  await expect(list.locator('tbody tr[data-row-key]')).toHaveCount(20);
  const expected = await screenRows(page, 'outbound');
  await list.getByRole('button', { name: '导出', exact: true }).click();
  await page.getByRole('radio', { name: '当前页 · 20 条' }).check();
  await page.getByRole('button', { name: '生成 XLSX' }).click();
  await downloadAndCompare(page, { kind: 'outbound', scope: 'columns', expected });
  await page.keyboard.press('Escape');
  await list.locator('li[title="2"]').click();
  await expect(page).toHaveURL(/page=2/);
  console.log('B1B2_COLUMNS hidden_customer=true reordered_time=true exact_file_match=true');
});

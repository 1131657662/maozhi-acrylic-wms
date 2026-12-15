import { expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';

const prefix = `CHIP-${randomUUID().slice(0, 8)}`;
const listUrl = `/inbound?keyword=${prefix}&sortBy=receiptNo&direction=asc`;
const current = [
  ['pending', 'pending', null],
  ['confirmed', 'confirmed', 'purchase'],
  ['confirmed', 'confirmed', null],
  ['voided', 'voided', 'purchase'],
  ['cancelled', 'reversed', 'purchase'],
];
const receiptNo = (index: number) => `${prefix}-${String(index).padStart(3, '0')}`;
const tabs = (page: Page) => page.getByRole('tablist');
const tab = (page: Page, label: string) => tabs(page).getByRole('tab').filter({ hasText: label });
const rows = (page: Page) => page.locator('tbody tr[data-row-key]');
const total = (page: Page, count: number) =>
  expect(page.getByText(`查询结果 · ${count} 条`, { exact: true })).toBeVisible({ timeout: 20000 });
// 先等首屏列表请求返回，再等结果条文本，避免全量负载下 5s 固定断言早于接口/渲染完成。
async function openList(page: Page, url: string) {
  const loaded = page.waitForResponse((response) => {
    const target = new URL(response.url());
    return (
      target.pathname.endsWith('/web/lists/inbound') &&
      target.searchParams.get('keyword') === prefix &&
      response.status() === 200
    );
  });
  await page.goto(url);
  await loaded;
}

test.beforeAll(async () => {
  const db = e2eDatabase();
  const values = Array.from({ length: 119 }, (_, index) => [
    randomUUID(),
    receiptNo(index),
    ...(current[index] ?? ['audited', 'legacy', null]),
  ]);
  try {
    await db.run(
      `INSERT INTO inbound_receipts(id,receipt_no,status,posting_state,bill_type,owner_code,legacy_supplier_code,warehouse_code,created_by,created_at)
      VALUES ${values.map(() => "(?,?,?,?,?,'DEMO-SUPPLIER','DEMO-SUPPLIER','DEMO-WH','owner','2020-01-01')").join(',')}`,
      values.flat(),
    );
  } finally {
    await db.close();
  }
});

test.afterAll(async () => {
  const db = e2eDatabase();
  try {
    const numbers = Array.from({ length: 119 }, (_, index) => receiptNo(index));
    await db.run(`DELETE FROM inbound_receipts WHERE receipt_no IN (${numbers.map(() => '?').join(',')})`, numbers);
  } finally {
    await db.close();
  }
});

test('入库状态 tabs 计数、历史行与刷新返回', async ({ page }) => {
  test.setTimeout(120000);
  await openList(page, `${listUrl}&pageSize=200`);
  await total(page, 119);
  await expect(rows(page)).toHaveCount(119, { timeout: 20000 });
  await expect(tabs(page).getByRole('tab')).toHaveCount(5);
  await expect(tab(page, '全部')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('status-count-all')).toHaveText('119');
  await expect(rows(page).locator('td[data-export-field="receiptNo"]').getByText('历史', { exact: true })).toHaveCount(
    114,
  );
  await expect(
    rows(page)
      .getByTestId('status-tag')
      .filter({ hasText: /^历史$/ }),
  ).toHaveCount(114);
  for (const [label, status, count, icon] of [
    ['待确认入账', 'pending', 1, 'clock-circle'],
    ['已入账', 'confirmed', 2, 'check'],
    ['已作废', 'voided', 1, 'delete'],
    ['已撤销', 'cancelled', 1, 'rollback'],
  ] as const) {
    const target = tab(page, label);
    await expect(page.getByTestId(`status-count-${status}`)).toHaveText(String(count));
    await target.click();
    await total(page, count);
    await expect(rows(page)).toHaveCount(count, { timeout: 20000 });
    await expect(target).toHaveAttribute('aria-selected', 'true');
    expect(new URL(page.url()).searchParams.get('quickStatus')).toBe(status);
    await expect(rows(page).getByText('历史', { exact: true })).toHaveCount(0);
    await expect(rows(page).locator(`[data-testid="status-tag"] .anticon-${icon}`)).toHaveCount(count);
  }
  const expected = page.url();
  await page.reload();
  await expect(tab(page, '已撤销')).toHaveAttribute('aria-selected', 'true');
  await rows(page)
    .getByRole('link', { name: receiptNo(4) })
    .click();
  await page.getByRole('link', { name: '返回入库记录' }).click();
  await expect(page).toHaveURL(expected);
  await total(page, 1);
});

test('高级筛选叠加快捷状态，空结果重置全部条件', async ({ page }) => {
  test.setTimeout(120000);
  await openList(page, `${listUrl}&quickStatus=pending`);
  await expect(tab(page, '待确认入账')).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: /^筛选 / }).click();
  const drawer = page.getByRole('dialog', { name: '高级筛选' });
  await drawer.getByRole('combobox', { name: '入账状态' }).click();
  await page.locator('.ant-select-item-option').getByText('历史记录（只读）', { exact: true }).click();
  await drawer.getByRole('button', { name: /查\s*询/ }).click();
  await total(page, 0);
  await expect(tab(page, '待确认入账')).toHaveAttribute('aria-selected', 'true');
  expect(new URL(page.url()).searchParams.get('quickStatus')).toBe('pending');
  await expect(page).toHaveURL(/postingState=legacy/);
  await page.getByRole('searchbox').fill('NO-MATCH-' + prefix);
  await page.getByRole('searchbox').press('Enter');
  await expect(page.getByText('暂无匹配单据')).toBeVisible();
  await page.getByRole('button', { name: '重置筛选' }).press('Enter');
  expect(new URL(page.url()).search).toBe('');
  await expect(rows(page).first()).toBeVisible();
});

test('跨页选择与禁用原因、切换范围及已入账全量 XLSX', async ({ page }) => {
  test.setTimeout(120000);
  await openList(page, `${listUrl}&pageSize=20`);
  await total(page, 119);
  await rows(page).first().getByRole('checkbox').check();
  await page.locator('li[title="2"]').click();
  await rows(page)
    .filter({ has: page.getByRole('link', { name: receiptNo(20) }) })
    .getByRole('checkbox')
    .check();
  await expect(page.getByText('已选 2 条', { exact: true })).toBeVisible();
  const reverse = page.getByRole('button', { name: '批量撤销', exact: true });
  await expect(reverse).toBeDisabled();
  await reverse.locator('..').focus();
  await expect(page.getByRole('tooltip')).toHaveText('选中单据均不可撤销');
  await tab(page, '已入账').click();
  await total(page, 2);
  await expect(page.getByText(/^已选 \d+ 条$/)).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('page')).toBe('1');
  await page.getByRole('button', { name: /^导\s*出$/ }).click();
  await page.getByRole('radio', { name: '全部筛选结果 · 2 条' }).check();
  await page.getByRole('button', { name: '生成 XLSX' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: '下载 XLSX' }).click();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile((await (await download).path())!);
  const sheet = workbook.worksheets[0]!;
  const col = (sheet.getRow(1).values as ExcelJS.CellValue[]).indexOf('入库单号');
  expect(sheet.rowCount).toBe(4);
  expect([2, 3].map((row) => sheet.getCell(row, col).text)).toEqual([receiptNo(1), receiptNo(2)]);
});

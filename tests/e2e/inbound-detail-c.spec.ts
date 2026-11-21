import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { inboundReceiptSchema, type InboundReceipt } from '@wms/contracts';
import { e2eDatabase, inventoryCell, post } from './inventory-helpers';
import { test } from './list-test';

const region = (page: Page) => page.getByRole('region', { name: '入库核对区' });
const submit = (page: Page) => page.getByRole('button', { name: '核对并确认入库' });
const timeline = (page: Page) => page.getByTestId('object-audit-timeline');

async function twoLineReceipt(page: Page) {
  const db = e2eDatabase();
  try {
    const first = await inventoryCell(db),
      second = await inventoryCell(db);
    const response = await post(page, '/inbound', {
      supplierCode: 'DEMO-SUPPLIER',
      warehouseCode: first.warehouseCode,
      vehicleNo: '沪A12345',
      lines: [
        { productCode: first.productCode, packages: 2, weightGrams: 212300 },
        { productCode: second.productCode, packages: 4, weightGrams: 601100 },
      ],
    });
    expect(response.status()).toBe(200);
    return inboundReceiptSchema.parse((await response.json()).data);
  } finally {
    await db.close();
  }
}

async function checkSummary(page: Page, receipt: InboundReceipt) {
  const summary = region(page);
  const totals = summary.getByLabel('单据核对合计');
  await expect(totals).toHaveText('2 行 · 6 包 · 0.8134 吨');
  await expect(totals).toBeInViewport({ ratio: 1 });
  const information = page.locator('.ant-card').filter({ has: page.getByText('入库信息', { exact: true }) });
  await expect(information).toContainText(receipt.supplierName);
  await expect(information).toContainText(receipt.warehouseName);
}

async function checkWidth(page: Page, receipt: InboundReceipt, width: number) {
  await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
  await page.goto(`/inbound/${receipt.id}#receipt-confirmation`);
  await expect(region(page)).toBeFocused();
  await checkSummary(page, receipt);
  await expect(submit(page)).toBeInViewport({ ratio: 1 });
  const button = submit(page);
  const totalsBox = await region(page).getByLabel('单据核对合计').boundingBox();
  const buttonBox = await button.boundingBox();
  expect(buttonBox!.y - (totalsBox!.y + totalsBox!.height)).toBeGreaterThanOrEqual(0);
  expect(buttonBox!.y - (totalsBox!.y + totalsBox!.height)).toBeLessThanOrEqual(8);
  const table = page.getByRole('table', { name: '商品明细' });
  for (const [title, width] of [
    ['商品', 200],
    ['型号', 160],
  ] as const) {
    const header = table.getByRole('columnheader', { name: title, exact: true });
    expect((await header.boundingBox())!.width).toBe(width);
  }
  await submit(page).click({ trial: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await page.screenshot({ path: `.local/evidence/inbound-detail-c/detail-${width}.png`, animations: 'disabled' });
  await page.screenshot({
    path: `.local/evidence/inbound-detail-c/full-${width}.png`,
    fullPage: true,
    animations: 'disabled',
  });
}

test('U06 两行合计、双宽定位只导航，同页入账刷新详情和本单审计', async ({ page }) => {
  const receipt = await twoLineReceipt(page);
  const writes: string[] = [];
  page.on('request', (req) => {
    if (req.method() === 'POST') writes.push(new URL(req.url()).pathname);
  });
  for (const width of [1440, 1280]) await checkWidth(page, receipt, width);
  const rows = page
    .getByRole('table', { name: '商品明细' })
    .getByRole('row')
    .filter({ has: page.getByRole('cell') });
  await expect(rows).toHaveCount(2);
  for (const [index, line] of receipt.lines.entries()) {
    const cells = rows.nth(index).getByRole('cell');
    await expect(cells.nth(0)).toHaveText(String(index + 1));
    await expect(cells.nth(3)).toHaveText(String(line.packages));
    await expect(cells.nth(4)).toHaveText((line.weightGrams / 1000000).toFixed(4));
    await expect(cells.nth(4)).toHaveCSS('text-align', 'right');
  }
  await expect(page.getByText('沪A12345', { exact: true })).toBeVisible();
  await expect(page.getByText(/选填/)).toHaveCount(0);
  await expect(timeline(page)).toContainText('owner');
  await expect(timeline(page)).not.toContainText('确认入库');
  await submit(page).click();
  expect(writes).toEqual([]);
  await page.getByRole('button', { name: '确认入账', exact: true }).click();
  await expect(page.getByLabel('入账状态', { exact: true })).toHaveText('已确认入账');
  await expect(timeline(page)).toContainText('确认入库');
  const emptySummary = page.getByTestId('correction-summary').getByRole('button', { name: '无更正记录' });
  await expect(emptySummary).toHaveAttribute('aria-expanded', 'false');
  await emptySummary.click();
  await expect(page.getByTestId('correction-summary')).toContainText('有效数量');
  const dateHistory = page.getByTestId('date-correction-panel').getByRole('button', { name: '业务日期', exact: true });
  await expect(dateHistory).toHaveAttribute('aria-expanded', 'false');
  await dateHistory.click();
  await expect(page.getByText('暂无日期更正记录')).toBeVisible();
  await expect(submit(page)).toHaveCount(0);
  await expect(page.locator('button.ant-btn-primary:visible')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '数量更正' })).toBeEnabled();
  expect(await timeline(page).evaluate((el) => el.nextElementSibling === null)).toBe(true);
  expect(writes).toEqual([`/api/v1/inbound/${receipt.id}/confirm`]);
});

test('U06 历史单只供查阅，打印唯一且键盘可读', async ({ page }) => {
  const db = e2eDatabase(),
    id = randomUUID();
  try {
    await db.run(
      `INSERT INTO inbound_receipts(id,receipt_no,status,posting_state,supplier_code,warehouse_code,created_by,created_at)
      VALUES (?,?,'audited','legacy','DEMO-SUPPLIER','DEMO-WH','owner','2020-01-01')`,
      [id, `U06-${id}`],
    );
    await page.goto(`/inbound/${id}`);
    await expect(page.getByText('历史单据 · 仅供查阅', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /核对并确认|更正|作废|撤销/ })).toHaveCount(0);
    await expect(page.getByRole('button', { disabled: true })).toHaveCount(1);
    const print = page.getByRole('button', { name: /^打\s*印$/ });
    await expect(print).toBeDisabled();
    await print.locator('..').focus();
    await expect(page.getByRole('tooltip')).toHaveText('待接入积木报表');
    await expect(timeline(page)).toBeVisible();
  } finally {
    await db.close();
  }
});

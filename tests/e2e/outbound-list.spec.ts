import { expect, type Locator, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';

const list = (page: Page) => page.getByTestId('outbound-list');
const rows = (page: Page) => list(page).locator('tbody tr[data-row-key]');
const summary = (page: Page) => page.getByTestId('outbound-summary');
const total = (page: Page, count: number) =>
  expect(page.getByText(`查询结果 · ${count} 条`, { exact: true })).toBeVisible();

async function shot(page: Page, name: string) {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.screenshot({ path: `.local/evidence/p8-list/${name}-${width}.png`, animations: 'disabled' });
  }
}

/** P8 H1：出库选中行与入库同一 token——8% 主色浅底 + 首格 2px 内条。 */
async function selectedPaint(row: Locator) {
  return row.evaluate((element) => {
    const ctx = document.createElement('canvas').getContext('2d')!;
    const rgba = (color: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data).join();
    };
    const style = getComputedStyle(element);
    const expected = rgba(
      `color-mix(in srgb, ${style.getPropertyValue('--wms-color-primary')} 8%, ${style.getPropertyValue('--wms-color-surface')})`,
    );
    const cells = Array.from(element.querySelectorAll('td'));
    return {
      allMatch: cells.every((cell) => rgba(getComputedStyle(cell).backgroundColor) === expected),
      stripe: getComputedStyle(cells[0]!).boxShadow,
    };
  });
}

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
});

test('出库列表：细列、左右冻结、序号 48、完整年份、页面不横滚', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/outbound?keyword=WL-CK-&pageSize=20');
  await expect(rows(page)).toHaveCount(20, { timeout: 60000 });
  const headers = await list(page)
    .locator('thead th[data-column-key]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-column-key')));
  expect(headers.slice(0, 4)).toEqual(['rowNumber', 'orderNo', 'customerName', 'createdAt']);
  for (const key of [
    'plannedPackages',
    'actualPackages',
    'remainingPackages',
    'warehouseName',
    'effectiveBusinessDate',
    'billType',
    'vehicleNo',
    'ownerName',
    'status',
  ])
    expect(headers).toContain(key);
  const first = rows(page).first();
  await expect(first.locator('td[data-export-field="createdAt"]')).toHaveText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  for (const key of ['rowNumber', 'orderNo'])
    await expect(list(page).locator(`thead th[data-column-key="${key}"]`)).toHaveCSS('position', 'sticky');
  expect(
    await list(page).locator('thead th[data-column-key="rowNumber"]').evaluate((th) => th.getBoundingClientRect().width),
  ).toBe(48);
  await expect(list(page).locator('thead th[data-column-key="status"]')).toHaveCSS('position', 'sticky');
  await expect(list(page).locator('thead th').last()).toHaveCSS('position', 'sticky');
  expect(await first.evaluate((row) => row.getBoundingClientRect().height)).toBe(44);
  const internal = await list(page).locator('.ant-table-body').evaluate((body) => ({
    scrollWidth: body.scrollWidth,
    clientWidth: body.clientWidth,
    pageOverflow: document.documentElement.scrollWidth - innerWidth,
  }));
  expect(internal.pageOverflow).toBe(0);
  expect(internal.scrollWidth).toBeGreaterThan(internal.clientWidth);
  await shot(page, 'outbound-columns');
});

test('出库状态 tabs 计数、全量 summary 与未识别入口', async ({ page }) => {
  const params = 'keyword=WL-CK-&pageSize=20';
  const api = (await (await page.request.get(`/api/v1/web/lists/outbound?${params}`)).json()).data;
  await page.goto(`/outbound?${params}`);
  await total(page, api.total);
  await expect(summary(page)).toHaveText(
    `全量：计划 ${api.summary.plannedPackages} 包 / ${(api.summary.plannedWeightGrams / 1_000_000).toFixed(4)} 吨 · 已发 ${api.summary.actualPackages} 包 / ${(api.summary.actualWeightGrams / 1_000_000).toFixed(4)} 吨 · 待发 ${api.summary.remainingPackages} 包 / ${(api.summary.remainingWeightGrams / 1_000_000).toFixed(4)} 吨`,
  );
  await expect(page.getByTestId('status-count-all')).toHaveText(String(api.total));
  for (const key of ['open', 'partially_shipped', 'confirmed', 'short_closed', 'voided', 'cancelled'])
    await expect(page.getByTestId(`status-count-${key}`)).toHaveText(String(api.statusCounts[key] ?? 0));
  const unknown = page.getByRole('button', { name: new RegExp(`^未识别 ${api.unknownStatusCount}$`) });
  await expect(unknown).toBeVisible();
  await expect(list(page).locator('.outbound-status-warning').first()).toBeVisible();
  await expect(list(page).locator('[aria-label^="未识别状态"]').first()).toBeVisible();
  await unknown.click();
  await expect(page).toHaveURL(/statusMissing=true/);
  await total(page, api.unknownStatusCount);
  await expect(unknown).toHaveAttribute('aria-pressed', 'true');
});

test('出库空状态行 warning/tooltip，且不并入未识别计数', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  const id = `P8W-${suffix}`;
  const number = `P8WNULL-${suffix}`;
  const db = e2eDatabase();
  try {
    // outbound_orders.status NOT NULL；用空字符串模拟“空状态”，验证行内 warning 且 unknownStatusCount（IS NULL）不受影响。
    await db.run(
      `INSERT INTO outbound_orders(id,order_no,customer_name,customer_code,owner_code,owner_name_snapshot,warehouse_code,vehicle_no,status,created_at)
       VALUES(?,?,'空状态客户','DEMO-CUST-1','DEMO-SUPPLIER','合成货主','DEMO-WH','空状态车牌','',UTC_TIMESTAMP(3))`,
      [id, number],
    );
  } finally {
    await db.close();
  }
  try {
    await page.goto(`/outbound?keyword=${number}`);
    await expect(rows(page)).toHaveCount(1);
    const row = rows(page).first();
    await expect(row.getByTestId('status-tag')).toHaveText('—');
    await expect(row.locator('.outbound-status-warning')).toBeVisible();
    const warning = row.locator('[aria-label^="未识别状态"]');
    await expect(warning).toBeVisible();
    await warning.hover();
    await expect(page.getByRole('tooltip')).toHaveText('状态未记录或无法识别，不能发货，请核对原始单据');
    await expect(page.getByTestId('status-count-all')).toHaveText('1');
    await expect(page.getByRole('button', { name: /^未识别 0$/ })).toBeVisible();
  } finally {
    const clean = e2eDatabase();
    try {
      await clean.run('DELETE FROM outbound_orders WHERE id=?', [id]);
    } finally {
      await clean.close();
    }
  }
});

test('出库结果条替换批量栏、零位移，双击只读预览且不发写请求', async ({ page }) => {
  await page.goto('/outbound?keyword=WL-CK-&pageSize=20');
  await expect(rows(page)).toHaveCount(20);
  const container = list(page).locator('.ant-table-container');
  const before = await container.boundingBox();
  await rows(page).first().getByRole('checkbox').check();
  await expect(page.getByText('已选 1 条', { exact: true })).toBeVisible();
  await expect(page.getByTestId('outbound-batch-actions')).toBeVisible();
  await expect(page.getByRole('button', { name: '批量导出', exact: true })).toBeVisible();
  expect(await container.boundingBox()).toMatchObject({ y: before!.y, height: before!.height });
  await expect.poll(async () => (await selectedPaint(rows(page).first())).allMatch).toBe(true);
  expect((await selectedPaint(rows(page).first())).stripe).toMatch(/2px 0px 0px 0px inset/);
  const summary = page.getByTestId('outbound-summary');
  await expect(summary).toContainText('待发');
  expect(await summary.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  expect(await summary.evaluate((node) => getComputedStyle(node).textOverflow)).not.toBe('ellipsis');
  const titleGroup = list(page).locator('.business-list-title-group').first();
  expect(await titleGroup.evaluate((node) => getComputedStyle(node).overflow)).not.toBe('hidden');
  const batchStatus = page.getByTestId('outbound-batch-actions').getByRole('status');
  expect(await batchStatus.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  await shot(page, 'outbound-selected');
  await page.getByRole('button', { name: '清空选择' }).click();
  const writes: string[] = [];
  page.on('request', (request) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) writes.push(request.url());
  });
  const url = page.url();
  const first = rows(page).first();
  const orderNo = await first.locator('td[data-export-field="orderNo"]').innerText();
  await first.locator('td[data-export-field="plannedPackages"]').dblclick();
  const drawer = page.getByTestId('outbound-preview');
  await expect(drawer).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText(orderNo.trim());
  await expect(page).toHaveURL(url);
  await expect(page.getByRole('button', { name: '去发货' })).toBeVisible();
  expect(writes).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
});

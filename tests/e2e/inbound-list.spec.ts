import { expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { shanghaiToday } from '@wms/contracts';
import { test } from './list-test';
import { e2eDatabase, inventoryCell } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';
import { actor } from '../../apps/api/tests/fixture';
import { createInbound } from '../../apps/api/src/features/inbound/create';
import { confirmInbound } from '../../apps/api/src/features/inbound/confirm';
import { verifyPaint } from './inbound-row-colors';

const prefix = `P8L-${randomUUID().slice(0, 6)}`;
const crossPrefix = `P8X-${randomUUID().slice(0, 6)}`;
const confirmed: string[] = [];

const list = (page: Page) => page.getByTestId('inbound-list');
const rows = (page: Page) => list(page).locator('tbody tr[data-row-key]');
const summary = (page: Page) => page.getByTestId('inbound-summary');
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

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
    for (let index = 0; index < 2; index += 1) {
      const cell = await inventoryCell(db);
      const receipt = await createInbound(
        db,
        {
          supplierCode: 'DEMO-SUPPLIER',
          warehouseCode: cell.warehouseCode,
          receiptNo: `${prefix}-${index + 1}`,
          vehicleNo: `沪P8L${index}`,
          lines: [{ productCode: cell.productCode, packages: 2, weightGrams: 800000 }],
        },
        randomUUID(),
        actor,
      );
      await confirmInbound(db, receipt.id, randomUUID(), actor);
      confirmed.push(receipt.id);
    }
    // 跨年同一月日：完整年份必须能区分 2025 与 2026。
    await db.run(
      `INSERT INTO inbound_receipts(id,receipt_no,status,posting_state,bill_type,owner_code,legacy_supplier_code,warehouse_code,created_by,created_at)
       VALUES (?,?,?,?,?,'DEMO-SUPPLIER','DEMO-SUPPLIER','DEMO-WH','owner',?),
              (?,?,?,?,?,'DEMO-SUPPLIER','DEMO-SUPPLIER','DEMO-WH','owner',?)`,
      [
        randomUUID(),
        `${crossPrefix}-2025`,
        'pending',
        'pending',
        'purchase',
        '2025-12-05 09:05:00',
        randomUUID(),
        `${crossPrefix}-2026`,
        'pending',
        'pending',
        'purchase',
        '2026-12-05 09:05:00',
      ],
    );
  } finally {
    await db.close();
  }
});

test('入库列表：细列、左右冻结、序号 48、完整年份 1440/1280', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/inbound?keyword=WL-RK-&pageSize=20');
  await expect(rows(page)).toHaveCount(20, { timeout: 60000 });
  const headers = await list(page)
    .locator('thead th[data-column-key]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-column-key')));
  expect(headers.slice(0, 3)).toEqual(['rowNumber', 'receiptNo', 'createdAt']);
  for (const key of [
    'packages',
    'weightGrams',
    'ownerName',
    'warehouseName',
    'vehicleNo',
    'billType',
    'products',
    'effectiveBusinessDate',
    'status',
    'postingState',
  ])
    expect(headers).toContain(key);
  const first = rows(page).first();
  await expect(first.locator('td[data-export-field="createdAt"]')).toHaveText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  await expect(first.locator('td[data-export-field="createdAt"]')).toHaveText('2026-11-02 00:00');
  // P8W-2：没有列级 cells 时只保留“本页合计”一行，不再渲染全 — 的第二行。
  await expect(list(page).locator('tfoot tr')).toHaveCount(1);
  expect(await first.evaluate((row) => row.getBoundingClientRect().height)).toBe(44);
  for (const key of ['rowNumber', 'receiptNo']) {
    await expect(list(page).locator(`thead th[data-column-key="${key}"]`)).toHaveCSS('position', 'sticky');
    expect(await list(page).locator(`thead th[data-column-key="${key}"]`).evaluate((th) => th.getBoundingClientRect().width)).toBe(
      key === 'rowNumber' ? 48 : 220,
    );
  }
  for (const key of ['status', 'postingState'])
    await expect(list(page).locator(`thead th[data-column-key="${key}"]`)).toHaveCSS('position', 'sticky');
  await expect(list(page).locator('thead th').last()).toHaveCSS('position', 'sticky');
  const internal = await list(page).locator('.ant-table-body').evaluate((body) => ({
    scrollWidth: body.scrollWidth,
    clientWidth: body.clientWidth,
    pageOverflow: document.documentElement.scrollWidth - innerWidth,
  }));
  expect(internal.pageOverflow).toBe(0);
  expect(internal.scrollWidth).toBeGreaterThan(internal.clientWidth);
  await shot(page, 'inbound-columns');
});

test('入库日期快捷：今天点击即查询；跨年日期完整显示', async ({ page }) => {
  await page.goto(`/inbound?keyword=${prefix}`);
  await expect(rows(page)).toHaveCount(2);
  await page.locator('.document-toolbar-range').click();
  const presets = page.locator('.ant-picker-dropdown:visible .ant-picker-presets li');
  // antd 预设面板在弹层挂载后才渲染；先等 4 个预设就绪，避免读取早于渲染的竞态。
  await expect(presets).toHaveCount(4);
  expect((await presets.allTextContents()).map((label) => label.trim())).toEqual(['今天', '昨天', '本周', '本月']);
  await presets.filter({ hasText: '今天' }).click();
  const today = shanghaiToday();
  await expect(page).toHaveURL(new RegExp(`from=${today}T00`));
  await expect(page).toHaveURL(new RegExp(`to=${today}T23`));
  await page.goto(`/inbound?keyword=${crossPrefix}&sortBy=createdAt&direction=asc`);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first().locator('td[data-export-field="createdAt"]')).toHaveText('2025-12-05 17:05');
  await expect(rows(page).nth(1).locator('td[data-export-field="createdAt"]')).toHaveText('2026-12-05 17:05');
});

test('入库状态 tabs 计数与全量 summary 与接口同源', async ({ page }) => {
  const params = 'keyword=WL-RK-&pageSize=20';
  const api = (await (await page.request.get(`/api/v1/web/lists/inbound?${params}`)).json()).data;
  await page.goto(`/inbound?${params}`);
  await total(page, api.total);
  await expect(summary(page)).toHaveText(
    `全量 ${api.summary.packages} 包 · ${(api.summary.weightGrams / 1_000_000).toFixed(4)} 吨`,
  );
  await expect(page.getByTestId('status-count-all')).toHaveText(String(api.total));
  for (const [key, value] of Object.entries(api.statusCounts as Record<string, number>)) {
    if (!['pending', 'confirmed', 'voided', 'cancelled'].includes(key)) continue;
    await expect(page.getByTestId(`status-count-${key}`)).toHaveText(String(value));
  }
  await page.getByRole('tab').filter({ hasText: '待确认入账' }).click();
  await expect(page).toHaveURL(/quickStatus=pending/);
  await total(page, api.statusCounts.pending);
  await expect(page.getByTestId('status-count-all')).toHaveText(String(api.total));
});

test('入库“全部”计数跟随当前非状态条件（tab 选中后改单号）', async ({ page }) => {
  const params = 'keyword=WL-RK-&pageSize=20';
  const api = (await (await page.request.get(`/api/v1/web/lists/inbound?${params}`)).json()).data;
  await page.goto(`/inbound?${params}`);
  await expect(page.getByTestId('status-count-all')).toHaveText(String(api.total));
  await page.getByRole('tab').filter({ hasText: '待确认入账' }).click();
  await expect(page).toHaveURL(/quickStatus=pending/);
  await expect(page.getByTestId('status-count-all')).toHaveText(String(api.total));
  // 改单号后，全部=当前非状态条件（documentNo=本批 fixture）的 total=2；不得沿用旧 240。
  await page.getByRole('searchbox').fill(prefix);
  await page.getByRole('searchbox').press('Enter');
  await expect(page).toHaveURL(new RegExp(`documentNo=${prefix}`));
  await expect(page).toHaveURL(/quickStatus=pending/);
  await expect(page.getByText('查询结果 · 0 条', { exact: true })).toBeVisible();
  await expect(page.getByTestId('status-count-all')).toHaveText('2');
});

test('入库自定义日期 Enter 与失焦提交', async ({ page }) => {
  await page.goto('/inbound?keyword=WL-RK-');
  const range = page.locator('.document-toolbar-range');
  await range.click();
  const inputs = range.locator('input');
  await inputs.nth(0).fill('2026-11-01');
  await inputs.nth(0).press('Enter');
  await expect(page).toHaveURL(/from=2026-11-01T00/);
  await range.click();
  await inputs.nth(1).fill('2026-11-30');
  await page.getByRole('searchbox').click();
  await expect(page).toHaveURL(/to=2026-11-30T23/);
});

test('入库结果条替换批量栏：零位移、浅底、单次批量预览', async ({ page }) => {
  await page.goto(`/inbound?keyword=${prefix}&pageSize=20`);
  await expect(rows(page)).toHaveCount(2);
  const container = list(page).locator('.ant-table-container');
  const before = await container.boundingBox();
  await rows(page).first().getByRole('checkbox').check();
  await rows(page).nth(1).getByRole('checkbox').check();
  await expect(page.getByText('已选 2 条', { exact: true })).toBeVisible();
  await expect(page.getByTestId('inbound-batch-actions')).toBeVisible();
  await expect(page.getByRole('button', { name: '批量导出', exact: true })).toBeVisible();
  expect(await container.boundingBox()).toMatchObject({ y: before!.y, height: before!.height });
  const selectedColor = await rows(page).first().locator('td[data-export-field="packages"]').evaluate(
    (cell) => getComputedStyle(cell).backgroundColor,
  );
  expect(selectedColor).not.toBe('rgba(0, 0, 0, 0)');
  await verifyPaint(rows(page).first(), 8);
  await expect(page.getByTestId('inbound-summary')).toHaveText(/全量 .* 包 · .* 吨/);
  expect(
    await page.getByTestId('inbound-summary').evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
  ).toBe(true);
  await shot(page, 'inbound-selected');
  const previews: string[] = [];
  const single: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/web/lifecycle/batch-preview')) previews.push(request.url());
    if (/\/api\/v1\/inbound\/[^/]+\/lifecycle$/.test(request.url())) single.push(request.url());
  });
  await page.getByRole('button', { name: '批量撤销', exact: true }).click();
  const modal = page.getByRole('dialog');
  await expect(modal.locator('.ant-table').first()).toBeVisible();
  await expect(modal.getByTestId('inbound-batch-preview')).toContainText(`${prefix}-1`);
  await expect(modal.getByTestId('inbound-batch-preview')).toContainText(`${prefix}-2`);
  await expect(modal).toContainText('可撤销');
  await expect
    .poll(
      async () =>
        (await page.locator('.ant-modal').filter({ hasText: '确认批量撤销' }).boundingBox())?.width ?? 0,
    )
    .toBeGreaterThanOrEqual(720);
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await expect
      .poll(
        async () =>
          (await page.locator('.ant-modal').filter({ hasText: '确认批量撤销' }).boundingBox())?.width ?? 0,
      )
      .toBeGreaterThanOrEqual(720);
    await page.screenshot({
      path: `.local/evidence/p8-list/inbound-batch-modal-${width}.png`,
      animations: 'disabled',
    });
  }
  expect(previews).toHaveLength(1);
  expect(single).toHaveLength(0);
  await modal.getByRole('button', { name: /取\s*消/ }).click();
  await page.getByRole('button', { name: '清空选择' }).click();
  await expect(page.getByText('查询结果 · 2 条', { exact: true })).toBeVisible();
});

test('入库条件 chips 与清空全部', async ({ page }) => {
  await page.goto('/inbound?keyword=WL-RK-&billType=purchase');
  const chips = page.getByRole('group', { name: '已用筛选条件' });
  await expect(chips).toBeVisible();
  await expect(chips.locator('.business-filter-chip')).toHaveCount(2);
  // UIC-3：旧 keyword 条件仍是旧 URL 兼容，chip 两页统一显示「单号 / 柜号」，但 UI 无对应输入框。
  await expect(chips).toContainText('单号 / 柜号：WL-RK-');
  await expect(chips.getByText('已应用条件', { exact: true })).toBeVisible();
  await chips.getByRole('button', { name: '清空全部' }).click();
  await expect(page.getByRole('group', { name: '已用筛选条件' })).toHaveCount(0);
  const search = new URL(page.url()).searchParams;
  expect(search.has('keyword')).toBe(false);
  expect(search.has('billType')).toBe(false);
  await expect(page.getByRole('searchbox')).toHaveValue('');
});

test('入库空、错、加载与 tabs 保留', async ({ page }) => {
  await page.goto(`/inbound?keyword=${prefix}-NO-MATCH`);
  await expect(page.getByText('暂无匹配单据')).toBeVisible();
  await expect(page.getByRole('tab').filter({ hasText: '全部' })).toBeVisible();
  await expect(page.getByTestId('status-count-all')).toHaveText('0');
  const loading = Promise.withResolvers<void>();
  await page.route('**/api/v1/web/lists/inbound?**', async (route) => {
    await loading.promise;
    await route.abort();
  });
  await page.goto(`/inbound?keyword=${prefix}`);
  await expect(page.getByTestId('list-skeleton')).toBeVisible();
  loading.resolve();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: '重试' })).toBeVisible();
});

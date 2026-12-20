import { E2E_API_ORIGIN } from '../../scripts/e2e-endpoints';
import { masterOption } from './master-search-helpers';
import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { e2eDatabase } from './inventory-helpers';
import { ownerServiceLogin, signInAs } from './session';

// 这些用例验证出库业务，不验证登录本身：用服务级会话注入，避免占用 HTTP 登录限流额度。
test.beforeEach(async ({ page }) => {
  await signInAs(page, 'owner');
});

async function openOutbound(page: Page): Promise<void> {
  await page.goto('/outbound');
  await expect(page.getByRole('heading', { name: '出库列表', exact: true })).toBeVisible();
}
async function freezeViaPda(api: APIRequestContext): Promise<void> {
  const base = `${E2E_API_ORIGIN}/api/v1`;
  const session = await ownerServiceLogin('pda');
  const headers = { Authorization: `Bearer ${session.token}` };
  for (const [barcode, weightGrams] of [
    ['DEMO-032-11', 302500],
    ['DEMO-032-12', 297500],
  ]) {
    const scan = await api.post(`${base}/scan/plans/DEMO-001/facts`, {
      headers,
      data: {
        id: randomUUID(),
        barcode,
        weightGrams,
        catalogVersion: 1,
        weightSource: 'catalog',
        deviceId: 'e2e-pda',
        scannedAt: new Date().toISOString(),
        planVersion: 1,
      },
    });
    expect(scan.ok()).toBeTruthy();
  }
  const plan = (await (await api.get(`${base}/scan/plans/DEMO-001`, { headers })).json()).data;
  const freeze = await api.post(`${base}/scan/plans/DEMO-001/submit`, {
    headers: { ...headers, 'Idempotency-Key': randomUUID() },
    data: { revision: plan.revision, digest: plan.digest },
  });
  expect(freeze.ok()).toBeTruthy();
}
test('Web 详情核对与一次出库确认', async ({ page, request }) => {
  const db = e2eDatabase();
  let before = 0;
  try {
    before = Number(
      (await db.get("SELECT weight_tonnes FROM stock_aggregate WHERE warehouse_code='DEMO-WH' AND product_code='ACR-032'"))
        ?.weight_tonnes,
    );
  } finally {
    await db.close();
  }
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await freezeViaPda(request);
  await openOutbound(page);
  const orderNo = 'DEMO-OUT-20261107-001';
  const search = page.getByRole('searchbox', { name: '搜索出库单号' });
  await search.fill(orderNo);
  const [filtered] = await Promise.all([
    page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === 'GET' &&
        url.pathname === '/api/v1/web/lists/outbound' &&
        url.searchParams.get('documentNo') === orderNo
      );
    }),
    search.press('Enter'),
  ]);
  expect(filtered.status()).toBe(200);
  const result = page.getByTestId('outbound-list').getByRole('link', { name: orderNo, exact: true });
  await expect(result).toBeVisible();
  await page.screenshot({ path: '.local/evidence/web-list-1440.png', fullPage: true });
  await result.click();
  await expect(page.getByRole('heading', { name: orderNo, exact: true })).toBeVisible();
  await page.locator('.object-information summary').click();
  await expect(page.getByText('0.3025', { exact: true })).toBeVisible();
  await expect(page.getByText('0.2975', { exact: true })).toBeVisible();
  await page.screenshot({ path: '.local/evidence/web-detail-1440.png', fullPage: true });
  await page.getByRole('button', { name: '开始本次发货', exact: true }).click();
  await page.getByRole('button', { name: '确认本次发货' }).click();
  await page.getByRole('button', { name: '确认发货', exact: true }).click();
  await expect(page.getByText('已出库', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: '开始本次发货', exact: true })).toHaveCount(0);
  const side = page.locator('aside.ant-layout-sider');
  const stockQuery = side.getByRole('link', { name: '库存查询', exact: true });
  if (!(await stockQuery.isVisible().catch(() => false))) {
    await side.getByRole('menuitem', { name: '库存', exact: true }).click();
  }
  await stockQuery.click();
  await expect(page.getByTestId('source-stock')).toHaveAttribute('data-source', 'inventory');
  await page.goto('/stock/query?product=ACR-032');
  await expect(
    page
      .getByTestId('stock-list')
      .locator('tbody tr[data-row-key]')
      .getByRole('cell', { name: (before - 0.6).toFixed(4), exact: true }),
  ).toBeVisible();
  const auditLink = side.getByRole('link', { name: '操作记录', exact: true });
  if (!(await auditLink.isVisible().catch(() => false))) {
    await side.getByRole('menuitem', { name: '系统管理', exact: true }).click();
  }
  await auditLink.click();
  await expect(page.getByTestId('audit-list').getByText('确认出库', { exact: true }).first()).toBeVisible();
  const journal = e2eDatabase();
  try {
    const entries = await journal.all(
      'SELECT packages_delta, tonnes_delta FROM stock_journal WHERE order_id=? AND warehouse_code=? AND product_code=?',
      ['DEMO-001', 'DEMO-WH', 'ACR-032'],
    );
    expect(entries).toEqual([{ packages_delta: -2, tonnes_delta: '-0.6000' }]);
  } finally {
    await journal.close();
  }
  expect(errors).toEqual([]);
});
test('1280 布局、空态和退出登录', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openOutbound(page);
  await page.screenshot({ path: '.local/evidence/web-list-1280.png', fullPage: true });
  await page.getByRole('searchbox', { name: '搜索出库单号' }).fill('NO-MATCH');
  await page.getByRole('searchbox', { name: '搜索出库单号' }).press('Enter');
  await expect(page.getByText('没有符合条件的记录，可调整筛选条件或重置后重试')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  await page.locator('.ant-pro-layout-header button[aria-haspopup="menu"]').click();
  await page.getByRole('menuitem', { name: '退出登录' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '退出登录' }).click();
  await expect(page.getByRole('button', { name: /登\s*录/ })).toBeVisible();
});

test('Web 可登记独立包数与总吨数的入库单并维护基础资料', async ({ page }) => {
  await page.goto('/inbound/new');
  await expect(page.getByRole('heading', { name: '登记入库' })).toBeVisible();
  await expect(page.getByText(/^预计单号 RK-\d{8}-\d+（未占用）$/)).toBeVisible();
  await page.getByLabel('货主').fill('DEMO-SUPPLIER');
  await masterOption(page, '合成货主').click();
  await page.getByLabel('仓库').fill('DEMO-WH');
  await masterOption(page, '合成仓库', 'DEMO-WH').click();
  await page.getByLabel('商品', { exact: true }).fill('ACR-032');
  await page.locator('.ant-select-item-option').filter({ hasText: 'ACR-032' }).click();
  await page.getByLabel('包数').fill('2');
  await page.getByLabel('本次总重量（吨）').fill('0.7150');
  await page.getByRole('button', { name: '创建待确认入库单' }).click();
  await expect(page.getByRole('heading', { name: /^RK-\d{8}-\d+$/ })).toBeVisible();
  await expect(page.locator('.ant-table-tbody').getByRole('cell', { name: '0.7150', exact: true })).toBeVisible();
  await page.screenshot({ path: '.local/evidence/inbound-detail-1440.png', fullPage: true });

  await page.goto('/master-data');
  await page.getByRole('tab', { name: '客户' }).click();
  await page.getByRole('button', { name: '新增基础资料' }).click();
  await expect(page.getByRole('dialog').getByText('编码由系统生成')).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('textbox', { name: '编码', exact: true })).toHaveCount(0);
  await page.getByRole('dialog').getByLabel('名称', { exact: true }).fill('浏览器验收客户');
  await page.getByRole('button', { name: /保\s*存/ }).click();
  await expect(page.getByText('浏览器验收客户', { exact: true })).toBeVisible();
  await page.screenshot({ path: '.local/evidence/master-data-1440.png', fullPage: true });
});

test('Web 可新建并编辑尚未扫码的出库计划', async ({ page }) => {
  await page.goto('/outbound/new');
  await expect(page.getByRole('heading', { name: '新建出库计划' })).toBeVisible();
  await expect(page.getByText('创建成功后自动生成 CK 单号')).toBeVisible();
  // P1-3 (Q21): 货主必选且不预选默认货主，先选货主再选客户。
  await expect(page.getByLabel('货主', { exact: true })).toHaveValue('');
  await page.getByLabel('货主', { exact: true }).fill('DEMO-SUPPLIER');
  await masterOption(page, '合成货主').click();
  await page.getByLabel('客户').fill('DEMO-CUST-1');
  await masterOption(page, '合成客户 1', 'DEMO-CUST-1').click();
  await page.getByLabel('仓库').fill('DEMO-WH');
  await masterOption(page, '合成仓库', 'DEMO-WH').click();
  await page.getByLabel('车号').fill('E2E-VEHICLE');
  await page.getByLabel('商品').fill('ACR-032');
  await page.locator('.ant-select-item-option').filter({ hasText: 'ACR-032' }).click();
  await page.getByLabel('计划包数').fill('1');
  await page.getByLabel('计划吨数').fill('0.3025');
  await page.getByRole('button', { name: '创建出库计划' }).click();
  await expect(page.getByRole('heading', { name: /^CK-\d{8}-\d+$/ })).toBeVisible();
  const orderNo = await page.getByRole('heading', { name: /^CK-\d{8}-\d+$/ }).innerText();
  await page.getByRole('link', { name: '编辑计划' }).click();
  await page.getByLabel('车号').fill('E2E-VEHICLE-UPDATED');
  await page.getByRole('button', { name: '保存修改' }).click();
  await expect(page.getByText('E2E-VEHICLE-UPDATED', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: orderNo, exact: true })).toBeVisible();
  await page.screenshot({ path: '.local/evidence/outbound-plan-1440.png', fullPage: true });
});

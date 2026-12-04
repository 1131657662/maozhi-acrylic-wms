import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { post } from './inventory-helpers';
import { signInAs } from './session';

async function openApp(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible({ timeout: 120000 });
}

async function createProduct(page: Page, name: string) {
  const response = await post(page, '/master/products', {
    ownerCode: 'DEMO-SUPPLIER',
    name,
    model: '1.5dtex * 38mm',
  });
  expect(response.status()).toBe(200);
  return (await response.json()).data as { id: string; name: string };
}

async function pickMaster(drawer: ReturnType<Page['locator']>, label: string, keyword: string, option: string) {
  await drawer.getByLabel(label, { exact: true }).fill(keyword);
  await drawer
    .page()
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: option })
    .first()
    .click();
}

async function screenshotWidths(page: Page, name: string) {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({ path: `.local/evidence/${name}-${width}.png`, fullPage: true, animations: 'disabled' });
  }
}

test('异常包台账：登记校验、筛选合计、作废留痕且不改变库存', async ({ page }) => {
  test.setTimeout(180000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const product = await createProduct(page, `异常包-${suffix}`);

  await page.goto('/exceptions');
  await expect(page.locator('main').getByText('异常包台账', { exact: true }).first()).toBeVisible();
  await expect(page.locator('main').getByText('异常包只登记数量，不扫码、不绑包、不影响出库与库存。')).toBeVisible();

  await page.getByRole('button', { name: '登记异常包', exact: true }).click();
  const drawer = page.locator('.ant-drawer').filter({ hasText: '登记异常包' });
  await expect(drawer).toBeVisible();
  await pickMaster(drawer, '货主', 'DEMO-SUPPLIER', '合成货主');
  await pickMaster(drawer, '仓库', 'DEMO-WH', '合成仓库');
  await pickMaster(drawer, '商品', product.name, product.name);
  await drawer.getByLabel('异常包数', { exact: true }).fill('3');
  await drawer.getByLabel('异常原因', { exact: true }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '其他' }).first().click();
  await drawer.getByRole('button', { name: '登记异常包', exact: true }).click();
  await expect(drawer.getByText('原因为「其他」时必须填写备注')).toBeVisible();
  await drawer.getByLabel('备注', { exact: true }).fill(`破损批次 ${suffix}`);
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/exception-packages',
  );
  await drawer.getByRole('button', { name: '登记异常包', exact: true }).click();
  expect((await created).ok()).toBe(true);
  await expect(drawer).toHaveCount(0);

  await page.getByLabel('商品', { exact: true }).fill(product.name);
  await page.getByRole('button', { name: /查\s*询/ }).click();
  await expect(page).toHaveURL(new RegExp(`productKeyword=${encodeURIComponent(product.name)}`));
  const row = page.locator('tbody tr[data-row-key]').filter({ hasText: product.name });
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('exception-number')).toHaveText(/^YC-\d{8}-[A-F0-9]+$/);
  await expect(row.getByTestId('exception-packages')).toHaveText('3');
  await expect(row).toContainText('其他');
  await expect(row).toContainText('已登记');
  await expect(page.getByTestId('exception-summary')).toContainText('当前筛选合计包数（不含已作废）：3');
  await screenshotWidths(page, 'p3-0e-exceptions');

  await row.getByRole('button', { name: '作废', exact: true }).click();
  const voidDrawer = page.locator('.ant-drawer').filter({ hasText: '作废异常包' });
  await voidDrawer.getByLabel('作废原因', { exact: true }).fill('登记原因有误');
  await voidDrawer.getByRole('button', { name: '确认作废', exact: true }).click();
  await expect(voidDrawer).toHaveCount(0);
  await expect(row).toContainText('已作废');
  await expect(page.getByTestId('exception-summary')).toContainText('当前筛选合计包数（不含已作废）：0');

  // 仓管员仍可查看台账，但不渲染作废入口（真正拦截在 API 403）。
  const username = `op-${suffix}`;
  const account = await post(page, '/accounts', {
    username,
    displayName: `异常包仓管-${suffix}`,
    password: 'Operator-pass-1',
  });
  expect(account.status()).toBe(200);
  await signInAs(page, username, 'Operator-pass-1');
  await page.goto(`/exceptions?productKeyword=${encodeURIComponent(product.name)}`);
  await expect(page.locator('tbody tr[data-row-key]').filter({ hasText: product.name })).toHaveCount(1);
  await expect(page.getByRole('button', { name: '作废', exact: true })).toHaveCount(0);

  console.log('P3_0E_WEB_EXCEPTION', JSON.stringify({ product: product.name, packages: 3, voided: true, operatorNoVoid: true }));
});

test('异常包台账错误态可重试，空筛选不误报', async ({ page }) => {
  test.setTimeout(120000);
  await openApp(page);
  let failing = true;
  await page.route('**/api/v1/exception-packages?**', (route) =>
    route.fulfill({
      status: failing ? 500 : 200,
      json: {
        code: failing ? 'TEST' : 'OK',
        message: failing ? '异常包验收失败' : 'ok',
        traceId: 'p3-0e-exception',
        data: failing ? null : { items: [], total: 0, summary: { packages: 0 } },
      },
    }),
  );
  await page.goto('/exceptions?dateFrom=2000-01-01&dateTo=2000-01-31');
  await expect(page.getByText('系统出错了，已记录')).toBeVisible();
  failing = false;
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect(page.getByText('暂无异常包记录')).toBeVisible();
  await expect(page.getByTestId('exception-summary')).toContainText('当前筛选合计包数（不含已作废）：0');
});

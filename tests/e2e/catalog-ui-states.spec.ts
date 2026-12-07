import { test, expect, loginCatalog, uploadFile, publishFile, CATALOG_OWNER_CODE } from './catalog-helpers';

test('catalog-section-order：目录区块按规格顺序显示', async ({ page }) => {
  await loginCatalog(page);
  const sections = [
    page.getByTestId('catalog-section-overview'),
    page.getByTestId('catalog-section-upload'),
    page.getByTestId('catalog-section-history'),
    page.getByTestId('catalog-section-handoff'),
  ];
  for (const section of sections) await expect(section).toBeVisible();
  const tops = await Promise.all(
    sections.map((section) => section.evaluate((element) => element.getBoundingClientRect().top)),
  );
  expect(tops[0]).toBeLessThan(tops[1]!);
  expect(tops[1]).toBeLessThan(tops[2]!);
  expect(tops[2]).toBeLessThan(tops[3]!);
});

test('catalog-candidate-recovery：刷新后从版本历史恢复候选并发布', async ({ page }) => {
  await loginCatalog(page);
  await uploadFile(page, '恢复规格 RESUME-A 301');
  await expect(page.getByText('v1 待发布', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: '版本历史', exact: true }).click();
  await page.getByRole('button', { name: '继续核对 v1' }).click();
  await expect(page.getByRole('button', { name: '发布整版', exact: true })).toBeVisible();
  await publishFile(page);
  await expect(page.getByText('整版发布成功，已有扫码记录未改变')).toBeVisible();
});

test('catalog-four-states：错误可重试、无权限可理解、零条版显示空态', async ({ page }) => {
  await loginCatalog(page);
  await page.route(/\/api\/v1\/catalog(\?|$)/, (route) =>
    route.fulfill({
      status: 500,
      json: { code: 'INTERNAL_ERROR', message: '目录状态暂时不可用', data: null, traceId: 'e2e-retry' },
    }),
  );
  await page.getByRole('button', { name: '刷新状态', exact: true }).click();
  await expect(page.getByRole('button', { name: '重试目录状态' })).toBeVisible();
  await page.unroute(/\/api\/v1\/catalog(\?|$)/);
  await page.getByRole('button', { name: '重试目录状态' }).click();
  await expect(page.getByRole('button', { name: '重试目录状态' })).toBeHidden();
  await uploadFile(page, '');
  await publishFile(page);
  await expect(page.getByText('当前目录无有效条码；已有扫码记录仍可结束扫码并确认出库')).toBeVisible();
  await page.route(/\/api\/v1\/catalog(\?|$)/, (route) =>
    route.fulfill({
      status: 403,
      json: { code: 'CLIENT_NOT_ALLOWED', message: '无权限', data: null, traceId: 'e2e-denied' },
    }),
  );
  await page.getByRole('button', { name: '刷新状态', exact: true }).click();
  await expect(page.getByText('请在网页端登录后管理条码目录')).toBeVisible();
});

test('F07 匿名直达目录走统一登录门禁并回原页', async ({ page, context }) => {
  await context.clearCookies();
  await page.goto('/catalog');
  await expect(page).toHaveURL(/\/user\/login\?redirect=%2Fcatalog$/);
  await expect(page.getByRole('button', { name: '重试目录状态' })).toHaveCount(0);
  await page.getByLabel('用户名', { exact: true }).fill('owner');
  await page.getByLabel('密码', { exact: true }).fill('e2e-only-password');
  await page.getByRole('button', { name: /登\s*录/ }).click();
  await expect(page).toHaveURL('/catalog');
  await expect(page.getByTestId('catalog-owner-picker')).toBeVisible();
  await expect(page.getByText('请选择货主', { exact: false })).toBeVisible();
});

test('F07 会话过期重新登录回目录', async ({ page, context }) => {
  await loginCatalog(page);
  await context.clearCookies();
  await page.getByRole('button', { name: '刷新状态', exact: true }).click();
  await expect(page).toHaveURL(/\/user\/login\?redirect=%2Fcatalog/);
  await page.getByLabel('用户名', { exact: true }).fill('owner');
  await page.getByLabel('密码', { exact: true }).fill('e2e-only-password');
  await page.getByRole('button', { name: /登\s*录/ }).click();
  await expect(page).toHaveURL(`/catalog?owner=${CATALOG_OWNER_CODE}`);
  await expect(page.getByTestId('catalog-section-overview')).toBeVisible();
});

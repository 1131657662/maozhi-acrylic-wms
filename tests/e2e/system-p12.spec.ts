import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { screenshotWidths } from './inventory-helpers';
import { signInAs } from './session';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';

const operatorPassword = 'Operator-p12-password';

const side = (page: Page) => page.locator('aside.ant-layout-sider');

/** Umi dev 首次访问要现编译 MFSU；先等壳出现，避免把 Bundling 当页面失败。 */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(side(page)).toBeVisible({ timeout: 120000 });
}

/** P12-2：管理员三个系统管理入口与账号管理独立页。 */
test('P12-2 系统管理三入口：操作记录 / 账号管理 / 系统维护', async ({ page }) => {
  test.setTimeout(180000);
  await open(page, '/inbound');
  await side(page).getByRole('menuitem', { name: '系统管理', exact: true }).click();
  await expect(side(page).getByRole('link', { name: '操作记录', exact: true })).toBeVisible();
  await expect(side(page).getByRole('link', { name: '账号管理', exact: true })).toBeVisible();
  await expect(side(page).getByRole('link', { name: '系统维护', exact: true })).toBeVisible();

  await page.getByRole('link', { name: '账号管理', exact: true }).click();
  await expect(page).toHaveURL('/system/accounts');
  await expect(page.getByRole('heading', { name: '账号管理', exact: true })).toBeVisible();
  await expect(page.getByTestId('system-accounts-page')).toBeVisible();
  await expect(page.getByTestId('account-table')).toBeVisible();
  await expect(page.getByTestId('account-stats')).toContainText('已绑定小程序');
  await screenshotWidths(page, 'p12-system/accounts');

  await open(page, '/maintenance');
  await expect(page.getByRole('heading', { name: '系统维护', exact: true })).toBeVisible();
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(4);
  await expect(page.getByRole('tab', { name: '健康', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('maintenance-health-overall')).toContainText(/系统(运行正常|需要关注|存在故障)/);
  await expect(page.getByText('未接入', { exact: true }).first()).toBeVisible();
});

/** P12-3：4 tab 写 URL、默认健康、旧 tab 重定向、高级危险区默认折叠。 */
test('P12-3 系统维护 4 tabs 深链、默认健康与高级危险区', async ({ page }) => {
  test.setTimeout(180000);
  await open(page, '/maintenance?tab=health');
  await expect(page.getByRole('tab', { name: '健康', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('maintenance-health-database')).toBeVisible();

  await page.getByRole('tab', { name: '备份与恢复', exact: true }).click();
  await expect(page).toHaveURL('/maintenance?tab=backup');
  await expect(page.getByRole('button', { name: '立即备份', exact: true })).toBeVisible();

  await open(page, '/maintenance?tab=period');
  await expect(page.getByTestId('period-table')).toBeVisible();

  await open(page, '/maintenance?tab=advanced');
  await expect(page.getByTestId('maintenance-advanced')).toBeVisible();
  await expect(page.getByText('高级操作，仅管理员', { exact: false })).toBeVisible();
  await expect(page.getByTestId('switch-cells')).toHaveCount(0);
  await page.getByText('库存切换', { exact: true }).click();
  await expect(page.getByTestId('switch-cells')).toBeVisible({ timeout: 120000 });

  await open(page, '/maintenance?tab=accounts');
  await expect(page).toHaveURL('/system/accounts');
  await expect(page.getByRole('heading', { name: '账号管理', exact: true })).toBeVisible();

  await open(page, '/maintenance?tab=bucket-switch');
  await expect(page).toHaveURL('/maintenance?tab=advanced');
  await expect(page.getByRole('tab', { name: '高级', exact: true })).toHaveAttribute('aria-selected', 'true');

  await open(page, '/maintenance?tab=unknown');
  await expect(page).toHaveURL('/maintenance');
  await expect(page.getByRole('tab', { name: '健康', exact: true })).toHaveAttribute('aria-selected', 'true');
  await screenshotWidths(page, 'p12-system/maintenance-health');
});

/** P12-2：仓管员只保留操作记录，直达账号管理/系统维护显示中文 403 且不发数据请求。 */
test('P12-2 operator 只保留操作记录，账号管理与系统维护不渲染', async ({ page }) => {
  test.setTimeout(180000);
  await open(page, '/inbound');
  const username = `e2e-op-${randomUUID().slice(0, 8)}`;
  const created = await page.request.post('/api/v1/accounts', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { username, displayName: 'P12 合成仓管员', password: operatorPassword, role: 'operator' },
  });
  expect(created.status()).toBe(200);
  await page.context().clearCookies();
  await signInAs(page, username, operatorPassword);

  await open(page, '/inbound');
  await side(page).getByRole('menuitem', { name: '系统管理', exact: true }).click();
  await expect(side(page).getByRole('link', { name: '操作记录', exact: true })).toBeVisible();
  await expect(side(page).getByRole('link', { name: '账号管理', exact: true })).toHaveCount(0);
  await expect(side(page).getByRole('link', { name: '系统维护', exact: true })).toHaveCount(0);

  const accountRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/accounts')) accountRequests.push(request.url());
  });
  await open(page, '/system/accounts');
  await expect(page.getByText('只有管理员可以管理账号', { exact: true })).toBeVisible();
  await expect(page.getByTestId('account-table')).toHaveCount(0);
  expect(accountRequests).toHaveLength(0);

  const maintenanceRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/maintenance/')) maintenanceRequests.push(request.url());
  });
  await open(page, '/maintenance');
  await expect(page.getByText('只有管理员可以进入系统维护', { exact: true })).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  expect(maintenanceRequests).toHaveLength(0);
  await screenshotWidths(page, 'p12-system/operator-forbidden');
});

import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { test } from './list-test';
import { signInAs } from './session';

const side = (page: Page) => page.locator('aside.ant-layout-sider');
const BILLING_PAGES = [
  { path: '/billing/settlement', root: 'billing-settlement-page', title: '费用结算', shot: 'settlement' },
  { path: '/billing/fees', root: 'billing-fees-page', title: '附加费用', shot: 'fees' },
  { path: '/billing/invoices', root: 'billing-invoices-page', title: '费用单据', shot: 'invoices' },
  { path: '/billing/settings', root: 'billing-settings-page', title: '计费设置', shot: 'settings' },
] as const;

async function expectNoPageOverflow(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}

async function pickFirstActiveOwner(page: Page): Promise<void> {
  await page.getByTestId('settings-owner-select').locator('.ant-select').click();
  const option = page.locator('.ant-select-dropdown:visible .ant-select-item-option').first();
  await expect(option).toBeVisible({ timeout: 60_000 });
  await option.click();
}

test('BILL-WEB 四入口：独立「费用管理」侧栏组 4 项、标题/面包屑与路由可达', async ({ page }) => {
  await page.goto('/billing/settlement');
  await expect(page.getByTestId('billing-settlement-page')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('heading', { name: '费用结算', exact: true })).toBeVisible();
  const group = side(page).getByRole('menuitem', { name: '费用管理', exact: true });
  await expect(group).toBeVisible();
  for (const item of ['费用结算', '附加费用', '费用单据', '计费设置']) {
    await expect(side(page).getByRole('link', { name: item, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('navigation', { name: '面包屑' })).toContainText('费用管理');
  await expect(side(page).getByRole('link', { name: '费用结算', exact: true }).locator('.sidebar-item-icon')).toHaveCount(1);
  for (const item of BILLING_PAGES) {
    await page.goto(item.path);
    await expect(page.getByTestId(item.root)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('heading', { name: item.title, exact: true })).toBeVisible();
  }
});

test('BILL-WEB 1440×960 / 1280×800：四页无整页横滚并留存视觉证据', async ({ page }) => {
  test.setTimeout(120_000);
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const item of BILLING_PAGES) {
      await page.goto(item.path);
      await expect(page.getByTestId(item.root)).toBeVisible({ timeout: 60_000 });
      await expectNoPageOverflow(page);
      await page.screenshot({
        path: `.local/evidence/billing-visual/billing-${item.shot}-${width}.png`,
        animations: 'disabled',
      });
    }
  }
});

test('BILL-WEB 附加费用登记抽屉与费用单据无额外主操作', async ({ page }) => {
  await page.goto('/billing/fees');
  await expect(page.getByTestId('billing-fees-page')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('fee-status-tabs')).toBeVisible();
  for (const tab of ['全部', '待定价', '待入账', '已转下期', '已入账']) {
    await expect(page.getByTestId('fee-status-tabs').getByRole('tab', { name: new RegExp(`^${tab}`) })).toBeVisible();
  }
  const create = page.getByTestId('fee-create');
  await expect(create).toBeEnabled();
  await create.click();
  await expect(page.locator('.ant-drawer-title')).toContainText('记一笔费用');
  const drawer = page.getByRole('dialog').filter({ hasText: '记一笔费用' });
  await expect(drawer.getByText('归属与发生')).toBeVisible();
  await expect(drawer.getByText('事项', { exact: true })).toBeVisible();
  await expect(drawer.getByText('金额', { exact: true })).toBeVisible();
  await expect(drawer.getByText('说明', { exact: true })).toBeVisible();
  await page.screenshot({ path: '.local/evidence/billing-visual/billing-fees-drawer-1440.png', animations: 'disabled' });
  // Ant Design 会在两个中文字符按钮文案间插入空格，按可见可访问名称匹配「取 消」。
  await drawer.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(page.locator('.ant-drawer-open')).toHaveCount(0);

  await page.goto('/billing/invoices');
  await expect(page.getByTestId('billing-invoices-page')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('billing-invoices-page').locator('.ant-btn-primary')).toHaveCount(0);
  await expect(page.getByTestId('invoice-filters')).toBeVisible();
});

test('BILL-WEB 计费设置：未选货主不可保存、选货主后七区块可达、开账基线区块可见', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/billing/settings');
  await expect(page.getByTestId('billing-settings-page')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('settings-save')).toBeDisabled();
  await pickFirstActiveOwner(page);
  const settingsNav = page.getByRole('navigation', { name: '设置项' });
  for (const section of ['仓库计费', '总览', '装卸费', '装柜费', '附加费用', '开账基线', '变更记录']) {
    await expect(settingsNav.getByRole('menuitem', { name: section, exact: true })).toBeVisible();
  }
  await settingsNav.getByRole('menuitem', { name: '开账基线', exact: true }).click();
  await expect(page.getByTestId('baseline-status-strip')).toBeVisible();
  await expect(page.getByText('开账基准日为 2027-01-01').first()).toBeVisible();
  await expect(page.getByTestId('settings-save')).toBeDisabled();
  await page.screenshot({ path: '.local/evidence/billing-visual/billing-settings-baseline-1440.png', animations: 'disabled' });
  await settingsNav.getByRole('menuitem', { name: '总览', exact: true }).click();
  await expect(page.getByTestId('settings-overview')).toBeVisible();
  await expect(page.getByTestId('settings-save')).toBeDisabled();
});

test('BILL-WEB 操作员：设置只读禁用说明、仍可进入费用登记', async ({ page }) => {
  test.setTimeout(120_000);
  const username = `e2e-billing-${randomUUID().slice(0, 8)}`;
  const password = 'Operator-billing-e2e-password';
  const created = await page.request.post('/api/v1/accounts', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { username, displayName: '计费验收仓管员', password, role: 'operator' },
  });
  expect(created.status()).toBe(200);
  await page.context().clearCookies();
  await signInAs(page, username, password);

  await page.goto('/billing/settings');
  await expect(page.getByTestId('billing-settings-page')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('仅管理员可维护计费设置').first()).toBeVisible();
  await pickFirstActiveOwner(page);
  await expect(page.getByTestId('settings-save')).toBeDisabled();
  await expect(page.getByText('仅管理员可维护计费设置').first()).toBeVisible();

  await page.goto('/billing/fees');
  await expect(page.getByTestId('billing-fees-page')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('fee-create')).toBeEnabled();
  await expect(page.getByText('仓管员可登记费用')).toBeVisible();
});

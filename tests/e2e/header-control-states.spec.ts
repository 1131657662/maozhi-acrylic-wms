import { expect } from '@playwright/test';
import { test } from './list-test';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';
import { e2eDatabase } from './inventory-helpers';

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
});

test('返回提示满 300ms 显示且短暂经过不触发；对象摘要和抽屉使用对象空态', async ({ page }) => {
  await page.goto('/inbound/WL-R000001');
  // P22：展开态当前组条目带装饰图标；菜单不溢出时不显示滚动提示，顶栏控件布局不受影响。
  const side = page.locator('aside.ant-layout-sider');
  await expect(side.locator('.ant-menu a:visible .sidebar-item-icon')).toHaveCount(2);
  await expect(page.getByTestId('sidebar-scroll-hint')).toHaveCount(0);
  const arrow = page.getByRole('link', { name: '返回入库记录' });
  const tooltip = page.getByRole('tooltip', { name: '返回入库记录' });
  await expect(page.getByTestId('object-audit-timeline')).toContainText('暂无操作记录');
  const now = new Date();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(now.getTime() + 1000));
  await arrow.hover();
  await page.clock.runFor(299);
  expect(await tooltip.isVisible()).toBe(false);
  await page.clock.runFor(1);
  await page.clock.resume();
  await expect(tooltip).toBeVisible();
  await page.getByRole('button', { name: '查看全部' }).click();
  await expect(page.getByRole('dialog')).toContainText('暂无操作记录');
});

test('铃铛加载与零未读隐藏角标，超限显示 99+', async ({ page }) => {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  let unreadCount = 0;
  await page.route('**/api/v1/messages/unread-count', async (route) => {
    await ready;
    await route.fulfill({ json: { code: 'OK', message: '成功', data: { unreadCount } } });
  });
  await page.goto('/inbound');
  const badge = page.getByTestId('header-unread-badge');
  await expect(badge.locator('svg')).toBeVisible();
  await expect(badge).not.toHaveAttribute('aria-label', '未读 0 条');
  await expect(badge.locator('sup')).toHaveCount(0);
  release();
  await expect(badge).toHaveAttribute('aria-label', '未读 0 条');
  await expect(badge.locator('sup')).toHaveCount(0);
  unreadCount = 100;
  await page.reload();
  await expect(badge.locator('sup')).toHaveText('99+');
  await expect(badge).toHaveAttribute('aria-label', '未读 100 条');
});

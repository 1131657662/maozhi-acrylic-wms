import { expect } from '@playwright/test';
import { test } from './list-test';

const slowChunk = async (route: { continue: () => Promise<void> }) => {
  await new Promise((resolve) => setTimeout(resolve, 1200));
  await route.continue();
};

test('慢网路由切换：保留头部与侧栏，内容区先出页面骨架', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('workbench-content')).toBeVisible();
  await page.route('**/*.js*', slowChunk);
  const header = page.locator('.ant-pro-layout-header');
  await header.getByRole('link', { name: /消息中心/ }).click();
  const loading = page.getByTestId('page-loading');
  await expect(loading).toBeVisible();
  await expect(loading).toHaveAttribute('aria-busy', 'true');
  await expect(loading).toHaveAttribute('aria-label', '正在加载页面');
  await expect(header).toBeVisible();
  await expect(page.locator('.ant-pro-sider')).toBeVisible();
  await expect(loading).toHaveCount(0, { timeout: 30000 });
  await expect(page.getByRole('heading', { name: '消息中心' })).toBeVisible();
  console.log('ROUTE_LOADING skeleton=visible shell=kept aria=status');
});

test('慢网点击五个菜单：逐次出现页面骨架、不白屏且最终到达页面', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('workbench-content')).toBeVisible();
  await page.route('**/*.js*', slowChunk);
  const pages = [
    ['/dashboard', 'analysis-dashboard'],
    ['/reports/stock-summary', 'report-visualization'],
    ['/inbound', 'inbound-list'],
    ['/outbound', 'outbound-list'],
    ['/stock/query', 'stock-list'],
  ] as const;
  const groupByHref: Record<(typeof pages)[number][0], string> = {
    '/dashboard': '总览',
    '/reports/stock-summary': '报表分析',
    '/inbound': '出入库作业',
    '/outbound': '出入库作业',
    '/stock/query': '库存',
  };
  for (const [href, marker] of pages) {
    const side = page.locator('.ant-pro-sider');
    const link = side.locator(`a[href="${href}"]`);
    // P12 shell keeps only the current group open; expand the owning group before clicking the sider link.
    if (!(await link.isVisible().catch(() => false))) {
      await side.getByRole('menuitem', { name: groupByHref[href], exact: true }).click();
    }
    await expect(link).toBeVisible();
    await link.click();
    const loading = page.getByTestId('page-loading');
    await expect(loading).toBeVisible();
    await expect(loading).toHaveAttribute('aria-busy', 'true');
    await expect(loading).toHaveAttribute('aria-label', '正在加载页面');
    await expect(page.locator('.ant-pro-layout-header')).toBeVisible();
    await expect(page.locator('.ant-pro-sider')).toBeVisible();
    await expect(loading).toHaveCount(0, { timeout: 30000 });
    await expect(page.getByTestId(marker)).toBeVisible({ timeout: 30000 });
  }
  console.log('ROUTE_LOADING five_menus=each_loading_skeleton');
});

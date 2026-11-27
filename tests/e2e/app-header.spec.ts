import { expect, type Page } from '@playwright/test';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';
import { e2eDatabase } from './inventory-helpers';
import { test } from './list-test';
import { assertDetailGeometry } from './header-detail-geometry';

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
});

const trail = (page: Page) => page.getByRole('navigation', { name: '面包屑' });
const side = (page: Page) => page.locator('aside.ant-layout-sider');
const evidence = '.local/evidence/app-header-detail-fixes/';
const routes = [
  ['/', '工作台', ''],
  ['/inbound', '入库记录', '工作台'],
  ['/inbound/WL-R000001', '入库详情', '入库记录'],
  ['/outbound', '出库列表', '工作台'],
  ['/outbound/WL-O000001', '出库详情', '出库列表'],
] as const;

async function assertEdges(page: Page, sidebar: number) {
  const header = page.locator('.content-header');
  const heading = page.getByRole('heading', { level: 1 }).first();
  await expect(heading).toBeVisible();
  await expect.poll(async () => (await header.boundingBox())?.x).toBe(sidebar);
  const box = (await header.boundingBox())!;
  expect(box.height).toBe(48);
  const first = trail(page).locator(':scope > :first-child');
  const sidebarRight = await side(page).evaluate((el) => el.getBoundingClientRect().right);
  const textLeft = await first.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect().left;
  });
  expect(Math.abs(textLeft - (sidebarRight + 24))).toBeLessThanOrEqual(1);
  const actions = (await header.locator('.content-header-actions').boundingBox())!;
  const crumb = (await trail(page).boundingBox())!;
  expect(crumb.x + crumb.width).toBeLessThan(actions.x);
  expect(Math.abs(crumb.y + crumb.height / 2 - (actions.y + actions.height / 2))).toBeLessThan(1);
  expect(await header.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  return textLeft;
}

for (const width of [1920, 2560]) {
  test('宽屏入库详情居中，面包屑固定在侧栏右侧 ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 1080 });
    await page.goto('/inbound');
    const toggle = side(page).locator('[class*="sider-collapsed-button"]');
    const listExpanded = await assertEdges(page, 208);
    await toggle.click();
    const listCollapsed = await assertEdges(page, 64);
    await toggle.click();
    await page.goto('/inbound/WL-R000001');
    for (const [sidebar, listX] of [[208, listExpanded], [64, listCollapsed]]) {
      if (sidebar === 64) await toggle.click();
      expect(await assertEdges(page, sidebar)).toBe(listX);
      const body = await page.locator('.receipt-object').boundingBox();
      expect(body?.width).toBe(1400);
      expect(body?.x).toBe((width + sidebar - 1400) / 2);
    }
  });
}

for (const width of [1280, 1440]) {
  test('顶栏五页对齐、当前页语义及长显示名 ' + width, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 960 });
    const longName = '仓储业务验证账号'.repeat(10);
    await page.route('**/api/v1/messages/unread-count', (route) =>
      route.fulfill({ json: { code: 'OK', message: '成功', data: { unreadCount: 7 } } }),
    );
    await page.route('**/api/v1/me', async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.data.displayName = longName;
      await route.fulfill({ response, json: body });
    });
    for (const [path, current, parent] of routes) {
      await page.goto(path);
      const nav = trail(page);
      await expect(nav.locator('[aria-current="page"]')).toHaveText(current);
      await expect(nav.getByRole('link')).toHaveCount(parent ? 1 : 0);
      if (parent) {
        await nav.getByRole('link', { name: parent }).focus();
        await expect(nav.getByRole('link')).toBeFocused();
      }
      const account = page.getByRole('button', { name: longName });
      await expect(account).toBeVisible();
      expect((await account.boundingBox())!.width).toBeLessThanOrEqual(160);
      await account.hover();
      await expect(page.getByRole('tooltip', { name: longName })).toBeVisible();
      await page.mouse.move(0, 0);
      expect(await page.locator('.content-user-name').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
      await expect(nav.locator('[aria-current]')).toHaveCSS('white-space', 'nowrap');
      await expect(nav.locator('[aria-current]')).toHaveCSS('text-overflow', 'ellipsis');
      await expect(side(page).getByText('本地验证环境')).toBeVisible();
      await expect(side(page).locator('[href="/me"],button[aria-haspopup="menu"]')).toHaveCount(0);
      if (path.includes('WL-')) {
        const arrow = page.getByRole('link', { name: '返回' + parent });
        await expect(arrow).toHaveCSS('width', '28px');
        await expect(arrow).toHaveCSS('height', '28px');
        await expect(arrow.locator('..').getByRole('heading')).toBeVisible();
        await arrow.focus();
        await expect(page.getByRole('tooltip', { name: '返回' + parent })).toBeVisible();
      }
      const toggle = side(page).locator('[class*="sider-collapsed-button"]');
      await assertEdges(page, 208);
      if (path.includes('WL-')) await assertDetailGeometry(page, parent, width, 'expanded');
      await page.screenshot({ path: evidence + current + '-' + width + '.png', animations: 'disabled' });
      await toggle.click();
      await assertEdges(page, 64);
      if (path.includes('WL-')) await assertDetailGeometry(page, parent, width, 'collapsed');
      const inboundLink = side(page).getByRole('link', { name: '入库记录', exact: true });
      await expect(inboundLink.locator('..')).toHaveCSS('opacity', '1');
      const stocktakeLink = side(page).getByRole('link', { name: '库存盘点', exact: true });
      await expect(stocktakeLink.locator('svg')).toBeVisible();
      const logo = (await side(page).locator('.pro-brand-mark').boundingBox())!;
      expect(logo.x).toBeGreaterThanOrEqual(0);
      expect(logo.x + logo.width).toBeLessThanOrEqual(64);
      if (path === '/inbound')
        await page.screenshot({ path: evidence + 'collapsed-' + width + '.png', animations: 'disabled' });
      await toggle.click();
    }
  });
}

for (const [kind, prefix, sort, title] of [
  ['inbound', 'WL-RK-', 'receiptNo', '入库记录'],
  ['outbound', 'WL-CK-', 'orderNo', '出库列表'],
] as const) {
  test(kind + ' 详情两种返回、侧栏新列表与直接访问', async ({ page }) => {
    const source = '/' + kind + '?keyword=' + prefix + '&page=2&pageSize=20&sortBy=' + sort + '&direction=asc';
    await page.goto(source);
    const number = page.getByRole('link', { name: prefix + '000020', exact: true });
    await number.click();
    const detail = page.url();
    const arrow = page.getByRole('link', { name: '返回' + title });
    await expect(arrow).toHaveAttribute('href', source);
    await trail(page).getByRole('link', { name: title }).press('Enter');
    await expect(page).toHaveURL(source);
    await expect(number).toBeVisible();
    await number.click();
    await arrow.click();
    await expect(page).toHaveURL(source);
    await number.click();
    await side(page).getByRole('link', { name: title }).click();
    await expect(page).toHaveURL('/' + kind);
    await expect(page.locator('.ant-pagination-item-active')).toHaveText('1');
    await page.goto(detail);
    await expect(trail(page).getByRole('link')).toHaveAttribute('href', '/' + kind);
    await arrow.click();
    await expect(page).toHaveURL('/' + kind);
  });
}

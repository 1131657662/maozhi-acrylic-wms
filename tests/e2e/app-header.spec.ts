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
const header = (page: Page) => page.locator('.ant-pro-layout-header');
const evidence = '.local/evidence/web-shell-mix/app-header/';
const routes = [
  ['/', '工作台', '', '', 0],
  ['/inbound', '入库记录', '工作台', '出入库作业', 1],
  ['/inbound/WL-R000001', '入库详情', '入库记录', '出入库作业', 2],
  ['/outbound', '出库列表', '工作台', '出入库作业', 1],
  ['/outbound/WL-O000001', '出库详情', '出库列表', '出入库作业', 2],
] as const;

async function assertHeader(page: Page, sidebar: number) {
  const bar = header(page);
  await expect(bar).toHaveCount(1);
  await expect(page.locator('.content-header')).toHaveCount(0);
  const box = (await bar.boundingBox())!;
  expect(box.x).toBe(0);
  expect(box.y).toBe(0);
  expect(box.height).toBe(48);
  expect(box.width).toBe(page.viewportSize()!.width);
  await expect(bar).toHaveCSS('position', 'fixed');
  await expect(side(page)).toHaveCSS('width', `${sidebar}px`);
  const visibleLinks = side(page).locator('.ant-menu a:visible');
  if (sidebar === 208) {
    // P22：展开态每个可见条目一个装饰图标，分组标题仍是纯文字；顶栏与内容区起点不受影响。
    await expect.poll(() => visibleLinks.count()).toBeGreaterThan(0);
    const visibleLinkCount = await visibleLinks.count();
    expect(visibleLinkCount).toBeGreaterThan(0);
    await expect(visibleLinks.locator('.sidebar-item-icon')).toHaveCount(visibleLinkCount);
    await expect(side(page).locator('.sidebar-group-title .sidebar-item-icon')).toHaveCount(0);
  } else {
    await expect(visibleLinks).toHaveCount(0);
  }
  await expect.poll(async () => Math.round((await page.locator('.content-page').boundingBox())!.x)).toBe(sidebar);
  const sider = (await side(page).boundingBox())!;
  expect(Math.round(sider.width)).toBe(sidebar);
  expect(sider.y).toBe(48);
  const mark = (await bar.locator('.pro-brand-mark').boundingBox())!;
  expect(Math.abs(mark.x - 24)).toBeLessThanOrEqual(1);
  expect(Math.abs(mark.y + mark.height / 2 - 24)).toBeLessThanOrEqual(1);
  const first = trail(page).locator(':scope > :first-child');
  await expect(first).toBeVisible();
  const textLeft = await first.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect().left;
  });
  expect(textLeft).toBeGreaterThan(mark.x + mark.width);
  const actions = (await bar.locator('.ant-pro-global-header-header-actions').boundingBox())!;
  expect(actions.x + actions.width).toBeLessThanOrEqual(box.width - 24 + 1);
  const firstBox = (await first.boundingBox())!;
  expect(firstBox.x + firstBox.width).toBeLessThan(actions.x);
  expect(Math.abs(firstBox.y + firstBox.height / 2 - (actions.y + actions.height / 2))).toBeLessThan(1);
  expect(await bar.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const content = (await page.locator('.content-page').boundingBox())!;
  expect(Math.round(content.x)).toBe(sidebar);
  expect(Math.round(content.y)).toBe(48);
  return textLeft;
}

test('mix 壳：唯一官方 header 含 Logo、无自定义顶栏、滚动吸顶', async ({ page }) => {
  await page.goto('/inbound');
  const bar = header(page);
  await expect(bar).toHaveCount(1);
  await expect(page.locator('.content-header')).toHaveCount(0);
  await expect(page.locator('.content-header-actions')).toHaveCount(0);
  await expect(bar.locator('.pro-brand')).toBeVisible();
  await expect(bar.locator('.pro-brand-mark')).toBeVisible();
  await expect(page.getByRole('link', { name: '茂智腈纶仓' })).toBeVisible();
  await expect(bar.getByRole('link', { name: /消息中心/ })).toBeVisible();
  await expect(bar.locator('button[aria-haspopup="menu"]')).toBeVisible();
  // Scrolling needs real list content; waiting for the first row avoids measuring the loading skeleton (P1-2 t4).
  await expect(page.getByTestId('inbound-list').locator('tbody tr[data-row-key]').first()).toBeVisible();
  const before = (await bar.boundingBox())!;
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  expect((await bar.boundingBox())!.y).toBe(0);
  expect(before.height).toBe(48);
});

for (const width of [1920, 2560]) {
  test('宽屏入库详情居中，官方 header 与侧栏从顶栏下方开始 ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 1080 });
    await page.goto('/inbound');
    const toggle = side(page).locator('.sidebar-collapse-control');
    const listExpanded = await assertHeader(page, 208);
    const logoExpanded = (await header(page).locator('.pro-brand-mark').boundingBox())!;
    await toggle.click();
    const listCollapsed = await assertHeader(page, 64);
    const logoCollapsed = (await header(page).locator('.pro-brand-mark').boundingBox())!;
    expect(logoCollapsed).toEqual(logoExpanded);
    await toggle.click();
    await page.goto('/inbound/WL-R000001');
    for (const [sidebar, listX] of [
      [208, listExpanded],
      [64, listCollapsed],
    ]) {
      if (sidebar === 64) await toggle.click();
      expect(await assertHeader(page, sidebar)).toBe(listX);
      const body = await page.locator('.receipt-object').boundingBox();
      expect(body?.width).toBe(1400);
      expect(body?.x).toBe((width + sidebar - 1400) / 2);
    }
  });
}

for (const width of [1280, 1440]) {
  test('官方 header 五页对齐、当前页语义及长显示名 ' + width, async ({ page }) => {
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
    for (const [path, current, parent, group, linkCount] of routes) {
      await page.goto(path);
      const nav = trail(page);
      await expect(nav.locator('[aria-current="page"]')).toHaveText(current);
      await expect(nav.getByRole('link')).toHaveCount(linkCount);
      if (group) await expect(nav.locator('.app-header-group')).toHaveText(group);
      if (parent) {
        await nav.getByRole('link', { name: parent }).focus();
        await expect(nav.getByRole('link', { name: parent })).toBeFocused();
      }
      const account = header(page).getByRole('button', { name: longName });
      await expect(account).toBeVisible();
      expect((await account.boundingBox())!.width).toBeLessThanOrEqual(160);
      await account.hover();
      await expect(page.getByRole('tooltip', { name: longName })).toBeVisible();
      await page.mouse.move(0, 0);
      expect(await page.locator('.account-menu-name').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
      await expect(nav.locator('[aria-current]')).toHaveCSS('white-space', 'nowrap');
      await expect(nav.locator('[aria-current]')).toHaveCSS('text-overflow', 'ellipsis');
      await expect(header(page).getByTestId('shell-environment')).toContainText('本地验证');
      await expect(side(page).locator('[href="/me"],button[aria-haspopup="menu"]')).toHaveCount(0);
      if (path.includes('WL-')) {
        const arrow = page.getByRole('link', { name: '返回' + parent });
        await expect(arrow).toHaveCSS('width', '28px');
        await expect(arrow).toHaveCSS('height', '28px');
        await expect(arrow.locator('..').getByRole('heading')).toBeVisible();
        await arrow.focus();
        await expect(page.getByRole('tooltip', { name: '返回' + parent })).toBeVisible();
      }
      const toggle = side(page).locator('.sidebar-collapse-control');
      if (width === 1280 && (await side(page).boundingBox())!.width < 100) {
        // R2-W1A-narrow / F23：≤1280 默认折叠（不写偏好）；本循环覆盖展开态五页对齐与折叠切换，先显式展开。
        await toggle.click();
        await expect(side(page)).toHaveCSS('width', '208px');
      }
      await assertHeader(page, 208);
      const logoExpanded = (await header(page).locator('.pro-brand-mark').boundingBox())!;
      if (path.includes('WL-')) await assertDetailGeometry(page, parent, width, 'expanded');
      await expect(side(page).locator('.sidebar-group-title .ant-pro-base-menu-inline-item-icon').first()).toHaveCSS(
        'display',
        'none',
      );
      await page.screenshot({ path: evidence + current + '-' + width + '.png', animations: 'disabled' });
      await toggle.click();
      await assertHeader(page, 64);
      expect((await header(page).locator('.pro-brand-mark').boundingBox())!).toEqual(logoExpanded);
      if (path.includes('WL-')) await assertDetailGeometry(page, parent, width, 'collapsed');
      // P12-6：64px 只保留六个分组图标与官方浮层，不再平铺 23 个选项图标。
  await expect(side(page).locator('.ant-menu-submenu-title')).toHaveCount(7);
  await expect(side(page).locator('.ant-pro-base-menu-vertical-item-icon svg')).toHaveCount(7);
      await expect(side(page).locator('.ant-menu a:visible')).toHaveCount(0);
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
    await expect(trail(page).getByRole('link', { name: title })).toHaveAttribute('href', '/' + kind);
    await arrow.click();
    await expect(page).toHaveURL('/' + kind);
  });
}

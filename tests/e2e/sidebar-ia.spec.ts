import { expect, type Page } from '@playwright/test';
import { workbenchSchema } from '@wms/contracts';
import { test } from './list-test';
import { e2eDatabase, post } from './inventory-helpers';
import { countCell, takeFor } from './stocktake-helpers';

const side = (page: Page) => page.locator('aside.ant-layout-sider');
const menu = (page: Page) => side(page).locator('.ant-menu');
const groupTitles = ['总览', '出入库作业', '库存', '报表分析', '资料与配置', '系统管理'];
const itemHrefs = [
  '/',
  '/dashboard',
  '/inbound',
  '/outbound',
  '/stock',
  '/stock/query',
  '/stock/as-of',
  '/stocktakes',
  '/cycle-counts',
  '/exceptions',
  '/reports/details',
  '/reports/stock-summary',
  '/reports/stock-ledger',
  '/reports/aging',
  '/reports/turnover',
  '/reports/count-variance',
  '/statements',
  '/master-data',
  '/configuration',
  '/catalog',
  '/audit',
  '/system/accounts',
  '/maintenance',
];

test('侧栏六组顺序、组内项顺序与组标题不可跳转', async ({ page }) => {
  await page.goto('/inbound');
  await expect(side(page).locator('.sidebar-group-title')).toHaveText(groupTitles);
  expect(
    await menu(page)
      .locator('a')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href'))),
  ).toEqual(itemHrefs);

  const url = page.url();
  await side(page).getByText('报表分析', { exact: true }).click();
  await expect(page).toHaveURL(url);
  await expect(menu(page).getByRole('link', { name: '出入库明细', exact: true })).toBeHidden();

  await page.reload();
  await expect(menu(page).getByRole('link', { name: '出入库明细', exact: true })).toBeHidden();
  await side(page).getByText('报表分析', { exact: true }).click();
  await expect(menu(page).getByRole('link', { name: '出入库明细', exact: true })).toBeVisible();
});

test('64px 折叠再展开后刷新，六组记忆保持全部展开', async ({ page }) => {
  await page.goto('/inbound');
  await expect(menu(page).locator('a:visible')).toHaveCount(23);
  const toggle = side(page).locator('[class*="sider-collapsed-button"]');
  await toggle.click();
  await expect(side(page)).toHaveCSS('width', '64px');
  await toggle.click();
  await expect(side(page)).toHaveCSS('width', '208px');
  await page.reload();
  await expect(side(page).locator('.ant-menu-submenu-open')).toHaveCount(6);
  await expect(menu(page).locator('a:visible')).toHaveCount(23);
});

test('收起一组后折叠 64px 再展开并刷新，该组仍收起且其余展开', async ({ page }) => {
  await page.goto('/inbound');
  await side(page).getByText('报表分析', { exact: true }).click();
  await expect(menu(page).getByRole('link', { name: '出入库明细', exact: true })).toBeHidden();
  const toggle = side(page).locator('[class*="sider-collapsed-button"]');
  await toggle.click();
  await expect(side(page)).toHaveCSS('width', '64px');
  await toggle.click();
  await expect(side(page)).toHaveCSS('width', '208px');
  await page.reload();
  await expect(side(page).locator('.ant-menu-submenu-open')).toHaveCount(5);
  await expect(menu(page).locator('a:visible')).toHaveCount(16);
  await expect(menu(page).getByRole('link', { name: '出入库明细', exact: true })).toBeHidden();
  await side(page).getByText('报表分析', { exact: true }).click();
  await expect(menu(page).locator('a:visible')).toHaveCount(23);
});

test('消息中心不在侧栏，页头铃铛是唯一入口', async ({ page }) => {
  await page.goto('/inbound');
  await expect(side(page).getByRole('link', { name: '消息中心' })).toHaveCount(0);
  await expect(page.getByTestId('active-stocktakes')).toHaveCount(0);

  await page
    .locator('.ant-pro-layout-header')
    .getByRole('link', { name: /消息中心/ })
    .click();
  await expect(page).toHaveURL('/messages');
  await expect(page.getByTestId('header-unread-badge')).toBeVisible();
});

test('库存盘点角标：进行中为 0 时隐藏，>0 时显示数量', async ({ page }) => {
  const db = e2eDatabase();
  let take: Awaited<ReturnType<typeof takeFor>> | undefined;
  try {
    const dashboard = workbenchSchema.parse((await (await page.request.get('/api/v1/web/dashboard')).json()).data);
    const baseline = dashboard.pending.data?.stocktake.count.value ?? 0;

    await page.goto('/inbound');
    if (baseline === 0) await expect(page.getByTestId('stocktake-menu-badge')).toHaveCount(0);
    else await expect(page.getByTestId('stocktake-menu-badge')).toHaveText(String(baseline));

    const cell = await countCell(db);
    take = await takeFor(page, cell.warehouseCode);
    await page.reload();
    await expect(page.getByTestId('stocktake-menu-badge')).toHaveText(String(baseline + 1));

    // F2: 64px 折叠态的角标必须完整可读，不能被 title-content 的 overflow 裁切。
    await page.setViewportSize({ width: 1440, height: 960 });
    const toggle = side(page).locator('[class*="sider-collapsed-button"]');
    await toggle.click();
    await expect(side(page)).toHaveCSS('width', '64px');
    const badge = page.getByTestId('stocktake-menu-badge');
    await expect(badge).toBeVisible();
    await expect(
      side(page).locator('.ant-menu-item').filter({ has: badge }).locator('.ant-menu-title-content'),
    ).toHaveCSS('overflow', 'visible');
    const badgeBox = (await badge.boundingBox())!;
    const siderBox = (await side(page).boundingBox())!;
    expect(badgeBox.width).toBeGreaterThanOrEqual(16);
    expect(badgeBox.x).toBeGreaterThanOrEqual(siderBox.x);
    expect(badgeBox.x + badgeBox.width).toBeLessThanOrEqual(siderBox.x + siderBox.width);
    await page.screenshot({
      path: '.local/evidence/sidebar-ia/sidebar-ia-collapsed-badge-1440.png',
      animations: 'disabled',
    });
    await toggle.click();
    await expect(side(page)).toHaveCSS('width', '208px');

    const voided = await post(page, `/stocktakes/${take.id}/void`, {
      expectedRevision: take.revision,
      reason: 'E2E 侧栏角标用例收尾',
    });
    expect(voided.status()).toBe(200);
    await page.reload();
    if (baseline === 0) await expect(page.getByTestId('stocktake-menu-badge')).toHaveCount(0);
    else await expect(page.getByTestId('stocktake-menu-badge')).toHaveText(String(baseline));
  } finally {
    await db.close();
  }
});

test('1440 与 1280 侧栏无溢出、遮挡、错位', async ({ page }) => {
  test.setTimeout(60000);
  await page.goto('/inbound');
  await expect(side(page).locator('.sidebar-group-title')).toHaveCount(6);
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    const sider = (await side(page).boundingBox())!;
    expect(Math.round(sider.width)).toBe(208);
    for (const box of await menu(page)
      .locator('a, .sidebar-group-title')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()))) {
      expect(box.x).toBeGreaterThanOrEqual(sider.x - 1);
      expect(box.x + box.width).toBeLessThanOrEqual(sider.x + sider.width + 1);
    }
    // 侧栏 20 项在 1280×800 需要内部滚动；滚到底后最后一组必须位于环境标识之上，不互相遮挡。
    const scroller = side(page).locator('.ant-pro-sider-menu');
    await scroller.evaluate((element) => {
      const parent = element.parentElement!;
      parent.scrollTop = parent.scrollHeight;
    });
    const groups = await page.evaluate(() => {
      const root = document.querySelector('aside.ant-layout-sider .ant-menu-root')!;
      return [...root.children]
        .filter((node) => node.classList.contains('ant-menu-submenu'))
        .map((group) => {
          const title = group.querySelector(':scope > .ant-menu-submenu-title')!.getBoundingClientRect();
          const items = [...group.querySelectorAll(':scope > ul > .ant-menu-item')].map((item) =>
            item.getBoundingClientRect(),
          );
          return {
            titleTop: title.top,
            titleBottom: title.bottom,
            firstTop: items[0].top,
            lastBottom: items[items.length - 1].bottom,
          };
        });
    });
    expect(groups).toHaveLength(6);
    for (const [index, group] of groups.entries()) {
      expect(group.firstTop - group.titleBottom).toBeCloseTo(4, 0);
      if (index > 0) expect(group.titleTop - groups[index - 1].lastBottom).toBeCloseTo(8, 0);
    }
    // The last group must stay above the environment footer on 1280×800.
    const footerTop = (await side(page).locator('.environment-label').boundingBox())!.y;
    expect(groups[5].lastBottom).toBeLessThanOrEqual(footerTop);
    await scroller.evaluate((element) => {
      const parent = element.parentElement!;
      parent.scrollTop = 0;
    });
    await page.screenshot({ path: `.local/evidence/sidebar-ia/sidebar-ia-${width}.png`, animations: 'disabled' });
  }
});

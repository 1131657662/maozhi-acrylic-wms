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
  '/stocktakes',
  '/reports/details',
  '/reports/monthly',
  '/reports/turnover',
  '/reports/aging',
  '/master-data',
  '/catalog',
  '/system/document-numbering',
  '/audit',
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
  const toggle = side(page).locator('[class*="sider-collapsed-button"]');
  await toggle.click();
  await expect(side(page)).toHaveCSS('width', '64px');
  await toggle.click();
  await expect(side(page)).toHaveCSS('width', '208px');
  await expect(menu(page).getByRole('link', { name: '出入库明细', exact: true })).toBeHidden();
  await side(page).getByText('报表分析', { exact: true }).click();
  await expect(menu(page).getByRole('link', { name: '出入库明细', exact: true })).toBeVisible();
});

test('消息中心不在侧栏，页头铃铛是唯一入口', async ({ page }) => {
  await page.goto('/inbound');
  await expect(side(page).getByRole('link', { name: '消息中心' })).toHaveCount(0);
  await expect(page.getByTestId('active-stocktakes')).toHaveCount(0);

  await page
    .locator('.content-header')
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
    await page.screenshot({ path: `.local/evidence/sidebar-ia/sidebar-ia-${width}.png`, animations: 'disabled' });
  }
});

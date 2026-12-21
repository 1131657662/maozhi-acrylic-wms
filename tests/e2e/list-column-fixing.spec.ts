import { expect, type Page } from '@playwright/test';
import { listFields } from '@wms/contracts';
import { test } from './list-test';
import { resetColumns, waitForColumnSettingsSettled } from './column-helpers';
import { downloadAndCompare, screenRows } from './export-helpers';
import { e2eDatabase } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';

const gear = (page: Page) => page.getByTestId('inbound-list').getByRole('img', { name: 'setting', exact: true });
const panel = (page: Page) => page.locator('.ant-popover:visible').filter({ has: page.getByRole('tree') });
const row = (page: Page, label: string) => panel(page).getByRole('treeitem').filter({ hasText: label });
const selector = (key: string) => `th[data-column-key="${key}"], tr[data-row-key] td[data-export-field="${key}"]`;

async function pin(page: Page, label: string, icon: 'top' | 'middle') {
  await waitForColumnSettingsSettled(page);
  const item = row(page, label);
  if (!(await item.count())) {
    await panel(page)
      .locator('.ant-tree-list-holder')
      .evaluateAll((nodes) => {
        for (const node of nodes) node.scrollTop = node.scrollHeight;
      });
  }
  await item.getByText(label, { exact: true }).hover();
  await item.locator('.anticon-vertical-align-' + icon).click();
}

async function positions(page: Page, key: string) {
  return page
    .locator(selector(key))
    .evaluateAll((nodes) => nodes.slice(0, 2).map((node) => node.getBoundingClientRect().x));
}

async function checkScroll(page: Page, width: number) {
  const body = page.locator('.ant-table-body');
  await body.evaluate((el) => {
    el.scrollLeft = 0;
  });
  await expect
    .poll(() =>
      page.locator('.ant-table-header, .ant-table-body').evaluateAll((nodes) => nodes.map((node) => node.scrollLeft)),
    )
    .toEqual([0, 0]);
  await expect(page.locator(selector('createdAt')).first()).toHaveCSS('position', 'sticky');
  const pinned = await positions(page, 'createdAt');
  const free = await positions(page, 'postingState');
  expect(pinned).toHaveLength(2);
  expect(free).toHaveLength(2);
  await body.evaluate((el) => {
    el.scrollLeft = 160;
  });
  await expect.poll(() => positions(page, 'postingState')).toEqual(free.map((x) => x - 160));
  expect(await positions(page, 'createdAt')).toEqual(pinned);
  await page.screenshot({ path: `.local/evidence/list-column-fixing/scroll-${width}.png` });
}
test('入库单号移入右侧后表头、数据行与导出文件列序一致', async ({ page }) => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
  await page.goto('/inbound?keyword=WL-RK-000001&pageSize=20');
  const list = page.getByTestId('inbound-list');
  await expect(list.locator('tr[data-row-key]').first()).toBeVisible();
  await gear(page).click();
  await waitForColumnSettingsSettled(page);
  const number = row(page, '入库单号');
  await number.hover();
  await number.locator('.anticon-vertical-align-bottom').click();
  await expect(panel(page).getByRole('tree').last()).toContainText('入库单号');
  await page.getByRole('heading', { name: '入库记录' }).click();
  const expected = await screenRows(page, 'inbound');
  expect(expected[0]!.cells.find((cell) => cell.key === 'packages')?.text).toBe('2');
  const fields = expected[0]!.cells.map((cell) => cell.key);
  expect(fields.indexOf('receiptNo')).toBeGreaterThan(fields.indexOf('createdAt'));
  const headers = await list
    .locator('thead th[data-column-key]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-column-key')));
  expect(headers.filter((key) => listFields.inbound.some((field) => field.key === key))).toEqual(fields);
  await list.getByRole('button', { name: '导出', exact: true }).click();
  await page.getByRole('radio', { name: /^当前页/ }).check();
  await page.getByRole('button', { name: '生成 XLSX' }).click();
  await downloadAndCompare(page, { kind: 'inbound', scope: 'fixed-columns', expected });
});

for (const width of [1440, 1280]) {
  test(`入库列固定 ${width} 位移、视图、持久化与重置`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await page.goto('/inbound?pageSize=20');
    await expect(page.locator('tr[data-row-key]').first()).toBeVisible();
    await gear(page).click();
    for (const label of ['入库单号', '操作'])
      await expect(row(page, label).locator('.ant-tree-checkbox')).toHaveClass(/checkbox-disabled/);
    await pin(page, '入账状态', 'middle');
    await pin(page, '登记时间', 'top');
    await expect(panel(page).getByRole('tree').first()).toContainText('登记时间');
    await panel(page)
      .getByRole('tree')
      .nth(1)
      .locator('.ant-tree-list-holder')
      .evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
    await expect(panel(page).getByRole('tree').nth(1)).toContainText('入账状态');
    await page.getByRole('heading', { name: '入库记录' }).click();
    await checkScroll(page, width);
    const saved = async () =>
      (await (await page.request.get('/api/v1/me/list-preferences/inbound')).json()).data.columns;
    await expect.poll(saved).toMatchObject({ postingState: { fixed: null }, createdAt: { fixed: 'left' } });
    await page.reload();
    await expect(page.locator('tr[data-row-key]').first()).toBeVisible();
    await checkScroll(page, width);
    const view = page.getByTestId('list-filters').getByRole('button', { name: /视图/ });
    await view.click();
    await page.getByRole('menuitem', { name: '保存当前视图…' }).click();
    await page.getByRole('textbox', { name: '视图名称' }).fill('固定列视图');
    await page.getByRole('textbox', { name: '视图名称' }).press('Enter');
    await view.click();
    await expect(page.getByRole('menuitem', { name: '固定列视图' })).toHaveClass(/selected/);
    await page.getByRole('menuitem', { name: '全部' }).click();
    await resetColumns(page, 'inbound');
    await expect(page.locator(selector('postingState')).first()).toHaveCSS('position', 'sticky');
    await view.click();
    await page.getByRole('menuitem', { name: '固定列视图' }).click();
    await resetColumns(page, 'inbound', true);
    await checkScroll(page, width);
    await gear(page).click();
    for (const label of ['入库单号', '登记时间', '原始状态', '操作']) await pin(page, label, 'middle');
    await expect(panel(page).getByRole('tree')).toHaveCount(2);
    // 序号仍按 P8-L 默认左固定，其余四列取消固定。
    for (const key of ['receiptNo', 'createdAt', 'status', 'action'])
      await expect(page.locator(`thead th[data-column-key="${key}"]`)).not.toHaveCSS('position', 'sticky');
    await expect(page.locator('thead th[data-column-key="rowNumber"]')).toHaveCSS('position', 'sticky');
    await page.getByRole('heading', { name: '入库记录' }).click();
    await resetColumns(page, 'inbound');
    await expect.poll(saved).toEqual({});
    for (const key of ['receiptNo', 'status', 'postingState', 'action'])
      await expect(page.locator(`th[data-column-key="${key}"]`)).toHaveCSS('position', 'sticky');
  });
}

import { expect, type Page } from '@playwright/test';
import { WEB_LIST_VIEW_SCHEMA_VERSION } from '@wms/contracts';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';
import { e2eDatabase } from './inventory-helpers';
import { test } from './list-test';
import { showInboundTransport } from './inbound-toolbar-helpers';

const url = '/inbound?documentNo=WL-RK-&quickStatus=pending&page=2&pageSize=20&sortBy=receiptNo&direction=asc';
const toolbar = (page: Page) => page.getByTestId('list-filters');
const trigger = (page: Page) => toolbar(page).getByRole('button', { name: /视图/ });

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
});

for (const width of [1440, 1280])
  test(`入库工具栏 ${width} 布局、按钮与分隔线`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await page.goto('/inbound');
    await expect(page.getByTestId('inbound-page-totals')).not.toHaveText('—');
    await expect(toolbar(page).locator('button:disabled')).toHaveCount(0);
    const chips = page.getByRole('tablist');
    const bounds = await toolbar(page).boundingBox();
    const left = await toolbar(page).getByRole('searchbox').boundingBox();
    const right = await trigger(page).boundingBox();
    if (width === 1440) expect(bounds!.height).toBeLessThanOrEqual(88);
    if (width === 1440) expect(Math.abs(left!.y + left!.height / 2 - right!.y - right!.height / 2)).toBeLessThan(3);
    expect(
      (await page.getByTestId('list-results').boundingBox())!.y -
        (await chips.boundingBox())!.y -
        (await chips.boundingBox())!.height,
    ).toBe(16);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    // UIC-3：五项快捷条件与四个操作按钮全部可见、输入宽度 ≥120px、控件不重叠、工具栏无横滚。
    await expect(toolbar(page).locator('label[title]:visible').filter({ hasText: /\S/ })).toHaveText([
      '登记时间',
      '入库单号',
      '柜号',
      '货主',
      '车号',
    ]);
    await expect(toolbar(page).getByRole('searchbox', { name: '搜索入库单号' })).toBeVisible();
    // 单号是唯一 searchbox；柜号是 textbox（不新增第二个 searchbox）。
    await expect(toolbar(page).getByRole('searchbox')).toHaveCount(1);
    await expect(toolbar(page).getByRole('textbox', { name: '搜索柜号' })).toBeVisible();
    const geometry = await toolbar(page).evaluate((root) => {
      const box = (element: Element | null) => {
        if (!element) return null;
        const rect = element.getBoundingClientRect();
        return { x: rect.x, y: rect.y, w: rect.width, h: rect.height };
      };
      const controls = [...root.querySelectorAll('.document-toolbar-conditions > .ant-form-item')].map((item) =>
        box(item.querySelector('.ant-picker, .ant-input-affix-wrapper, .ant-select, .ant-input')),
      );
      const buttons = [...root.querySelectorAll('.document-toolbar-actions button')].map((button) => box(button));
      return { controls, buttons, scrollWidth: root.scrollWidth, clientWidth: root.clientWidth };
    });
    expect(geometry.controls).toHaveLength(5);
    expect(geometry.buttons).toHaveLength(4);
    const all = [...geometry.controls, ...geometry.buttons];
    for (const entry of all) {
      expect(entry).not.toBeNull();
      expect(entry!.w).toBeGreaterThan(0);
      expect(entry!.h).toBeGreaterThan(0);
    }
    for (const width of geometry.controls.map((entry) => entry!.w)) expect(width).toBeGreaterThanOrEqual(120);
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i]!;
        const b = all[j]!;
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(overlap, `controls ${i} and ${j} overlap`).toBe(false);
      }
    expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth + 1);
    await page.screenshot({
      path: `.local/evidence/inbound-list-toolbar/toolbar-${width}.png`,
      animations: 'disabled',
    });
    console.log('TOOLBAR', width, bounds!.height, left!.y, right!.y);
  });

test('入库视图首次保存、复制、删除和键盘焦点；条件、排序和列偏好恢复', async ({ page }) => {
  await page.goto(url);
  await expect(page.getByTestId('inbound-list').locator('tbody tr[data-row-key]')).toHaveCount(20);
  await showInboundTransport(page);
  await trigger(page).press('Enter');
  await expect(page.getByRole('menuitem', { name: '删除' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: '全部', exact: true }).press('Escape');
  await expect(page.getByRole('menuitem', { name: '全部', exact: true })).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();
  await trigger(page).press('ArrowDown');
  await page.getByRole('menuitem', { name: '保存当前视图…' }).press('Enter');
  await page.getByRole('dialog').press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();
  await trigger(page).click();
  await page.getByRole('menuitem', { name: '保存当前视图…' }).click();
  await page.getByRole('textbox', { name: '视图名称' }).fill('待核对视图');
  await page.getByRole('textbox', { name: '视图名称' }).press('Enter');
  await expect(trigger(page)).toHaveText('视图');
  await expect(trigger(page)).toBeFocused();
  await expect(page).toHaveURL(/page=1(?:&|$)/);
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    `b6b-list-views:owner:inbound:v${WEB_LIST_VIEW_SCHEMA_VERSION}`,
  );
  expect(stored[0].params).not.toHaveProperty('page');
  expect(stored[0].params).toMatchObject({
    documentNo: 'WL-RK-',
    quickStatus: 'pending',
    sortBy: 'receiptNo',
    direction: 'asc',
  });
  expect(stored[0].columns.vehicleNo.show).toBe(true);
  const keyword = page.getByRole('searchbox');
  await keyword.fill('TOOLBAR-NO-MATCH');
  await keyword.press('Enter');
  await expect(page.getByText('暂无匹配单据')).toBeVisible();
  await toolbar(page)
    .getByRole('button', { name: /重\s*置/ })
    .click();
  await expect(keyword).toHaveValue('');
  await expect(page.getByRole('tab').filter({ hasText: '全部' })).toHaveAttribute('aria-selected', 'true');
  await trigger(page).click();
  await page.getByRole('menuitem', { name: '待核对视图' }).click();
  await expect(keyword).toHaveValue('WL-RK-');
  await trigger(page).click();
  await page.getByRole('menuitem', { name: '另存为…' }).click();
  await page.getByRole('textbox', { name: '视图名称' }).fill('副本视图');
  await page.getByRole('button', { name: /确\s*定/ }).click();
  await trigger(page).click();
  await page.getByRole('menuitem', { name: '删除' }).click();
  // A28/P0-9：单条本机保存视图删除走 Popconfirm（不再是 Modal），点名视图并确认后才删除。
  const removeConfirm = page.locator('.ant-popconfirm:visible').filter({ hasText: '删除此保存视图？' });
  await expect(removeConfirm).toContainText('副本视图');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await removeConfirm.getByRole('button', { name: /删\s*除/ }).click();
  await expect(trigger(page)).toHaveText('视图');
  await trigger(page).click();
  await expect(page.getByRole('menuitem', { name: '副本视图' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: '待核对视图' }).press('Enter');
  await expect(page.getByRole('tab').filter({ hasText: '待确认入账' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('searchbox')).toHaveValue('WL-RK-');
  await expect(page.getByRole('columnheader', { name: '车号', exact: true })).toBeVisible();
  await expect(trigger(page)).toBeFocused();
});

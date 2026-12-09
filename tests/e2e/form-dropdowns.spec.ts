import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { test } from './list-test';
import { mockProduct, searchOptions, searchPopup, selectDemoOwner } from './master-search-helpers';

const popup = (page: Page) => searchPopup(page);
const optionRows = (page: Page) => searchOptions(page);
const formItem = (page: Page, label: string) =>
  page.locator('.ant-form-item').filter({ has: page.getByLabel(label, { exact: true }) }).first();

function drawerWidth(drawer: Locator) {
  return drawer.evaluate((element) => Math.round(element.getBoundingClientRect().width));
}

/** 建第二个货主与商品，用于验证商品候选按 owner 过滤。 */
async function seedOtherOwner(page: Page, suffix: string) {
  const owner = await page.request.post('/api/v1/master/owners', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { name: `P8备选货主${suffix}` },
  });
  expect(owner.ok()).toBe(true);
  const ownerCode = String((await owner.json()).data.code);
  const product = await page.request.post('/api/v1/master/products', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { ownerCode, name: `P8备选商品${suffix}`, model: `P8-${suffix}` },
  });
  expect(product.ok()).toBe(true);
  return { ownerName: `P8备选货主${suffix}`, productName: `P8备选商品${suffix}` };
}

test('货主下拉：搜索、空态、错误重试、无编码与分页入口', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/inbound/new');
  const owner = page.getByLabel('货主', { exact: true });
  await owner.click();
  await expect(popup(page).getByText('输入编码或名称可搜索')).toBeVisible();
  await owner.fill('合成');
  await expect(optionRows(page).filter({ hasText: '合成货主' })).toHaveCount(1);
  const visible = await popup(page).innerText();
  // 货主编码是内部标识，下拉与已选值都不展示。
  expect(visible).not.toMatch(/S\d{4}/);
  expect(visible).not.toContain('DEMO-SUPPLIER');
  await owner.fill('不存在的货主');
  await expect(popup(page).getByText('没有匹配的货主，换个关键词试试')).toBeVisible();

  await page.route('**/api/v1/master/owners?**', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"unavailable"}' }),
  );
  await owner.fill('合成');
  await expect(popup(page).getByText('加载失败，请重试').first()).toBeVisible();
  await expect(popup(page).getByRole('button', { name: '重试' })).toBeVisible();
  await page.unroute('**/api/v1/master/owners?**');
  // 错误态后重新进入页面，确认正常搜索与底部新建入口。
  await page.reload();
  await owner.click();
  await owner.fill('合成');
  await expect(optionRows(page).filter({ hasText: '合成货主' })).toHaveCount(1);
  // 底部固定入口：新建货主档案，不依赖空态。
  await expect(popup(page).getByRole('button', { name: '新建货主档案' })).toBeVisible();
  await optionRows(page).filter({ hasText: '合成货主' }).first().click();
  await expect(popup(page)).toHaveCount(0);
  await expect(formItem(page, '货主').locator('.ant-select-content')).toContainText('合成货主');
  await expect(formItem(page, '货主').locator('.ant-select-content')).not.toContainText('DEMO-SUPPLIER');
});

test('商品下拉：未选货主禁用、按货主过滤、无 UUID、分页', async ({ page }) => {
  test.setTimeout(120000);
  const suffix = randomUUID().slice(0, 6);
  const other = await seedOtherOwner(page, suffix);
  await page.goto('/inbound/new');
  const product = page.getByLabel('商品', { exact: true });
  await expect(product).toBeDisabled();
  await expect(formItem(page, '商品').locator('.ant-select-placeholder').first()).toHaveText(
    '请先选择货主，商品候选只显示当前货主的商品',
  );

  await selectDemoOwner(page);
  await expect(product).toBeEnabled();
  await product.click();
  await product.fill('ACR');
  await expect(optionRows(page).filter({ hasText: 'ACR-032' }).first()).toBeVisible();
  expect(await popup(page).innerText()).not.toMatch(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
  );
  await product.fill(other.productName);
  await expect(popup(page).getByText('暂无匹配商品')).toBeVisible();
  await product.press('Escape');
  await expect(popup(page)).toHaveCount(0);

  // 分页：45 条 = 3 页；翻页入口按页启用，不把「暂无」当成功。
  await page.route('**/api/v1/master/products?**', async (route) => {
    const number = Number(new URL(route.request().url()).searchParams.get('page') ?? '1');
    const total = 45;
    const start = (number - 1) * 20;
    const items = Array.from({ length: Math.min(20, total - start) }, (_, index) =>
      mockProduct('P8P-' + String(start + index + 1).padStart(2, '0'), {
        name: 'P8分页商品 ' + String(start + index + 1).padStart(2, '0'),
      }),
    );
    await route.fulfill({ json: { code: 'OK', message: '', data: { page: number, pageSize: 20, items, total } } });
  });
  await product.click();
  await product.fill('P8分页');
  await expect(popup(page).getByText('1/3', { exact: true })).toBeVisible();
  await expect(popup(page).getByRole('button', { name: '上一页资料' })).toBeDisabled();
  await popup(page).getByRole('button', { name: '下一页资料' }).click();
  await expect(popup(page).getByText('2/3', { exact: true })).toBeVisible();
  await page.unroute('**/api/v1/master/products?**');
});

test('新建基础资料 640 抽屉：保存后自动选中、回焦、toast；失败保留输入', async ({ page }) => {
  test.setTimeout(120000);
  const suffix = randomUUID().slice(0, 6);
  await page.goto('/inbound/new');
  const owner = page.getByLabel('货主', { exact: true });
  await owner.click();
  await popup(page).getByRole('button', { name: '新建货主档案', exact: true }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  expect(await drawerWidth(drawer)).toBeGreaterThanOrEqual(630);
  expect(await drawerWidth(drawer)).toBeLessThanOrEqual(650);
  const name = `P8抽屉货主${suffix}`;
  await drawer.getByLabel('名称', { exact: true }).fill(name);
  await drawer.getByRole('button', { name: /保\s*存/ }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByText('资料已保存', { exact: true })).toBeVisible();
  await expect(owner).toBeFocused();
  await expect(formItem(page, '货主').locator('.ant-select-content')).toContainText(name);

  // 保存失败：抽屉不关闭、输入保留，用户可重试。
  const failed = `P8失败货主${suffix}`;
  await page.route('**/api/v1/master/owners', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"unavailable"}' })
      : route.continue(),
  );
  await owner.click();
  await popup(page).getByRole('button', { name: '新建货主档案', exact: true }).click();
  const retryDrawer = page.getByRole('dialog');
  await retryDrawer.getByLabel('名称', { exact: true }).fill(failed);
  await retryDrawer.getByRole('button', { name: /保\s*存/ }).click();
  await expect(retryDrawer).toBeVisible();
  await expect(retryDrawer.getByLabel('名称', { exact: true })).toHaveValue(failed);
  await page.unroute('**/api/v1/master/owners');
  await retryDrawer.getByRole('button', { name: /^取\s*消$/ }).click();
  await page.getByRole('dialog').filter({ hasText: '有未保存的修改' }).getByRole('button', { name: '放弃修改' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(formItem(page, '货主').locator('.ant-select-content')).toContainText(name);
});

test('联系档案单抽屉：列表↔新增，保存后带回送货人', async ({ page }) => {
  test.setTimeout(90000);
  const suffix = randomUUID().slice(0, 6);
  await page.goto('/inbound/new');
  await selectDemoOwner(page);
  await page.getByRole('button', { name: '管理档案' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByText('收送货档案', { exact: true })).toBeVisible();
  await drawer.getByRole('button', { name: '新增档案', exact: true }).click();
  // 单抽屉：列表与编辑在同一层，不叠第二层抽屉。
  await expect(page.getByRole('dialog')).toHaveCount(1);
  const name = `P8联系人${suffix}`;
  await drawer.getByLabel('联系人', { exact: true }).fill(name);
  await drawer.getByLabel('电话', { exact: true }).fill('13800001234');
  await drawer.getByRole('button', { name: /保\s*存/ }).click();
  // 保存后回到同一抽屉的列表并自动选中，抽屉用「完成」关闭。
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(drawer.getByRole('cell', { name, exact: true })).toBeVisible();
  await drawer.getByRole('button', { name: /完\s*成/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(formItem(page, '送货人').locator('.ant-select-content')).toContainText(name);
});

import { expect, type Page, type Route } from '@playwright/test';
import { test } from './list-test';
import { masterPage, mockProduct } from './master-search-helpers';

const iso = new Date().toISOString();
test.describe.configure({ timeout: 120_000 });

async function masterReady(page: Page) {
  await expect(page.getByRole('heading', { name: '基础资料', exact: true })).toBeVisible({ timeout: 90_000 });
}

function summary(overrides: Partial<{ products: number; customers: number }> = {}) {
  return {
    generatedAt: iso,
    catalogs: {
      products: { active: overrides.products ?? 32, inactive: 2 },
      categories: { active: 8, inactive: 0 },
      warehouses: { active: 3, inactive: 0 },
      customers: { active: 7, inactive: 1 },
      owners: { active: 5, inactive: 0 },
      vehicles: { active: 4, inactive: 1 },
    },
    quality: {
      productsMissingCategory: 2,
      customersMissingContact: overrides.customers ?? 1,
      ownersMissingContact: 0,
      duplicateNames: 0,
      duplicateExternalCodes: 0,
    },
  };
}

async function json(route: Route, data: unknown) {
  await route.fulfill({ json: { code: 'OK', message: '', data } });
}

async function mockMasterLists(page: Page, products = [mockProduct('acr-1', { name: '腈纶短纤', model: '1.5dtex' })]) {
  await page.route('**/api/v1/master/summary', (route) => json(route, summary()));
  await page.route('**/api/v1/master/products?**', (route) => masterPage(route, products));
  await page.route('**/api/v1/master/categories?**', (route) =>
    masterPage(route, [mockProduct('cat-1', { name: '腈纶短纤' })]),
  );
  await page.route('**/api/v1/master/customers?**', (route) => masterPage(route, []));
  await page.route('**/api/v1/master/warehouses?**', (route) => masterPage(route, []));
  await page.route('**/api/v1/master/owners?**', (route) =>
    masterPage(route, [mockProduct('S0001', { name: '华东纤维厂', contact: '陈敏', address: '上海市合成路 1 号' })]),
  );
  await page.route('**/api/v1/master/vehicles?**', (route) =>
    json(route, { items: [], total: 0, page: 1, pageSize: 20 }),
  );
}

test('P11 基础资料固定 6 页签：字段配置迁出、旧 URL 重定向、无商品/批次页面级切换', async ({ page }) => {
  await page.goto('/master-data?tab=custom-fields');
  await expect(page).toHaveURL(/\/configuration\?tab=fields$/);
  await expect(page.getByRole('heading', { name: '业务配置', exact: true })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole('tab', { name: '字段配置', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('menuitem', { name: '字段配置', exact: true })).toHaveCount(0);

  await page.goto('/master-data');
  await masterReady(page);
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(6);
  for (const name of ['商品', '分类', '仓库', '客户', '货主', '车辆'])
    await expect(page.getByRole('tab', { name, exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: '字段配置', exact: true })).toHaveCount(0);
  await expect(page.getByRole('radiogroup', { name: '商品 / 批次' })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: '批次', exact: true })).toHaveCount(0);
});

test('P11 页签启用数、数据质量条与跨资料搜索', async ({ page }) => {
  await mockMasterLists(page);
  await page.route('**/api/v1/master/search?**', async (route) => {
    const q = new URL(route.request().url()).searchParams.get('q');
    if (q !== '华东') return json(route, { q: q ?? '', groups: [] });
    return json(route, {
      q,
      groups: [
        {
          catalog: 'owners',
          total: 1,
          items: [{ name: '华东纤维厂', contact: '陈敏', address: '上海市合成路 1 号' }],
        },
      ],
    });
  });
  await page.goto('/master-data');
  await masterReady(page);
  await expect(page.getByRole('tab').filter({ hasText: '商品' })).toContainText('32');
  await expect(page.getByRole('tab').filter({ hasText: '货主' })).toContainText('5');
  const quality = page.getByTestId('master-quality-bar');
  await expect(quality).toContainText('2 个商品缺分类');
  await expect(quality).toContainText('1 个客户缺联系人');

  const productRequest = page.waitForRequest(
    (request) => new URL(request.url()).pathname === '/api/v1/master/products' && request.url().includes('quality=missing-category'),
  );
  await quality.getByRole('link', { name: '2 个商品缺分类' }).click();
  await productRequest;
  await expect(page).toHaveURL(/tab=products&quality=missing-category/);

  const search = page.getByLabel('搜索全部资料');
  await search.fill('华东');
  const option = page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '华东纤维厂' });
  await expect(option).toBeVisible();
  await option.click();
  await expect(page).toHaveURL(/tab=owners&keyword=/);
  await expect(page.getByRole('cell').filter({ hasText: '华东纤维厂' })).toBeVisible();
  await expect(page.getByText('S0001', { exact: true })).toHaveCount(0);
});

test('P11 商品 1280 默认列：品名/规格/货主/分类/状态/操作，页面零横滚', async ({ page }) => {
  await mockMasterLists(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/master-data');
  await masterReady(page);
  const table = page.getByRole('table').first();
  for (const name of ['品名', '规格', '货主', '分类', '状态', '操作'])
    await expect(table.getByRole('columnheader', { name, exact: true })).toBeVisible();
  for (const name of ['外部编码', '包装 / 颜色', '单位', '更新时间'])
    await expect(table.getByRole('columnheader', { name, exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('P11 业务配置 3 页签与旧编号页重定向', async ({ page }) => {
  await page.route('**/api/v1/document-numbering', (route) =>
    json(route, [
      { kind: 'inbound', prefix: 'RK', width: 3, version: 0, dateKey: '20261211', timeZone: 'Asia/Shanghai', preview: 'RK-20261211-001', previewError: null },
      { kind: 'outbound', prefix: 'CK', width: 3, version: 0, dateKey: '20261211', timeZone: 'Asia/Shanghai', preview: 'CK-20261211-001', previewError: null },
      { kind: 'correction', prefix: 'GZ', width: 3, version: 0, dateKey: '20261211', timeZone: 'Asia/Shanghai', preview: 'GZ-20261211-001', previewError: null },
    ]),
  );
  await page.route('**/api/v1/master/custom-fields?**', (route) =>
    json(route, { items: [], total: 0, page: 1, pageSize: 20 }),
  );
  await page.route('**/api/v1/master/options?**', (route) =>
    json(route, {
      items: [
        { id: '0b7f7f4e-43a1-4f3e-9f3e-0f4b8f7f4e43', type: 'unit', name: '千克', displayOrder: 0, active: true, memo: null, usageCount: 3, updatedAt: iso },
      ],
      total: 1,
    }),
  );

  await page.goto('/system/document-numbering');
  await expect(page).toHaveURL(/\/configuration\?tab=numbering$/);
  await expect(page.getByRole('heading', { name: '业务配置', exact: true })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole('tab', { name: '单据编号规则', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('cell', { name: '入库 RK', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '保存编号规则' })).toHaveCount(0);

  await page.goto('/configuration');
  await expect(page.getByRole('tab', { name: '业务字典', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('cell', { name: '千克', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '新增字典项', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: '字段配置', exact: true }).click();
  await expect(page).toHaveURL(/tab=fields/);
  await expect(page.getByRole('button', { name: '新增字段', exact: true })).toBeVisible();
  await expect(page.locator('aside.ant-layout-sider a[href="/configuration"]')).toBeVisible();
  await expect(page.locator('aside.ant-layout-sider a[href="/system/document-numbering"]')).toHaveCount(0);
});

test('P11 业务字典新增/编辑/停用（admin）', async ({ page }) => {
  test.setTimeout(120_000);
  const name = `吨-${Date.now().toString().slice(-6)}`;
  await page.goto('/configuration');
  await expect(page.getByRole('heading', { name: '业务配置', exact: true })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole('cell', { name: 'KG', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '新增字典项', exact: true }).click();
  const editor = page.getByRole('dialog', { name: '新增计量单位项', exact: true });
  await editor.getByLabel('名称', { exact: true }).fill(name);
  await editor.getByLabel('备注', { exact: true }).fill('P11 字典验收');
  await editor.getByRole('button', { name: /保\s*存/ }).click();
  await expect(editor).toHaveCount(0);
  const row = page.getByRole('row').filter({ hasText: name });
  await expect(row).toContainText('P11 字典验收');
  await row.getByRole('button', { name: '编辑', exact: true }).click();
  const edit = page.getByRole('dialog', { name: '编辑计量单位项', exact: true });
  await edit.getByLabel('备注', { exact: true }).fill('P11 字典验收已改');
  await edit.getByRole('button', { name: /保\s*存/ }).click();
  await expect(edit).toHaveCount(0);
  await expect(row).toContainText('P11 字典验收已改');
  await row.getByRole('button', { name: '停用', exact: true }).click();
  const confirm = page.locator('.ant-popconfirm');
  await expect(confirm).toContainText('确认停用该字典项？');
  await confirm.getByRole('button', { name: /确\s*认/ }).click();
  await expect(row).toContainText('停用');
});

test('P11 客户导入跳过重复、商品导出 CSV', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = Date.now().toString().slice(-6);
  const customer = `导入客户-${suffix}`;
  const csv = [
    ['名称', '联系人', '电话', '地址', '备注'],
    [customer, '张三', '13800001111', '上海市合成路 9 号', 'P11 导入'],
    [customer, '李四', '', '', '重复名'],
  ]
    .map((row) => row.join(','))
    .join('\n');
  await page.goto('/master-data?tab=customers');
  await expect(page.getByRole('heading', { name: '基础资料', exact: true })).toBeVisible({ timeout: 90_000 });
  await page.getByRole('button', { name: '导入客户', exact: true }).click();
  const drawer = page.getByRole('dialog').filter({ hasText: '客户导入' });
  await drawer.locator('input[type=file]').setInputFiles({
    name: 'customers.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv, 'utf8'),
  });
  await drawer.getByRole('button', { name: '预 览', exact: true }).click();
  await expect(drawer.getByText('共 2 行：可导入 1 行，跳过 1 行，错误 0 行', { exact: true })).toBeVisible();
  await expect(drawer.getByText(/与第 2 行重复/).first()).toBeVisible();
  await drawer.getByRole('button', { name: '确认导入', exact: true }).click();
  await page.locator('.ant-modal-confirm-btns').getByRole('button', { name: '确认导入', exact: true }).click();
  await expect(drawer.getByText('已新增 1 行，跳过 1 行，错误 0 行', { exact: true })).toBeVisible();
  await drawer.getByRole('button', { name: '完 成', exact: true }).click();
  await expect(page.getByRole('cell', { name: customer, exact: true })).toBeVisible();

  await page.goto('/master-data');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '导出当前视图', exact: true }).click(),
  ]);
  expect(decodeURIComponent(download.suggestedFilename())).toMatch(/^商品-\d{4}-\d{2}-\d{2}\.csv$/);
});

test('P11 停用前引用摘要（mock）', async ({ page }) => {
  await page.route('**/api/v1/master/summary', (route) => json(route, summary()));
  await page.route('**/api/v1/master/products?**', (route) =>
    masterPage(route, [mockProduct('acr-ref', { name: '被引用商品', model: '1.5dtex' })]),
  );
  await page.route('**/api/v1/master/products/*/references', (route) =>
    json(route, {
      catalog: 'products',
      code: 'acr-ref',
      name: '被引用商品',
      documents: [{ kind: 'inbound', documentNo: 'RK-20261211-001' }],
      totalDocuments: 1,
      truncated: false,
      productCount: 1,
      checkedAt: iso,
    }),
  );
  await page.goto('/master-data');
  await expect(page.getByRole('heading', { name: '基础资料', exact: true })).toBeVisible({ timeout: 90_000 });
  await page.getByRole('row').filter({ hasText: '被引用商品' }).getByRole('button', { name: '停用', exact: true }).click();
  const dialog = page.getByRole('dialog').filter({ hasText: '确认停用 被引用商品？' });
  await expect(dialog).toContainText('入库单 RK-20261211-001');
  await expect(dialog).toContainText('引用商品 1 个');
  await dialog.getByRole('button', { name: /取\s*消/ }).click();
  await expect(page.getByRole('table').first()).toContainText('启用');
});

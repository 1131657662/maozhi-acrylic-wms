import { expect, type Page, type Route } from '@playwright/test';
import { test } from './list-test';
import { masterPage, mockProduct } from './master-search-helpers';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';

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
      duplicateNames: 2,
      duplicateNamesBy: { customers: 2, owners: 0, warehouses: 0 },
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
  await page.goto('/master-data?tab=custom-fields&keyword=abc&foo=bar#fields-anchor');
  await expect(page).toHaveURL(/\/configuration\?tab=fields&keyword=abc#fields-anchor$/);
  await expect(page).not.toHaveURL(/foo=bar/);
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
  await expect(quality).toContainText('商品缺分类 2');
  await expect(quality).toContainText('客户缺联系人 1');
  await expect(quality).toContainText('全档案');
  await expect(quality.getByTestId('master-quality-scope')).toContainText('生成于');
  const duplicate = quality.getByRole('button', { name: /同名档案 2/ });
  await expect(duplicate).toContainText('同名档案 2');
  await duplicate.click();
  await expect(page.getByRole('menuitem', { name: '仓库 0' })).toBeVisible();
  await page.getByRole('menuitem', { name: '客户 2' }).click();
  await expect(page).toHaveURL(/tab=customers&quality=duplicate-name/);

  const productRequest = page.waitForRequest(
    (request) => new URL(request.url()).pathname === '/api/v1/master/products' && request.url().includes('quality=missing-category'),
  );
  await quality.getByRole('link', { name: '商品缺分类 2' }).click();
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

  await page.goto('/system/document-numbering?foo=bar#numbering-anchor');
  await expect(page).toHaveURL(/\/configuration\?tab=numbering#numbering-anchor$/);
  await expect(page).not.toHaveURL(/foo=bar/);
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
  await row.getByRole('button', { name: `编辑 ${name}`, exact: true }).click();
  const edit = page.getByRole('dialog', { name: '编辑计量单位项', exact: true });
  await edit.getByLabel('备注', { exact: true }).fill('P11 字典验收已改');
  await edit.getByRole('button', { name: /保\s*存/ }).click();
  await expect(edit).toHaveCount(0);
  await expect(row).toContainText('P11 字典验收已改');
  // P23-08 B：停用/启用收进「更多」菜单；二次确认为行内锚定 Popconfirm（O4b/A23）并带业务名称/后果说明。
  await row.getByRole('button', { name: `更多 ${name}`, exact: true }).click();
  await page.getByRole('menuitem', { name: `停用 ${name}` }).click();
  const confirm = page.locator('.ant-popconfirm:visible');
  await expect(confirm).toContainText(`确认停用「${name}」？`);
  await expect(confirm).toContainText('停用后历史商品保留原值');
  await confirm.getByRole('button', { name: /^停\s*用$/ }).click();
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
    page.getByRole('button', { name: '导出筛选结果', exact: true }).click(),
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
  const referencedRow = page.getByRole('row').filter({ hasText: '被引用商品' });
  await referencedRow.getByRole('button', { name: '更多 被引用商品', exact: true }).click();
  await page.getByRole('menuitem', { name: '停用 被引用商品' }).click();
  const dialog = page.getByRole('dialog').filter({ hasText: '确认停用 被引用商品？' });
  await expect(dialog).toContainText('入库单 RK-20261211-001');
  await expect(dialog).toContainText('引用商品 1 个');
  await dialog.getByRole('button', { name: /取\s*消/ }).click();
  await expect(page.getByRole('table').first()).toContainText('启用');
});

test('P11 旧库 058 未应用：商品导入仍可用，5 类新导入禁用', async ({ page }) => {
  await page.route('**/api/v1/master/options?**', (route) =>
    route.fulfill({
      status: 409,
      json: {
        code: 'SCHEMA_NOT_MIGRATED',
        message: '数据库未应用 P11 迁移（058），业务字典暂不可用',
        data: null,
        traceId: 'p11-old-db',
      },
    }),
  );
  await mockMasterLists(page);
  await page.goto('/master-data');
  await masterReady(page);
  await expect(page.getByRole('button', { name: '导入商品', exact: true })).toBeEnabled();
  await page.getByRole('tab', { name: '客户', exact: true }).click();
  const customerImport = page.getByRole('button', { name: '导入客户', exact: true });
  await expect(customerImport).toBeDisabled();
  // O2/P0-7 HintTooltip 共享口径（t31 R1-03）：disabled 按钮外层可聚焦包装的可读名 = 可见名「导入客户」，
  // 禁用原因改由 focus Tooltip 承载，并通过 aria-describedby 指向 role=tooltip 的气泡（不再写进 aria-label）。
  const customerImportWrapper = customerImport.locator('xpath=..');
  await expect(customerImportWrapper).toHaveAttribute('data-hint-focusable', '');
  await expect(customerImportWrapper).toHaveAttribute('tabindex', '0');
  await expect(customerImportWrapper).toHaveAttribute('aria-label', '导入客户');
  await expect(customerImportWrapper).not.toHaveAttribute('role', 'button');
  const importDisabledReason =
    '业务字典暂不可用，请联系系统维护人员完成升级后再试';
  const importHint = page.getByRole('tooltip').filter({ hasText: importDisabledReason });
  await customerImportWrapper.focus();
  await expect(customerImportWrapper).toBeFocused();
  await expect(importHint).toBeVisible();
  await expect(importHint).toContainText(importDisabledReason);
  const importHintId = await importHint.getAttribute('id');
  expect(importHintId).toBeTruthy();
  expect((await customerImportWrapper.getAttribute('aria-describedby'))?.split(/\s+/)).toContain(importHintId);
  await expect(page.locator(`[id="${importHintId}"]`)).toHaveAttribute('role', 'tooltip');
  // 可聚焦包装不等于可操作：按钮仍原生禁用，点击/Enter 不打开导入抽屉（不允许导入）。
  await expect(customerImport).toBeDisabled();
  await customerImport.evaluate((button) => (button as HTMLButtonElement).click());
  await customerImportWrapper.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // 键盘 Esc 可关说明 Tooltip；包装仍保留焦点，按钮仍禁用。
  await page.keyboard.press('Escape');
  await expect(importHint).toHaveCount(0);
  await expect(customerImportWrapper).toBeFocused();
  await expect(customerImport).toBeDisabled();
});

test('P11 六类导出 CSV、质量筛选导出与 cf.* 导出', async ({ page }) => {
  test.setTimeout(180_000);
  const suffix = Date.now().toString().slice(-8);
  for (const catalog of ['products', 'categories', 'warehouses', 'customers', 'owners', 'vehicles']) {
    const response = await page.request.get(`/api/v1/master/${catalog}/export`);
    expect(response.status(), catalog).toBe(200);
    expect(response.headers()['content-type']).toContain('text/csv');
    expect((await response.text()).startsWith('\uFEFF')).toBeTruthy();
  }
  for (const catalog of ['customers', 'owners']) {
    const list = await page.request.get(`/api/v1/master/${catalog}?quality=missing-contact`);
    expect(list.status(), `${catalog} missing-contact list`).toBe(200);
    const quality = await page.request.get(`/api/v1/master/${catalog}/export?quality=missing-contact`);
    expect(quality.status(), `${catalog} missing-contact export`).toBe(200);
    expect((await quality.text()).split('\r\n')[0]).toContain('名称');
  }

  const fieldKey = `p11exp_${suffix}`;
  const field = await page.request.post('/api/v1/master/custom-fields', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: {
      objectType: 'product',
      fieldKey,
      label: `导出字段-${suffix}`,
      dataType: 'text',
      searchable: false,
      exportable: true,
    },
  });
  expect(field.status()).toBe(200);
  const fieldId = (await field.json()).data.id as string;
  const productName = `导出CF-${suffix}`;
  const product = await page.request.post('/api/v1/master/products', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { ownerCode: 'DEMO-SUPPLIER', name: productName, model: `M-${suffix}`, customFields: { [fieldKey]: '命中值' } },
  });
  expect(product.status()).toBe(200);
  const otherName = `导出CF未命中-${suffix}`;
  const other = await page.request.post('/api/v1/master/products', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { ownerCode: 'DEMO-SUPPLIER', name: otherName, model: `M2-${suffix}`, customFields: { [fieldKey]: '未命中' } },
  });
  expect(other.status()).toBe(200);
  const enabled = await page.request.patch(`/api/v1/master/custom-fields/${fieldId}`, {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { searchable: true },
  });
  expect(enabled.status()).toBe(200);
  await expect
    .poll(
      async () => {
        const status = await page.request.get('/api/v1/master/custom-fields/index-status?objectType=product');
        if (!status.ok()) return `http-${status.status()}`;
        const body = (await status.json()) as { data?: { fieldKey: string; indexState: string }[] };
        return body.data?.find((row) => row.fieldKey === fieldKey)?.indexState ?? 'missing';
      },
      { timeout: 30_000, intervals: [200, 300, 500, 1000] },
    )
    .toBe('succeeded');
  const filtered = await page.request.get(
    `/api/v1/master/products/export?cf.${encodeURIComponent(fieldKey)}=${encodeURIComponent('命中值')}`,
  );
  expect(filtered.status()).toBe(200);
  const filteredText = await filtered.text();
  expect(filteredText).toContain(productName);
  expect(filteredText).not.toContain(otherName);
  const disabled = await page.request.patch(`/api/v1/master/custom-fields/${fieldId}`, {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { active: false },
  });
  expect(disabled.status()).toBe(200);
});
